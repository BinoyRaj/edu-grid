<?php
/**
 * Academic-calendar rules (one place, used by the calendar APIs and the attendance guard).
 *
 * A day is a school day unless:
 *   - it is a HOLIDAY / VACATION event (school-wide, or for the class's grade) — unless the event is
 *     flagged classes_held, or a SPECIAL_WORKING_DAY event covers the date; or
 *   - it is a weekly off day: Sunday, plus Saturdays per the institution rule (default: alternate).
 */
declare(strict_types=1);

const CALENDAR_TYPES = ['HOLIDAY', 'VACATION', 'EXAM_PERIOD', 'EVENT', 'SPECIAL_WORKING_DAY'];

function calendar_settings(string $inst): array
{
    $row = db_one("SELECT saturday_rule, first_off_saturday, block_attendance_when_closed FROM calendar_settings WHERE institution_id = ?", [$inst]);
    if (!$row) {
        return ['saturday_rule' => 'ALTERNATE', 'first_off_saturday' => null, 'block_attendance_when_closed' => true];
    }
    $row['block_attendance_when_closed'] = (bool) $row['block_attendance_when_closed'];
    return $row;
}

/** Is this Saturday off under the rule? Alternate = the anchor Saturday is off, then every other one. */
function saturday_is_off(string $date, array $settings, ?string $yearStart): bool
{
    $rule = $settings['saturday_rule'];
    if ($rule === 'ALL_OFF') {
        return true;
    }
    if ($rule === 'ALL_WORKING') {
        return false;
    }
    $anchor = $settings['first_off_saturday'];
    if (!$anchor) {
        $t = strtotime($yearStart ?: $date);
        $anchor = date('Y-m-d', strtotime('next saturday', $t - 86400));   // first Saturday on/after year start
    }
    $weeks = (int) round((strtotime($date) - strtotime($anchor)) / 604800);
    return $weeks % 2 === 0;
}

/** Weekly-off reason for a date, or null if it is a normal working weekday/Saturday. */
function weekly_off_reason(string $date, array $settings, ?string $yearStart): ?string
{
    $dow = (int) date('w', strtotime($date));
    if ($dow === 0) {
        return 'Sunday';
    }
    if ($dow === 6 && saturday_is_off($date, $settings, $yearStart)) {
        return 'Saturday off';
    }
    return null;
}

/**
 * Pure classifier. $events = calendar_events rows already filtered to the date (school-wide + the grade).
 * @return array{working:bool, reason:?string, kind:string, events:array}  kind: working|weekly|event|special
 */
function classify_day(string $date, array $events, array $settings, ?string $yearStart): array
{
    foreach ($events as $e) {
        if ($e['type'] === 'SPECIAL_WORKING_DAY') {
            return ['working' => true, 'reason' => $e['title'], 'kind' => 'special', 'events' => $events];
        }
    }
    foreach ($events as $e) {
        if (in_array($e['type'], ['HOLIDAY', 'VACATION'], true)) {
            if (to_bool($e['classes_held'])) {
                return ['working' => true, 'reason' => 'Classes held: ' . $e['title'], 'kind' => 'special', 'events' => $events];
            }
            return ['working' => false, 'reason' => $e['title'], 'kind' => 'event', 'events' => $events];
        }
    }
    $weekly = weekly_off_reason($date, $settings, $yearStart);
    if ($weekly) {
        return ['working' => false, 'reason' => $weekly, 'kind' => 'weekly', 'events' => $events];
    }
    return ['working' => true, 'reason' => null, 'kind' => 'working', 'events' => $events];
}

/** Status of one date. $departmentId = the grade (class's department) or null for school-wide only. */
function day_info(string $inst, string $date, ?string $departmentId = null): array
{
    $events = db_all(
        "SELECT id, type, title, classes_held, department_id FROM calendar_events
         WHERE institution_id = ? AND start_date <= ? AND end_date >= ? AND (department_id IS NULL OR department_id = ?)",
        [$inst, $date, $date, $departmentId ?? '']
    );
    $year = db_one("SELECT start_date FROM academic_years WHERE institution_id = ? AND start_date <= ? AND end_date >= ? LIMIT 1", [$inst, $date, $date]);
    return classify_day($date, $events, calendar_settings($inst), $year['start_date'] ?? null);
}
