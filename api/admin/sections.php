<?php
/**
 * /api/admin/sections.php — ADMIN. Sections (Grade 10 · A): class teacher, fixed home room, stream (11/12).
 *   GET ?summary=1[&academic_year_id=]   school overview: stages → grades → counts + setup issues,
 *                                        plus how many subject classes are not yet in a section
 *   GET [?academic_year_id=&department_id=&stream_id=&q=]   list sections (+ counts)
 *   GET ?id=                             one section + its subject classes + its students
 *   POST  { department_id, name, class_teacher_id, home_room, stream_id?, capacity?, academic_year_id? }
 *   PATCH { id, name?, class_teacher_id?, home_room?, stream_id?, capacity? }
 *   DELETE ?id=                          409 SECTION_IN_USE while subject classes are attached
 *   GET  ?health=1                       school-wide setup checks: sections missing a class teacher /
 *                                        home room / stream / subjects / teachers / slots, subjects below
 *                                        their template periods, teacher overload, teacher / room / section
 *                                        double-booking, classes not in a section
 *   POST { action: "generate", department_id, sections: [{ name, class_teacher_id, home_room, stream_id?, capacity? }],
 *          apply_template? (default true) }   create several sections at once (all or nothing)
 *   POST { action: "apply_template", id }  add the template subjects a section is missing
 * Rules: department must be a GRADE; name unique per grade & year; home room unique per year (409);
 * stream required for (and only allowed in) Senior Secondary; a teacher already class teacher of
 * another section is allowed but returned as a warning.
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'PATCH', 'DELETE']);
require_role('ADMIN');
$inst = institution_id();

/** Problems that keep a section from being fully set up. */
function section_issues(array $s): array
{
    $issues = [];
    if (!$s['class_teacher_id']) {
        $issues[] = 'NO_CLASS_TEACHER';
    }
    if (!$s['home_room']) {
        $issues[] = 'NO_HOME_ROOM';
    }
    if ($s['stage'] === 'SENIOR_SECONDARY' && !$s['stream_id']) {
        $issues[] = 'NO_STREAM';
    }
    if ($s['class_count'] === 0) {
        $issues[] = 'NO_SUBJECTS';
    }
    if ($s['unassigned_count'] > 0) {
        $issues[] = 'SUBJECT_WITHOUT_TEACHER';
    }
    if ($s['unscheduled_count'] > 0) {
        $issues[] = 'SUBJECT_NOT_SCHEDULED';
    }
    return $issues;
}

/** Create the template subjects a section doesn't have yet (no teacher assigned). Returns how many. */
function apply_template(string $inst, array $sec): int
{
    $have = array_column(db_all("SELECT subject_id FROM class_sections WHERE section_id = ?", [$sec['id']]), 'subject_id');
    $n = 0;
    foreach (grade_template($inst, $sec['department_id'], $sec['stream_id']) as $t) {
        if (in_array($t['subject_id'], $have, true)) {
            continue;
        }
        db_exec(
            "INSERT INTO class_sections (id, institution_id, academic_year_id, department_id, subject_id, faculty_id, name, section_id) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)",
            [uuid_v4(), $inst, $sec['academic_year_id'], $sec['department_id'], $t['subject_id'], $sec['label'], $sec['id']]
        );
        $have[] = $t['subject_id'];
        $n++;
    }
    return $n;
}

/** Overlapping slot pairs within each group (same teacher / room / section on the same day). */
function overlaps(array $slots, string $key): array
{
    $groups = [];
    foreach ($slots as $s) {
        if ($s[$key] !== null && $s[$key] !== '') {
            $groups[mb_strtolower((string) $s[$key]) . '|' . $s['day_of_week']][] = $s;
        }
    }
    $found = [];
    foreach ($groups as $list) {
        usort($list, static fn ($a, $b) => strcmp($a['start_time'], $b['start_time']));
        for ($i = 1, $n = count($list); $i < $n; $i++) {
            if ($list[$i]['start_time'] < $list[$i - 1]['end_time']) {
                $found[] = [$list[$i - 1], $list[$i]];
            }
        }
    }
    return $found;
}

