<?php
/**
 * Grades, streams and sections — the structure that organises subject classes (class_sections).
 *
 *   Grade   = departments row with kind 'GRADE' (LKG, UKG, Grade 1 … 12), ordered by sort_order and
 *             grouped into a stage (PRE_PRIMARY … SENIOR_SECONDARY).
 *   Section = one group of students in a grade for a year (10-A): class teacher + fixed home room
 *             (+ stream for senior secondary). Subject classes point to it via class_sections.section_id.
 */
declare(strict_types=1);

const GRADE_STAGES = [
    'PRE_PRIMARY' => 'Pre-Primary',
    'PRIMARY' => 'Primary',
    'MIDDLE' => 'Middle School',
    'SECONDARY' => 'Secondary',
    'SENIOR_SECONDARY' => 'Senior Secondary',
];

/** sort_order of a grade from its name: LKG=1, UKG=2, Grade/Class/Std N = N+2 (1…14). Null if not a grade name. */
function grade_rank_from_name(string $name): ?int
{
    if (preg_match('/\b(?:LKG|lower\s+kg|nursery|pre[-\s]?kg)\b/i', $name)) {
        return 1;
    }
    if (preg_match('/\b(?:UKG|upper\s+kg)\b/i', $name)) {
        return 2;
    }
    if (preg_match('/\b(?:grade|class|std\.?|standard)\s*(\d{1,2})\b/i', $name, $m)
        || preg_match('/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:standard|std|grade|class)\b/i', $name, $m)
        || preg_match('/^\s*(\d{1,2})\s*$/', $name, $m)) {
        $n = (int) $m[1];
        return $n >= 1 && $n <= 12 ? $n + 2 : null;
    }
    return null;
}

function stage_for_rank(int $rank): string
{
    return match (true) {
        $rank <= 2 => 'PRE_PRIMARY',
        $rank <= 7 => 'PRIMARY',      // Grades 1–5
        $rank <= 10 => 'MIDDLE',      // Grades 6–8
        $rank <= 12 => 'SECONDARY',   // Grades 9–10
        default => 'SENIOR_SECONDARY', // Grades 11–12
    };
}

/** Short grade token for labels: LKG, UKG, 1 … 12 (falls back to the grade code). */
function grade_short(?int $rank, string $code = ''): string
{
    if ($rank === 1) {
        return 'LKG';
    }
    if ($rank === 2) {
        return 'UKG';
    }
    return $rank && $rank >= 3 && $rank <= 14 ? (string) ($rank - 2) : $code;
}

/** "10-A", "LKG-B" … */
function section_label(?int $rank, string $gradeCode, string $name): string
{
    return grade_short($rank, $gradeCode) . '-' . $name;
}

function find_grade(string $id, string $inst): ?array
{
    $row = db_one("SELECT id, name, code, kind, stage, sort_order FROM departments WHERE id = ? AND institution_id = ?", [$id, $inst]);
    return $row ? cast_ints($row, ['sort_order']) : null;
}

/**
 * Sections with their counts. Filters: academic_year_id (required), department_id, stream_id, id, q (label / room / teacher).
 * Counts: subject classes, classes without a teacher, classes with no timetable slot, distinct students.
 */
