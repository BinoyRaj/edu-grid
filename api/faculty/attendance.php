<?php
/**
 * /api/faculty/attendance.php — FACULTY (own classes only, LLD §8.1.3).
 *   GET  ?class_id=&date=YYYY-MM-DD (default today)  → roster with status + each student's class attendance %
 *   POST { class_id, date, records: [{ student_id, status: PRESENT|ABSENT|LATE|EXCUSED }] }  (upsert)
 * Past academic years are read-only; future dates are rejected.
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST']);
$faculty = current_faculty();
$inst = institution_id();

const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'];

$in = $method === 'POST' ? input() : $_GET;
$classId = trim((string) ($in['class_id'] ?? ''));
if ($classId === '') {
    json_validation_error(['class_id' => 'This field is required']);
}
$class = find_class($classId, $inst);
if (!$class) {
    json_not_found('Class not found');
}
if ($class['faculty_id'] !== $faculty['id']) {
    json_forbidden('You can only manage attendance for your own classes');
}

$v = validator($in);
$date = $v->date('date', false) ?? today();
if ($date > today()) {
    $v->addError('date', 'Attendance cannot be marked for a future date');
}

if ($method === 'GET') {
    $v->check();
    $roster = db_all(
        "SELECT sp.id AS student_id, u.name, sp.enrollment_number, a.status
         FROM enrollments e
         JOIN student_profiles sp ON sp.id = e.student_id
         JOIN users u ON u.id = sp.user_id
         LEFT JOIN attendance a ON a.student_id = sp.id AND a.class_id = e.class_id AND a.date = ?
         WHERE e.class_id = ? ORDER BY u.name",
        [$date, $classId]
    );
    $counts = [];
    foreach (db_all("SELECT student_id, status, COUNT(*) AS c FROM attendance WHERE class_id = ? GROUP BY student_id, status", [$classId]) as $r) {
        $counts[$r['student_id']][$r['status']] = (int) $r['c'];
    }
    foreach ($roster as &$s) {
        $sum = attendance_summary($counts[$s['student_id']] ?? []);
        $s['attendance_percentage'] = $sum['percentage'];
        $s['is_low'] = $sum['is_low'];
    }
    unset($s);
    json_success([
        'class'      => ['id' => $class['id'], 'name' => $class['name'], 'subject_name' => $class['subject_name'], 'read_only' => !$class['year_is_active']],
        'date'       => $date,
        'is_marked'  => count(array_filter($roster, static fn ($s) => $s['status'] !== null)) > 0,
        'students'   => $roster,
    ]);
}

// POST
if (!$class['year_is_active']) {
    json_forbidden('Past academic years are read-only', 'YEAR_READ_ONLY');
}
// Calendar guard: no attendance on holidays / vacations / weekly-off days unless classes are scheduled.
$cal = day_info($inst, $date, $class['department_id']);
if (!$cal['working']) {
    $weeklyOnly = $cal['kind'] === 'weekly';
    if (!$weeklyOnly || calendar_settings($inst)['block_attendance_when_closed']) {
        json_error('SCHOOL_CLOSED', "Attendance cannot be marked: {$cal['reason']}. Ask the admin to mark it as a day classes are held.", 409);
    }
}
$records = $in['records'] ?? null;
if (!is_array($records) || !$records) {
    $v->addError('records', 'Provide at least one attendance record');
}
$v->check();

$enrolled = array_flip(array_column(db_all("SELECT student_id FROM enrollments WHERE class_id = ?", [$classId]), 'student_id'));
$errors = [];
$clean = [];
foreach ($records as $i => $r) {
    $sid = is_array($r) ? (string) ($r['student_id'] ?? '') : '';
    $status = is_array($r) ? strtoupper((string) ($r['status'] ?? '')) : '';
    if (!isset($enrolled[$sid])) {
        $errors["records.{$i}.student_id"] = 'Student is not enrolled in this class';
    } elseif (!in_array($status, ATTENDANCE_STATUSES, true)) {
        $errors["records.{$i}.status"] = 'Must be one of: ' . implode(', ', ATTENDANCE_STATUSES);
    } else {
        $clean[$sid] = $status;
    }
}
if ($errors) {
    json_validation_error($errors);
}

with_transaction(function () use ($clean, $classId, $date) {
    foreach ($clean as $sid => $status) {
        $existing = db_val("SELECT id FROM attendance WHERE student_id = ? AND class_id = ? AND date = ?", [$sid, $classId, $date]);
        if ($existing) {
            db_exec("UPDATE attendance SET status = ? WHERE id = ?", [$status, $existing]);
        } else {
            db_exec("INSERT INTO attendance (id, student_id, class_id, date, status) VALUES (?, ?, ?, ?, ?)", [uuid_v4(), $sid, $classId, $date, $status]);
        }
    }
});

json_success(['class_id' => $classId, 'date' => $date, 'saved' => count($clean)], 'Attendance saved');