function health_report(string $inst, string $yearId): array
{
    $issues = [];
    $add = static function (string $type, string $severity, string $title, array $link = []) use (&$issues) {
        $issues[] = compact('type', 'severity', 'title', 'link');
    };
    $text = [
        'NO_CLASS_TEACHER' => 'has no class teacher', 'NO_HOME_ROOM' => 'has no home room', 'NO_STREAM' => 'has no stream',
        'NO_SUBJECTS' => 'has no subjects yet', 'SUBJECT_WITHOUT_TEACHER' => 'has subjects without a teacher',
        'SUBJECT_NOT_SCHEDULED' => 'has subjects with no timetable slots',
    ];
    $sections = list_sections($inst, ['academic_year_id' => $yearId]);
    foreach ($sections as $s) {
        $link = ['grade' => $s['department_id'], 'section' => $s['id']];
        foreach (section_issues($s) as $code) {
            $sev = in_array($code, ['NO_CLASS_TEACHER', 'NO_HOME_ROOM', 'NO_STREAM', 'SUBJECT_WITHOUT_TEACHER'], true) ? 'medium' : 'low';
            $add($code, $sev, "{$s['label']} {$text[$code]}", $link + ['tab' => in_array($code, ['SUBJECT_NOT_SCHEDULED'], true) ? 'timetable' : 'subjects']);
        }
    }
    // Template coverage: missing subjects and subjects below their weekly periods.
    $byId = array_column($sections, null, 'id');
    $counts = [];
    foreach (db_all(
        "SELECT cs.section_id, cs.subject_id, (SELECT COUNT(*) FROM schedules sc WHERE sc.class_id = cs.id) AS n
         FROM class_sections cs WHERE cs.institution_id = ? AND cs.academic_year_id = ? AND cs.section_id IS NOT NULL",
        [$inst, $yearId]
    ) as $r) {
        $counts[$r['section_id']][$r['subject_id']] = (int) $r['n'];
    }
    $templates = [];
    foreach ($sections as $s) {
        $key = $s['department_id'] . '|' . ($s['stream_id'] ?? '');
        $templates[$key] ??= grade_template($inst, $s['department_id'], $s['stream_id']);
        foreach ($templates[$key] as $t) {
            $link = ['grade' => $s['department_id'], 'section' => $s['id']];
            if (!isset($counts[$s['id']][$t['subject_id']])) {
                $add('MISSING_SUBJECT', 'medium', "{$s['label']} has no {$t['subject_name']} class (in the {$byId[$s['id']]['grade_name']} template)", $link + ['tab' => 'subjects']);
            } elseif ($counts[$s['id']][$t['subject_id']] > 0 && $counts[$s['id']][$t['subject_id']] < $t['periods_per_week']) {
                $add('UNDER_SCHEDULED', 'low', "{$s['label']} {$t['subject_name']}: {$counts[$s['id']][$t['subject_id']]} of {$t['periods_per_week']} periods a week", $link + ['tab' => 'timetable']);
            }
        }
    }
    // Clashes & load across the whole year.
    $slots = db_all(
        "SELECT sc.id, sc.day_of_week, sc.start_time, sc.end_time, sc.room, cs.faculty_id, cs.section_id, cs.name AS class_name,
                s.name AS subject_name, fu.name AS faculty_name, sec.department_id
         FROM schedules sc JOIN class_sections cs ON cs.id = sc.class_id JOIN subjects s ON s.id = cs.subject_id
         LEFT JOIN faculty_profiles fp ON fp.id = cs.faculty_id LEFT JOIN users fu ON fu.id = fp.user_id
         LEFT JOIN sections sec ON sec.id = cs.section_id
         WHERE cs.institution_id = ? AND cs.academic_year_id = ?",
        [$inst, $yearId]
    );
    $when = static fn ($s) => ucfirst(strtolower($s['day_of_week'])) . " {$s['start_time']}";
    foreach (overlaps($slots, 'faculty_id') as [$a, $b]) {
        $add('TEACHER_CLASH', 'high', "{$a['faculty_name']} is double-booked on {$when($b)}: {$a['class_name']} {$a['subject_name']} and {$b['class_name']} {$b['subject_name']}", ['view' => 'timetable', 'lens' => 'teacher', 'id' => $a['faculty_id']]);
    }
    foreach (overlaps($slots, 'room') as [$a, $b]) {
        $add('ROOM_CLASH', 'high', "{$a['room']} is double-booked on {$when($b)}: {$a['class_name']} and {$b['class_name']}", ['view' => 'timetable', 'lens' => 'room', 'id' => $a['room']]);
    }
    foreach (overlaps($slots, 'section_id') as [$a, $b]) {
        $add('SECTION_CLASH', 'high', "{$a['class_name']} has two classes on {$when($b)}: {$a['subject_name']} and {$b['subject_name']}", ['grade' => $a['department_id'], 'section' => $a['section_id'], 'tab' => 'timetable']);
    }
    $max = timetable_settings($inst)['max_teacher_periods'];
    $load = [];
    foreach ($slots as $s) {
        if ($s['faculty_id']) {
            $load[$s['faculty_id']] ??= ['name' => $s['faculty_name'], 'n' => 0];
            $load[$s['faculty_id']]['n']++;
        }
    }
    foreach ($load as $fid => $l) {
        if ($l['n'] > $max) {
            $add('TEACHER_OVERLOAD', 'medium', "{$l['name']} teaches {$l['n']} periods a week (limit {$max})", ['view' => 'timetable', 'lens' => 'teacher', 'id' => $fid]);
        }
    }
    $loose = (int) db_val("SELECT COUNT(*) FROM class_sections WHERE institution_id = ? AND academic_year_id = ? AND section_id IS NULL", [$inst, $yearId]);
    if ($loose) {
        $add('UNORGANISED_CLASSES', 'medium', "{$loose} subject class(es) are not in any section", ['view' => 'list']);
    }
    $rank = ['high' => 0, 'medium' => 1, 'low' => 2];
    usort($issues, static fn ($a, $b) => $rank[$a['severity']] <=> $rank[$b['severity']]);
    $byType = [];
    foreach ($issues as $i) {
        $byType[$i['type']] = ($byType[$i['type']] ?? 0) + 1;
    }
    return ['issues' => $issues, 'total' => count($issues), 'by_type' => (object) $byType,
        'by_severity' => ['high' => count(array_filter($issues, static fn ($i) => $i['severity'] === 'high')),
            'medium' => count(array_filter($issues, static fn ($i) => $i['severity'] === 'medium')),
            'low' => count(array_filter($issues, static fn ($i) => $i['severity'] === 'low'))]];
}

