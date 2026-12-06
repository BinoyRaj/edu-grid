<?php
/**
 * /api/admin/schedules.php — ADMIN. Timetable slots for class sections.
 *   GET   ?class_id=        slots for a class, or for every active-year class
 *   POST  { class_id, day_of_week, start_time, end_time, room? }
 *         409 CONFLICT when the class's teacher already has an overlapping slot (no double-booking)
 *   DELETE ?id=
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'DELETE']);
require_role('ADMIN');
$inst = institution_id();

if ($method === 'GET') {
    $params = [$inst];
    $sql = "SELECT sc.id, sc.class_id, sc.day_of_week, sc.start_time, sc.end_time, sc.room,
                cs.name AS class_name, s.name AS subject_name, fu.name AS faculty_name
            FROM schedules sc
            JOIN class_sections cs ON cs.id = sc.class_id
            JOIN subjects s ON s.id = cs.subject_id
            LEFT JOIN faculty_profiles fp ON fp.id = cs.faculty_id
            LEFT JOIN users fu ON fu.id = fp.user_id
            WHERE cs.institution_id = ?";
    if ($classId = query_param('class_id')) {
        $sql .= " AND sc.class_id = ?";
        $params[] = $classId;
    } else {
        $active = active_academic_year($inst);
        $sql .= " AND cs.academic_year_id = ?";
        $params[] = $active['id'] ?? '';
    }
    $sql .= " ORDER BY CASE sc.day_of_week WHEN 'MONDAY' THEN 1 WHEN 'TUESDAY' THEN 2 WHEN 'WEDNESDAY' THEN 3
              WHEN 'THURSDAY' THEN 4 WHEN 'FRIDAY' THEN 5 ELSE 6 END, sc.start_time";
    json_success(['items' => db_all($sql, $params)]);
}

if ($method === 'POST') {
    $v = validator();
    $classId = $v->string('class_id', true, 36);
    $day = $v->enum('day_of_week', DAYS_OF_WEEK);
    $start = $v->time('start_time');
    $end = $v->time('end_time');
    $room = $v->string('room', false, 50);
    if ($start && $end && $end <= $start) {
        $v->addError('end_time', 'End time must be after start time');
    }
    if ($classId && !find_class($classId, $inst)) {
        $v->addError('class_id', 'Class not found');
    }
    $v->check();
    // A teacher cannot be in two places at once: reject overlapping slots for the same faculty member.
    $clash = db_one(
        "SELECT sc.start_time, sc.end_time, c2.name AS class_name, s2.name AS subject_name
         FROM class_sections me
         JOIN class_sections c2 ON c2.faculty_id = me.faculty_id AND c2.academic_year_id = me.academic_year_id
         JOIN schedules sc ON sc.class_id = c2.id
         JOIN subjects s2 ON s2.id = c2.subject_id
         WHERE me.id = ? AND me.faculty_id IS NOT NULL AND sc.day_of_week = ?
           AND sc.start_time < ? AND sc.end_time > ?
         LIMIT 1",
        [$classId, $day, $end, $start]
    );
    if ($clash) {
        json_error('CONFLICT', "Teacher is already teaching {$clash['class_name']} · {$clash['subject_name']} on {$day} {$clash['start_time']}–{$clash['end_time']}", 409);
    }
    $id = uuid_v4();
    db_exec(
        "INSERT INTO schedules (id, class_id, day_of_week, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?)",
        [$id, $classId, $day, $start, $end, $room]
    );
    json_success(['schedule' => compact('id') + ['class_id' => $classId, 'day_of_week' => $day, 'start_time' => $start, 'end_time' => $end, 'room' => $room]], 'Timetable slot added', 201);
}

$id = (string) query_param('id', '');
$deleted = db_exec(
    "DELETE FROM schedules WHERE id = ? AND class_id IN (SELECT id FROM class_sections WHERE institution_id = ?)",
    [$id, $inst]
);
$deleted ? json_success(['id' => $id], 'Timetable slot removed') : json_not_found('Timetable slot not found');
