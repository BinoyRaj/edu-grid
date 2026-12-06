<?php
/**
 * /api/admin/schedules.php — ADMIN. Timetable slots for class sections.
 *   GET   ?class_id=        slots for a class, or for active-year classes filtered by any of
 *         ?section_id= ?department_id= (grade) ?faculty_id= ?room=  (no filter = the whole school)
 *   GET   ?free_teachers=1&day_of_week=&start_time=&end_time=[&subject_id=]
 *         teachers with nothing in that time (subject specialists first) + their weekly load
 *   GET   ?rooms=1          every room in use this year (home rooms + slot rooms) with its period count
 *   POST  { class_id, day_of_week, start_time, end_time, room? }   room defaults to the section's home room
 *         409 CONFLICT when the teacher, the room or the section is already busy then
 *   POST  { action: "copy", from_section_id, to_section_id, replace? }
 *         copy a section's timetable to another section, subject by subject (target room = its home room);
 *         slots that would clash are skipped and reported
 *   PATCH { id, class_id?, day_of_week?, start_time?, end_time?, room? }   change / move a slot (same checks)
 *   DELETE ?id=
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'PATCH', 'DELETE']);
require_role('ADMIN');
$inst = institution_id();

/** The slot's owning class must be in this institution; returns slot + class info. */
function find_slot(string $id, string $inst): ?array
{
    return db_one(
        "SELECT sc.*, cs.section_id FROM schedules sc JOIN class_sections cs ON cs.id = sc.class_id WHERE sc.id = ? AND cs.institution_id = ?",
        [$id, $inst]
    );
}