if ($method === 'GET') {
    $yearId = resolve_year($inst, query_param('academic_year_id'));
    if (!$yearId) {
        json_success(['items' => [], 'academic_year_id' => null]);
    }

    if ($id = query_param('id')) {
        $s = find_section((string) $id, $inst);
        if (!$s) {
            json_not_found('Section not found');
        }
        $s['issues'] = section_issues($s);
        $classes = db_all(
            "SELECT cs.id, cs.name, cs.subject_id, s.name AS subject_name, s.code AS subject_code, cs.faculty_id, fu.name AS faculty_name,
                (SELECT COUNT(*) FROM schedules sc WHERE sc.class_id = cs.id) AS slot_count,
                (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = cs.id) AS student_count
             FROM class_sections cs JOIN subjects s ON s.id = cs.subject_id
             LEFT JOIN faculty_profiles fp ON fp.id = cs.faculty_id LEFT JOIN users fu ON fu.id = fp.user_id
             WHERE cs.section_id = ? AND cs.institution_id = ? ORDER BY s.name",
            [$s['id'], $inst]
        );
        $students = db_all(
            "SELECT DISTINCT sp.id AS student_id, u.name, sp.enrollment_number
             FROM enrollments e JOIN class_sections cs ON cs.id = e.class_id
             JOIN student_profiles sp ON sp.id = e.student_id JOIN users u ON u.id = sp.user_id
             WHERE cs.section_id = ? AND cs.institution_id = ? ORDER BY u.name",
            [$s['id'], $inst]
        );
        json_success([
            'section' => $s,
            'classes' => array_map(static fn ($c) => cast_ints($c, ['slot_count', 'student_count']), $classes),
            'students' => $students,
        ]);
    }

    if (query_param('health')) {
        json_success(['academic_year_id' => $yearId] + health_report($inst, $yearId));
    }

    if (query_param('summary')) {
        $sections = list_sections($inst, ['academic_year_id' => $yearId]);
        $grades = db_all(
            "SELECT id, name, code, stage, sort_order FROM departments WHERE institution_id = ? AND kind = 'GRADE' ORDER BY sort_order, name",
            [$inst]
        );
        $byGrade = [];
        foreach ($sections as $s) {
            $byGrade[$s['department_id']][] = $s;
        }
        $stages = [];
        $totals = ['grades' => 0, 'sections' => 0, 'students' => 0, 'classes' => 0, 'sections_with_issues' => 0];
        foreach ($grades as $g) {
            $g = cast_ints($g, ['sort_order']);
            $list = $byGrade[$g['id']] ?? [];
            $issueCounts = [];
            $withIssues = 0;
            foreach ($list as $s) {
                $iss = section_issues($s);
                $withIssues += $iss ? 1 : 0;
                foreach ($iss as $i) {
                    $issueCounts[$i] = ($issueCounts[$i] ?? 0) + 1;
                }
            }
            $stage = $g['stage'] ?: stage_for_rank($g['sort_order'] ?: 14);
            $stages[$stage] ??= ['stage' => $stage, 'label' => GRADE_STAGES[$stage] ?? $stage, 'grades' => []];
            $stages[$stage]['grades'][] = $g + [
                'short' => grade_short($g['sort_order'], $g['code']),
                'section_count' => count($list),
                'student_count' => array_sum(array_column($list, 'student_count')),
                'class_count' => array_sum(array_column($list, 'class_count')),
                'sections_with_issues' => $withIssues,
                'issues' => (object) $issueCounts,
                'streams' => array_values(array_unique(array_filter(array_column($list, 'stream_name')))),
            ];
            $totals['grades']++;
            $totals['sections'] += count($list);
            $totals['students'] += array_sum(array_column($list, 'student_count'));
            $totals['classes'] += array_sum(array_column($list, 'class_count'));
            $totals['sections_with_issues'] += $withIssues;
        }
        // Keep the natural school order of stages.
        $ordered = array_values(array_filter(array_map(static fn ($k) => $stages[$k] ?? null, array_keys(GRADE_STAGES))));
        $unorganised = (int) db_val(
            "SELECT COUNT(*) FROM class_sections WHERE institution_id = ? AND academic_year_id = ? AND section_id IS NULL",
            [$inst, $yearId]
        );
        json_success(['academic_year_id' => $yearId, 'stages' => $ordered, 'totals' => $totals, 'unorganised_classes' => $unorganised]);
    }

    $items = list_sections($inst, [
        'academic_year_id' => $yearId,
        'department_id' => query_param('department_id'),
        'stream_id' => query_param('stream_id'),
        'q' => query_param('q'),
    ]);
    foreach ($items as &$s) {
        $s['issues'] = section_issues($s);
    }
    unset($s);
    json_success(['items' => $items, 'academic_year_id' => $yearId]);
}

