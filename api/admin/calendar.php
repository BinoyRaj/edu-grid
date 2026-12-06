<?php
/**
 * /api/admin/calendar.php — ADMIN. Academic-calendar events (holidays, vacations, exam windows, events).
 *   GET    ?academic_year_id=            (default: active year)
 *   POST   { title, type, start_date, end_date, department_id?, description?, classes_held? }
 *   PATCH  ?id=  { …same fields }
 *   DELETE ?id=
 *   Settings:  GET ?settings=1  |  POST ?settings=1 { saturday_rule, first_off_saturday?, block_attendance_when_closed }
 * Events must sit inside the academic year. department_id NULL = whole school, set = one grade.
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'PATCH', 'DELETE']);
$ctx = require_role('ADMIN');
$inst = institution_id();

if (query_param('settings')) {
    if ($method === 'GET') {
        json_success(['settings' => calendar_settings($inst)]);
    }
    if ($method !== 'POST') {
        json_error('METHOD_NOT_ALLOWED', 'Method not allowed', 405);
    }
    $v = validator();
    $rule = $v->enum('saturday_rule', ['ALTERNATE', 'ALL_OFF', 'ALL_WORKING']);
    $anchor = $v->date('first_off_saturday', false);
    if ($anchor && date('w', strtotime($anchor)) !== '6') {
        $v->addError('first_off_saturday', 'Must be a Saturday');
    }
    $block = $v->bool('block_attendance_when_closed', true);
    $v->check();
    db_exec("DELETE FROM calendar_settings WHERE institution_id = ?", [$inst]);
    db_exec("INSERT INTO calendar_settings (institution_id, saturday_rule, first_off_saturday, block_attendance_when_closed) VALUES (?, ?, ?, ?)", [$inst, $rule, $anchor, $block ? 1 : 0]);
    json_success(['settings' => calendar_settings($inst)], 'Calendar settings saved');
}

/** Validate & normalise the event body against the academic year. */
function calendar_event_input(string $inst, ?array $existing = null): array
{
    $v = validator();
    $type = $v->enum('type', CALENDAR_TYPES);
    $title = $v->string('title', true, 255);
    $start = $v->date('start_date');
    $end = $v->date('end_date');
    $desc = $v->string('description', false, 2000);
    $dept = $v->string('department_id', false, 36);
    $held = $v->bool('classes_held', false);
    if ($start && $end && $end < $start) {
        $v->addError('end_date', 'End date cannot be before the start date');
    }
    if ($dept && !db_val("SELECT id FROM departments WHERE id = ? AND institution_id = ?", [$dept, $inst])) {
        $v->addError('department_id', 'Grade not found');
    }
    $year = null;
    if ($start) {
        $year = db_one("SELECT id, start_date, end_date FROM academic_years WHERE institution_id = ? AND start_date <= ? AND end_date >= ?", [$inst, $start, $start]);
        if (!$year) {
            $v->addError('start_date', 'Date is outside every academic year');
        } elseif ($end && $end > $year['end_date']) {
            $v->addError('end_date', 'Event must end within the same academic year');
        }
    }
    $v->check();
    return ['type' => $type, 'title' => $title, 'start' => $start, 'end' => $end, 'desc' => $desc, 'dept' => $dept ?: null, 'held' => ($held && in_array($type, ['HOLIDAY', 'VACATION'], true)) ? 1 : 0, 'year' => $year['id']];
}

if ($method === 'GET') {
    $yearId = query_param('academic_year_id') ?: (active_academic_year($inst)['id'] ?? '');
    $rows = db_all(
        "SELECT ce.id, ce.type, ce.title, ce.description, ce.start_date, ce.end_date, ce.classes_held, ce.department_id, d.name AS grade_name
         FROM calendar_events ce LEFT JOIN departments d ON d.id = ce.department_id
         WHERE ce.institution_id = ? AND ce.academic_year_id = ? ORDER BY ce.start_date, ce.title",
        [$inst, $yearId]
    );
    json_success(['items' => array_map(static fn ($r) => cast_bools($r, ['classes_held']), $rows), 'settings' => calendar_settings($inst)]);
}

if ($method === 'POST') {
    $e = calendar_event_input($inst);
    $id = uuid_v4();
    $dup = db_val("SELECT id FROM calendar_events WHERE institution_id = ? AND type = ? AND title = ? AND start_date = ? AND end_date = ? AND COALESCE(department_id,'') = ?", [$inst, $e['type'], $e['title'], $e['start'], $e['end'], $e['dept'] ?? '']);
    if ($dup) {
        json_error('CONFLICT', 'This event already exists', 409);
    }
    db_exec(
        "INSERT INTO calendar_events (id, institution_id, academic_year_id, department_id, type, title, description, start_date, end_date, classes_held, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [$id, $inst, $e['year'], $e['dept'], $e['type'], $e['title'], $e['desc'], $e['start'], $e['end'], $e['held'], $ctx['id']]
    );
    $notice = false;
    if (to_bool(input()['post_notice'] ?? false) && module_enabled('notices')) {
        $range = $e['start'] === $e['end'] ? $e['start'] : "{$e['start']} to {$e['end']}";
        db_exec(
            "INSERT INTO notices (id, institution_id, created_by, title, body, target_role, created_at) VALUES (?, ?, ?, ?, ?, 'ALL', ?)",
            [uuid_v4(), $inst, $ctx['id'], $e['title'], ($e['desc'] ? $e['desc'] . "\n" : '') . "Date: {$range}", date('Y-m-d H:i:s')]
        );
        $notice = true;
    }
    json_success(['id' => $id, 'notice_posted' => $notice], 'Calendar event created', 201);
}

$id = (string) query_param('id', '');
$row = db_one("SELECT id FROM calendar_events WHERE id = ? AND institution_id = ?", [$id, $inst]);
if (!$row) {
    json_not_found('Event not found');
}
if ($method === 'DELETE') {
    db_exec("DELETE FROM calendar_events WHERE id = ? AND institution_id = ?", [$id, $inst]);
    json_success(['id' => $id], 'Calendar event deleted');
}
$e = calendar_event_input($inst);
db_exec(
    "UPDATE calendar_events SET academic_year_id = ?, department_id = ?, type = ?, title = ?, description = ?, start_date = ?, end_date = ?, classes_held = ? WHERE id = ? AND institution_id = ?",
    [$e['year'], $e['dept'], $e['type'], $e['title'], $e['desc'], $e['start'], $e['end'], $e['held'], $id, $inst]
);
json_success(['id' => $id], 'Calendar event updated');