function list_sections(string $inst, array $f): array
{
    $params = [$inst, $f['academic_year_id']];
    $sql = "SELECT sec.id, sec.academic_year_id, sec.department_id, sec.name, sec.stream_id, sec.class_teacher_id, sec.home_room, sec.capacity,
                d.name AS grade_name, d.code AS grade_code, d.sort_order AS grade_order, d.stage,
                st.name AS stream_name, st.code AS stream_code, ctu.name AS class_teacher_name,
                (SELECT COUNT(*) FROM class_sections cs WHERE cs.section_id = sec.id) AS class_count,
                (SELECT COUNT(*) FROM class_sections cs WHERE cs.section_id = sec.id AND cs.faculty_id IS NULL) AS unassigned_count,
                (SELECT COUNT(*) FROM class_sections cs WHERE cs.section_id = sec.id
                    AND NOT EXISTS (SELECT 1 FROM schedules sc WHERE sc.class_id = cs.id)) AS unscheduled_count,
                (SELECT COUNT(*) FROM schedules sc JOIN class_sections cs ON cs.id = sc.class_id WHERE cs.section_id = sec.id) AS slot_count,
                (SELECT COUNT(DISTINCT e.student_id) FROM enrollments e JOIN class_sections cs ON cs.id = e.class_id WHERE cs.section_id = sec.id) AS student_count
            FROM sections sec
            JOIN departments d ON d.id = sec.department_id
            LEFT JOIN streams st ON st.id = sec.stream_id
            LEFT JOIN faculty_profiles ctp ON ctp.id = sec.class_teacher_id
            LEFT JOIN users ctu ON ctu.id = ctp.user_id
            WHERE sec.institution_id = ? AND sec.academic_year_id = ?";
    foreach (['id' => 'sec.id', 'department_id' => 'sec.department_id', 'stream_id' => 'sec.stream_id'] as $key => $col) {
        if (!empty($f[$key])) {
            $sql .= " AND {$col} = ?";
            $params[] = $f[$key];
        }
    }
    $rows = db_all($sql . " ORDER BY d.sort_order, d.name, sec.name", $params);
    $rows = array_map(static function ($r) {
        $r = cast_ints($r, ['capacity', 'grade_order', 'class_count', 'unassigned_count', 'unscheduled_count', 'slot_count', 'student_count']);
        $r['label'] = section_label($r['grade_order'], (string) $r['grade_code'], (string) $r['name']);
        return $r;
    }, $rows);
    if (!empty($f['q'])) {
        $q = mb_strtolower(trim((string) $f['q']));
        $flat = static fn ($s) => str_replace(['-', ' '], '', mb_strtolower((string) $s));
        $rows = array_values(array_filter($rows, static fn ($r) => str_contains($flat($r['label']), $flat($q))
            || str_contains(mb_strtolower((string) $r['home_room']), $q)
            || str_contains(mb_strtolower((string) $r['class_teacher_name']), $q)));
    }
    return $rows;
}

function find_section(string $id, string $inst): ?array
{
    $year = db_val("SELECT academic_year_id FROM sections WHERE id = ? AND institution_id = ?", [$id, $inst]);
    if (!$year) {
        return null;
    }
    return list_sections($inst, ['academic_year_id' => $year, 'id' => $id])[0] ?? null;
}

/** Academic year from ?academic_year_id= (or body), defaulting to the active one. Null when none. */
function resolve_year(string $inst, ?string $yearId): ?string
{
    if ($yearId) {
        return db_val("SELECT id FROM academic_years WHERE id = ? AND institution_id = ?", [$yearId, $inst]) ?: null;
    }
    return active_academic_year($inst)['id'] ?? null;
}

/* ───────────── Timetable setup (bell schedules, templates, clashes) ───────────── */

function timetable_settings(string $inst): array
{
    $row = db_one("SELECT max_teacher_periods, include_saturday FROM timetable_settings WHERE institution_id = ?", [$inst]);
    return [
        'max_teacher_periods' => (int) ($row['max_teacher_periods'] ?? 30),
        'include_saturday' => to_bool($row['include_saturday'] ?? false),
    ];
}

/**
 * Periods of a school day for a stage: the bell schedule if one is set, otherwise derived from the
 * distinct slot times already used by that stage's sections in the year ('derived' => true).
 */