if ($method === 'GET') {
    $yearId = active_academic_year($inst)['id'] ?? '';

    if (query_param('free_teachers')) {
        $v = validator($_GET);
        $day = $v->enum('day_of_week', DAYS_OF_WEEK);
        $start = $v->time('start_time');
        $end = $v->time('end_time');
        $v->check();
        $subjectId = (string) query_param('subject_id', '');
        $rows = db_all(
            "SELECT fp.id AS faculty_id, u.name,
                (SELECT COUNT(*) FROM schedules sc JOIN class_sections cs ON cs.id = sc.class_id
                  WHERE cs.faculty_id = fp.id AND cs.academic_year_id = ?) AS weekly_periods,
                (SELECT COUNT(*) FROM schedules sc JOIN class_sections cs ON cs.id = sc.class_id
                  WHERE cs.faculty_id = fp.id AND cs.academic_year_id = ? AND sc.day_of_week = ?) AS periods_that_day,
                (SELECT COUNT(*) FROM class_sections cs WHERE cs.faculty_id = fp.id AND cs.academic_year_id = ? AND cs.subject_id = ?) AS teaches_subject
             FROM faculty_profiles fp JOIN users u ON u.id = fp.user_id
             WHERE u.institution_id = ? AND u.role = 'FACULTY'
               AND NOT EXISTS (SELECT 1 FROM schedules sc JOIN class_sections cs ON cs.id = sc.class_id
                  WHERE cs.faculty_id = fp.id AND cs.academic_year_id = ? AND sc.day_of_week = ? AND sc.start_time < ? AND sc.end_time > ?)
             ORDER BY u.name",
            [$yearId, $yearId, $day, $yearId, $subjectId, $inst, $yearId, $day, $end, $start]
        );
        $max = timetable_settings($inst)['max_teacher_periods'];
        $rows = array_map(static function ($r) use ($max) {
            $r = cast_ints($r, ['weekly_periods', 'periods_that_day', 'teaches_subject']);
            $r['teaches_subject'] = $r['teaches_subject'] > 0;
            $r['at_limit'] = $r['weekly_periods'] >= $max;
            return $r;
        }, $rows);
        usort($rows, static fn ($a, $b) => [$b['teaches_subject'], $a['at_limit'], $a['weekly_periods']] <=> [$a['teaches_subject'], $b['at_limit'], $b['weekly_periods']]);
        json_success(['items' => $rows, 'max_teacher_periods' => $max]);
    }

    if (query_param('rooms')) {
        $rooms = [];
        foreach (db_all("SELECT home_room AS room, (SELECT 1) AS is_home FROM sections WHERE institution_id = ? AND academic_year_id = ? AND home_room IS NOT NULL", [$inst, $yearId]) as $r) {
            $rooms[mb_strtolower($r['room'])] = ['room' => $r['room'], 'is_home_room' => true, 'periods' => 0];
        }
        foreach (db_all(
            "SELECT sc.room, COUNT(*) AS n FROM schedules sc JOIN class_sections cs ON cs.id = sc.class_id
             WHERE cs.institution_id = ? AND cs.academic_year_id = ? AND sc.room IS NOT NULL AND sc.room <> '' GROUP BY sc.room",
            [$inst, $yearId]
        ) as $r) {
            $k = mb_strtolower($r['room']);
            $rooms[$k] ??= ['room' => $r['room'], 'is_home_room' => false, 'periods' => 0];
            $rooms[$k]['periods'] += (int) $r['n'];
        }
        $list = array_values($rooms);
        usort($list, static fn ($a, $b) => strnatcasecmp($a['room'], $b['room']));
        json_success(['items' => $list]);
    }

    $params = [$inst];
    $sql = "SELECT sc.id, sc.class_id, sc.day_of_week, sc.start_time, sc.end_time, sc.room,
                cs.name AS class_name, s.name AS subject_name, s.code AS subject_code, cs.faculty_id, fu.name AS faculty_name, cs.section_id
            FROM schedules sc
            JOIN class_sections cs ON cs.id = sc.class_id
            JOIN subjects s ON s.id = cs.subject_id
            LEFT JOIN faculty_profiles fp ON fp.id = cs.faculty_id
            LEFT JOIN users fu ON fu.id = fp.user_id
            LEFT JOIN sections sec ON sec.id = cs.section_id
            WHERE cs.institution_id = ?";
    if ($classId = query_param('class_id')) {
        $sql .= " AND sc.class_id = ?";
        $params[] = $classId;
    } else {
        $sql .= " AND cs.academic_year_id = ?";
        $params[] = $yearId;
        foreach (['section_id' => 'cs.section_id', 'department_id' => 'sec.department_id', 'faculty_id' => 'cs.faculty_id'] as $key => $col) {
            if ($val = query_param($key)) {
                $sql .= " AND {$col} = ?";
                $params[] = $val;
            }
        }
        if ($room = query_param('room')) {
            $sql .= " AND LOWER(sc.room) = LOWER(?)";
            $params[] = $room;
        }
    }
    $sql .= " ORDER BY CASE sc.day_of_week WHEN 'MONDAY' THEN 1 WHEN 'TUESDAY' THEN 2 WHEN 'WEDNESDAY' THEN 3
              WHEN 'THURSDAY' THEN 4 WHEN 'FRIDAY' THEN 5 ELSE 6 END, sc.start_time";
    json_success(['items' => db_all($sql, $params)]);
}

$in = input();