/**
 * Validates the editable fields against the grade/year and returns [fields, warnings].
 * $current = existing row on PATCH (fields not sent keep their value).
 */
function validate_section(Validator $v, array $in, string $inst, string $yearId, array $grade, ?array $current): array
{
    $isPatch = $current !== null;
    $f = [];
    if (!$isPatch || array_key_exists('name', $in)) {
        $name = $v->string('name', true, 20);
        if ($name !== null) {
            $name = strtoupper(trim($name));
            if (!preg_match('/^[A-Z0-9][A-Z0-9 ._-]{0,19}$/', $name)) {
                $v->addError('name', 'Use a short section name such as A, B or ROSE');
            }
        }
        $f['name'] = $name;
    }
    if (!$isPatch || array_key_exists('class_teacher_id', $in)) {
        $f['class_teacher_id'] = $v->string('class_teacher_id', true, 36);
        if ($f['class_teacher_id'] && !db_val(
            "SELECT 1 FROM faculty_profiles fp JOIN users u ON u.id = fp.user_id WHERE fp.id = ? AND u.institution_id = ?",
            [$f['class_teacher_id'], $inst]
        )) {
            $v->addError('class_teacher_id', 'Faculty member not found');
        }
    }
    if (!$isPatch || array_key_exists('home_room', $in)) {
        $room = $v->string('home_room', true, 50);
        $f['home_room'] = $room !== null ? trim($room) : null;
    }
    if (!$isPatch || array_key_exists('capacity', $in)) {
        $f['capacity'] = $v->int('capacity', false, 1, 200);
    }
    $senior = ($grade['stage'] ?: stage_for_rank($grade['sort_order'] ?: 14)) === 'SENIOR_SECONDARY';
    if (!$isPatch || array_key_exists('stream_id', $in)) {
        $f['stream_id'] = $v->string('stream_id', false, 36);
        if ($f['stream_id'] && !$senior) {
            $v->addError('stream_id', 'Streams apply to Senior Secondary (Grade 11–12) sections only');
        } elseif ($f['stream_id'] && !db_val("SELECT 1 FROM streams WHERE id = ? AND institution_id = ?", [$f['stream_id'], $inst])) {
            $v->addError('stream_id', 'Stream not found');
        } elseif (!$f['stream_id'] && $senior) {
            $v->addError('stream_id', 'Choose a stream for a Senior Secondary section');
        }
    }
    $v->check();

    $selfId = $current['id'] ?? '';
    $name = $f['name'] ?? $current['name'];
    if (db_val("SELECT 1 FROM sections WHERE academic_year_id = ? AND department_id = ? AND name = ? AND id <> ?", [$yearId, $grade['id'], $name, $selfId])) {
        json_error('CONFLICT', "{$grade['name']} already has a section {$name}", 409, ['name' => 'Already exists']);
    }
    if (isset($f['home_room'])) {
        $taken = db_one(
            "SELECT sec.name, d.name AS grade_name FROM sections sec JOIN departments d ON d.id = sec.department_id
             WHERE sec.institution_id = ? AND sec.academic_year_id = ? AND LOWER(sec.home_room) = LOWER(?) AND sec.id <> ?",
            [$inst, $yearId, $f['home_room'], $selfId]
        );
        if ($taken) {
            json_error('ROOM_TAKEN', "{$f['home_room']} is already the home room of {$taken['grade_name']} · {$taken['name']}", 409, ['home_room' => 'Already in use']);
        }
    }
    $warnings = [];
    if (!empty($f['class_teacher_id'])) {
        $other = db_one(
            "SELECT sec.name, d.name AS grade_name FROM sections sec JOIN departments d ON d.id = sec.department_id
             WHERE sec.academic_year_id = ? AND sec.class_teacher_id = ? AND sec.id <> ? LIMIT 1",
            [$yearId, $f['class_teacher_id'], $selfId]
        );
        if ($other) {
            $warnings[] = "This teacher is also class teacher of {$other['grade_name']} · {$other['name']}";
        }
    }
    return [$f, $warnings];
}