function bell_for_stage(string $inst, string $stage, ?string $yearId = null): array
{
    $rows = db_all(
        "SELECT period_no, label, start_time, end_time FROM bell_periods WHERE institution_id = ? AND stage = ? ORDER BY period_no",
        [$inst, $stage]
    );
    if ($rows) {
        return ['derived' => false, 'periods' => array_map(static fn ($r) => cast_ints($r, ['period_no']), $rows)];
    }
    $yearId ??= active_academic_year($inst)['id'] ?? '';
    $times = db_all(
        "SELECT DISTINCT sc.start_time, sc.end_time FROM schedules sc
         JOIN class_sections cs ON cs.id = sc.class_id JOIN sections sec ON sec.id = cs.section_id
         JOIN departments d ON d.id = sec.department_id
         WHERE cs.institution_id = ? AND cs.academic_year_id = ? AND COALESCE(d.stage, '') = ?
         ORDER BY sc.start_time, sc.end_time",
        [$inst, $yearId, $stage]
    );
    $periods = [];
    foreach ($times as $i => $t) {
        $periods[] = ['period_no' => $i + 1, 'label' => null, 'start_time' => $t['start_time'], 'end_time' => $t['end_time']];
    }
    return ['derived' => true, 'periods' => $periods];
}

/** Subject template rows for a grade (+ stream): common rows (stream NULL) plus the stream's own. */
function grade_template(string $inst, string $gradeId, ?string $streamId): array
{
    $rows = db_all(
        "SELECT gs.id, gs.subject_id, s.name AS subject_name, s.code AS subject_code, gs.stream_id, gs.periods_per_week
         FROM grade_subjects gs JOIN subjects s ON s.id = gs.subject_id
         WHERE gs.institution_id = ? AND gs.department_id = ? AND (gs.stream_id IS NULL OR gs.stream_id = ?)
         ORDER BY s.name",
        [$inst, $gradeId, $streamId ?? '']
    );
    return array_map(static fn ($r) => cast_ints($r, ['periods_per_week']), $rows);
}

/**
 * First clash a slot for $classId on $day $start–$end in $room would cause, or null:
 * the teacher is elsewhere, the room is taken, or the section already has a class then.
 */
function timetable_clash(string $classId, string $day, string $start, string $end, ?string $room, string $exceptSlotId = ''): ?string
{
    $me = db_one("SELECT id, institution_id, academic_year_id, faculty_id, section_id FROM class_sections WHERE id = ?", [$classId]);
    if (!$me) {
        return null;
    }
    $base = "FROM schedules sc JOIN class_sections c2 ON c2.id = sc.class_id JOIN subjects s2 ON s2.id = c2.subject_id
             WHERE c2.institution_id = ? AND c2.academic_year_id = ? AND sc.day_of_week = ? AND sc.start_time < ? AND sc.end_time > ? AND sc.id <> ?";
    $args = [$me['institution_id'], $me['academic_year_id'], $day, $end, $start, $exceptSlotId];
    $when = ucfirst(strtolower($day));
    if ($me['faculty_id'] && ($c = db_one("SELECT c2.name, s2.name AS subject, sc.start_time, sc.end_time {$base} AND c2.faculty_id = ? LIMIT 1", [...$args, $me['faculty_id']]))) {
        return "Teacher is already teaching {$c['name']} · {$c['subject']} on {$when} {$c['start_time']}–{$c['end_time']}";
    }
    if ($me['section_id'] && ($c = db_one("SELECT c2.name, s2.name AS subject, sc.start_time, sc.end_time {$base} AND c2.section_id = ? LIMIT 1", [...$args, $me['section_id']]))) {
        return "{$c['name']} already has {$c['subject']} on {$when} {$c['start_time']}–{$c['end_time']}";
    }
    if ($room && ($c = db_one("SELECT c2.name, s2.name AS subject, sc.start_time, sc.end_time {$base} AND LOWER(sc.room) = LOWER(?) LIMIT 1", [...$args, $room]))) {
        return "{$room} is already used by {$c['name']} · {$c['subject']} on {$when} {$c['start_time']}–{$c['end_time']}";
    }
    return null;
}