if ($method === 'POST' && ($in['action'] ?? '') === 'copy') {
    $v = validator();
    $fromId = $v->string('from_section_id', true, 36);
    $toId = $v->string('to_section_id', true, 36);
    $v->check();
    $from = find_section((string) $fromId, $inst);
    $to = find_section((string) $toId, $inst);
    if (!$from || !$to) {
        json_not_found('Section not found');
    }
    if ($from['id'] === $to['id']) {
        json_validation_error(['to_section_id' => 'Choose a different section']);
    }
    $replace = to_bool($in['replace'] ?? false);
    $result = with_transaction(function () use ($from, $to, $replace, $inst) {
        $targetClass = [];
        foreach (db_all("SELECT id, subject_id FROM class_sections WHERE section_id = ?", [$to['id']]) as $c) {
            $targetClass[$c['subject_id']] = $c['id'];
        }
        if ($replace && $targetClass) {
            db_exec("DELETE FROM schedules WHERE class_id IN (" . placeholders(array_values($targetClass)) . ")", array_values($targetClass));
        }
        $copied = 0;
        $skipped = [];
        $slots = db_all(
            "SELECT sc.day_of_week, sc.start_time, sc.end_time, cs.subject_id, s.name AS subject_name
             FROM schedules sc JOIN class_sections cs ON cs.id = sc.class_id JOIN subjects s ON s.id = cs.subject_id
             WHERE cs.section_id = ? ORDER BY sc.day_of_week, sc.start_time",
            [$from['id']]
        );
        foreach ($slots as $sl) {
            $classId = $targetClass[$sl['subject_id']] ?? null;
            $when = ucfirst(strtolower($sl['day_of_week'])) . " {$sl['start_time']}";
            if (!$classId) {
                $skipped[] = "{$when} {$sl['subject_name']}: {$to['label']} has no {$sl['subject_name']} class";
                continue;
            }
            if ($clash = timetable_clash($classId, $sl['day_of_week'], $sl['start_time'], $sl['end_time'], $to['home_room'])) {
                $skipped[] = "{$when} {$sl['subject_name']}: {$clash}";
                continue;
            }
            db_exec(
                "INSERT INTO schedules (id, class_id, day_of_week, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?)",
                [uuid_v4(), $classId, $sl['day_of_week'], $sl['start_time'], $sl['end_time'], $to['home_room']]
            );
            $copied++;
        }
        return compact('copied', 'skipped');
    });
    json_success($result, "{$result['copied']} slot(s) copied to {$to['label']}");
}

if ($method === 'POST' || $method === 'PATCH') {
    $current = null;
    if ($method === 'PATCH') {
        $current = find_slot((string) ($in['id'] ?? ''), $inst);
        if (!$current) {
            json_not_found('Timetable slot not found');
        }
    }
    $v = validator();
    $pick = static fn (string $k) => $current === null || array_key_exists($k, $in);
    $classId = $pick('class_id') ? $v->string('class_id', true, 36) : $current['class_id'];
    $day = $pick('day_of_week') ? $v->enum('day_of_week', DAYS_OF_WEEK) : $current['day_of_week'];
    $start = $pick('start_time') ? $v->time('start_time') : $current['start_time'];
    $end = $pick('end_time') ? $v->time('end_time') : $current['end_time'];
    $room = $pick('room') ? $v->string('room', false, 50) : $current['room'];
    if ($start && $end && $end <= $start) {
        $v->addError('end_time', 'End time must be after start time');
    }
    $class = $classId ? find_class($classId, $inst) : null;
    if ($classId && !$class) {
        $v->addError('class_id', 'Class not found');
    }
    if ($current && $class && $class['section_id'] !== $current['section_id']) {
        $v->addError('class_id', 'A slot can only switch to another subject of the same section');
    }
    $v->check();
    if (($room === null || $room === '') && $class['section_id']) {
        $room = db_val("SELECT home_room FROM sections WHERE id = ?", [$class['section_id']]) ?: null;
    }
    if ($clash = timetable_clash($classId, $day, $start, $end, $room, $current['id'] ?? '')) {
        json_error('CONFLICT', $clash, 409);
    }
    $slot = ['class_id' => $classId, 'day_of_week' => $day, 'start_time' => $start, 'end_time' => $end, 'room' => $room];
    if ($current) {
        db_exec("UPDATE schedules SET class_id = ?, day_of_week = ?, start_time = ?, end_time = ?, room = ? WHERE id = ?", [...array_values($slot), $current['id']]);
        json_success(['schedule' => ['id' => $current['id']] + $slot], 'Timetable slot updated');
    }
    $id = uuid_v4();
    db_exec("INSERT INTO schedules (id, class_id, day_of_week, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?)", [$id, ...array_values($slot)]);
    json_success(['schedule' => compact('id') + $slot], 'Timetable slot added', 201);
}

$id = (string) query_param('id', '');
$deleted = db_exec(
    "DELETE FROM schedules WHERE id = ? AND class_id IN (SELECT id FROM class_sections WHERE institution_id = ?)",
    [$id, $inst]
);
$deleted ? json_success(['id' => $id], 'Timetable slot removed') : json_not_found('Timetable slot not found');
