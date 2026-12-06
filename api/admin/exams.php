<?php
/**
 * /api/admin/exams.php — ADMIN. Create & list exams (LLD §6.4).
 *   GET   ?class_id=&academic_year_id=|all     (default: active year)
 *   POST  { class_id, name, exam_date, max_marks }   (active-year classes only)
 *   DELETE ?id=
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'DELETE']);
require_role('ADMIN');
$inst = institution_id();

if ($method === 'GET') {
    $params = [$inst];
    $sql = "SELECT ex.id, ex.class_id, ex.name, ex.exam_date, ex.max_marks, cs.name AS class_name, s.name AS subject_name,
                ay.name AS academic_year_name, ay.is_active AS year_is_active,
                (SELECT COUNT(*) FROM marks m WHERE m.exam_id = ex.id) AS marks_entered,
                (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = ex.class_id) AS student_count,
                (SELECT AVG(m.marks_obtained) FROM marks m WHERE m.exam_id = ex.id) AS average_marks
            FROM exams ex
            JOIN class_sections cs ON cs.id = ex.class_id
            JOIN subjects s ON s.id = cs.subject_id
            JOIN academic_years ay ON ay.id = cs.academic_year_id
            WHERE cs.institution_id = ?";
    if ($classId = query_param('class_id')) {
        $sql .= " AND ex.class_id = ?";
        $params[] = $classId;
    }
    $year = query_param('academic_year_id');
    if ($year !== 'all') {
        $sql .= " AND cs.academic_year_id = ?";
        $params[] = $year ?: (active_academic_year($inst)['id'] ?? '');
    }
    $rows = db_all($sql . " ORDER BY ex.exam_date DESC", $params);
    $rows = array_map(static function ($r) {
        $r = cast_ints(cast_bools($r, ['year_is_active']), ['max_marks', 'marks_entered', 'student_count']);
        $r['average_marks'] = $r['average_marks'] !== null ? round((float) $r['average_marks'], 2) : null;
        return $r;
    }, $rows);
    json_success(['items' => $rows]);
}

if ($method === 'POST') {
    $v = validator();
    $classId = $v->string('class_id', true, 36);
    $name = $v->string('name');
    $date = $v->date('exam_date');
    $max = $v->int('max_marks', true, 1, 1000);
    $class = $classId ? find_class($classId, $inst) : null;
    if ($classId && !$class) {
        $v->addError('class_id', 'Class not found');
    } elseif ($class && !$class['year_is_active']) {
        $v->addError('class_id', 'Exams can only be created for classes in the active academic year');
    }
    $v->check();
    $id = uuid_v4();
    db_exec("INSERT INTO exams (id, class_id, name, exam_date, max_marks) VALUES (?, ?, ?, ?, ?)", [$id, $classId, $name, $date, $max]);
    // Soft calendar check: warn (never block) when the paper falls on a closed day for this grade.
    $warnings = [];
    $cal = day_info($inst, $date, $class['department_id']);
    if (!$cal['working']) {
        $warnings[] = "{$date} is not a school day ({$cal['reason']}). Check the academic calendar.";
    }
    json_success(['exam' => ['id' => $id, 'class_id' => $classId, 'name' => $name, 'exam_date' => $date, 'max_marks' => $max], 'warnings' => $warnings], 'Exam created', 201);
}

$id = (string) query_param('id', '');
$deleted = db_exec(
    "DELETE FROM exams WHERE id = ? AND class_id IN (SELECT id FROM class_sections WHERE institution_id = ?)",
    [$id, $inst]
);
$deleted ? json_success(['id' => $id], 'Exam deleted') : json_not_found('Exam not found');