if ($method === 'POST' && (input()['action'] ?? '') === 'apply_template') {
    $sec = find_section((string) (input()['id'] ?? ''), $inst);
    if (!$sec) {
        json_not_found('Section not found');
    }
    if (!grade_template($inst, $sec['department_id'], $sec['stream_id'])) {
        json_error('NO_TEMPLATE', "{$sec['grade_name']} has no subject template yet", 409);
    }
    $n = with_transaction(static fn () => apply_template($inst, $sec));
    json_success(['created' => $n, 'section' => find_section($sec['id'], $inst)], $n ? "{$n} subject(s) added from the template" : 'Already has every template subject');
}

if ($method === 'POST' && (input()['action'] ?? '') === 'generate') {
    $in = input();
    $v = validator();
    $deptId = $v->string('department_id', true, 36);
    $yearId = resolve_year($inst, $v->string('academic_year_id', false, 36));
    $grade = $deptId ? find_grade($deptId, $inst) : null;
    if (!$yearId) {
        $v->addError('academic_year_id', 'Create and activate an academic year first');
    }
    if ($deptId && (!$grade || $grade['kind'] !== 'GRADE')) {
        $v->addError('department_id', 'Grade not found');
    }
    $rows = is_array($in['sections'] ?? null) ? array_values($in['sections']) : [];
    if (!$rows || count($rows) > 26) {
        $v->addError('sections', 'Give between 1 and 26 sections');
    }
    $v->check();
    $names = [];
    $rooms = [];
    $teachers = [];
    $plan = [];
    $warnings = [];
    foreach ($rows as $i => $row) {
        $row = is_array($row) ? $row : [];
        $n = $i + 1;
        $name = strtoupper(trim((string) ($row['name'] ?? '')));
        $room = mb_strtolower(trim((string) ($row['home_room'] ?? '')));
        if ($name !== '' && isset($names[$name])) {
            json_validation_error(["sections.{$i}" => "Row {$n}: section {$name} appears twice"]);
        }
        if ($room !== '' && isset($rooms[$room])) {
            json_validation_error(["sections.{$i}" => "Row {$n}: home room {$row['home_room']} appears twice"]);
        }
        $names[$name] = $rooms[$room] = true;
        [$f, $w] = validate_section(validator($row), $row, $inst, $yearId, $grade, null);
        $plan[] = $f;
        array_push($warnings, ...array_map(static fn ($x) => "{$name}: {$x}", $w));
        // The same class teacher twice within this batch is allowed, but worth flagging.
        $teacher = $f['class_teacher_id'] ?? null;
        if ($teacher && isset($teachers[$teacher])) {
            $warnings[] = "{$name}: This teacher is also class teacher of {$grade['name']} · {$teachers[$teacher]} (in this batch)";
        }
        if ($teacher) $teachers[$teacher] ??= $name;
    }
    $applyTemplate = to_bool($in['apply_template'] ?? true);
    $created = with_transaction(function () use ($plan, $inst, $yearId, $grade, $applyTemplate) {
        $out = ['sections' => [], 'classes' => 0];
        foreach ($plan as $f) {
            $id = uuid_v4();
            db_exec(
                "INSERT INTO sections (id, institution_id, academic_year_id, department_id, name, stream_id, class_teacher_id, home_room, capacity)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [$id, $inst, $yearId, $grade['id'], $f['name'], $f['stream_id'], $f['class_teacher_id'], $f['home_room'], $f['capacity']]
            );
            $sec = find_section($id, $inst);
            if ($applyTemplate) {
                $out['classes'] += apply_template($inst, $sec);
            }
            $out['sections'][] = find_section($id, $inst);
        }
        return $out;
    });
    json_success($created + ['warnings' => $warnings], count($created['sections']) . " section(s) created with {$created['classes']} subject class(es)", 201);
}

if ($method === 'POST') {
    $in = input();
    $v = validator();
    $deptId = $v->string('department_id', true, 36);
    $yearId = resolve_year($inst, $v->string('academic_year_id', false, 36));
    if (!$yearId) {
        $v->addError('academic_year_id', 'Create and activate an academic year first');
    }
    $grade = $deptId ? find_grade($deptId, $inst) : null;
    if ($deptId && !$grade) {
        $v->addError('department_id', 'Grade not found');
    } elseif ($grade && $grade['kind'] !== 'GRADE') {
        $v->addError('department_id', "{$grade['name']} is a department, not a grade");
    }
    $v->check();
    [$f, $warnings] = validate_section($v, $in, $inst, $yearId, $grade, null);
    $id = uuid_v4();
    db_exec(
        "INSERT INTO sections (id, institution_id, academic_year_id, department_id, name, stream_id, class_teacher_id, home_room, capacity)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [$id, $inst, $yearId, $grade['id'], $f['name'], $f['stream_id'], $f['class_teacher_id'], $f['home_room'], $f['capacity']]
    );
    json_success(['section' => find_section($id, $inst), 'warnings' => $warnings], 'Section created', 201);
}

if ($method === 'PATCH') {
    $in = input();
    $v = validator();
    $id = $v->string('id', true, 36);
    $v->check();
    $current = db_one("SELECT * FROM sections WHERE id = ? AND institution_id = ?", [$id, $inst]);
    if (!$current) {
        json_not_found('Section not found');
    }
    $grade = find_grade($current['department_id'], $inst);
    [$f, $warnings] = validate_section($v, $in, $inst, $current['academic_year_id'], $grade, $current);
    if ($f) {
        $set = implode(', ', array_map(static fn ($k) => "{$k} = ?", array_keys($f)));
        db_exec("UPDATE sections SET {$set} WHERE id = ? AND institution_id = ?", [...array_values($f), $id, $inst]);
    }
    json_success(['section' => find_section($id, $inst), 'warnings' => $warnings], 'Section updated');
}

$id = (string) query_param('id', '');
if (!db_val("SELECT 1 FROM sections WHERE id = ? AND institution_id = ?", [$id, $inst])) {
    json_not_found('Section not found');
}
$classes = (int) db_val("SELECT COUNT(*) FROM class_sections WHERE section_id = ?", [$id]);
if ($classes > 0) {
    json_error('SECTION_IN_USE', "This section still has {$classes} subject class(es); move or delete them first", 409);
}
db_exec("DELETE FROM sections WHERE id = ? AND institution_id = ?", [$id, $inst]);
json_success(['id' => $id], 'Section deleted');
