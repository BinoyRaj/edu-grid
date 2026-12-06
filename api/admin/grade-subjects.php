<?php
/**
 * /api/admin/grade-subjects.php — ADMIN. Subject templates: which subjects a grade (or a grade's
 * stream, for 11–12) studies and how many periods a week. Used to set up sections and by the setup checks.
 *   GET    ?department_id=[&stream_id=]   template rows (stream_id given → common rows + that stream's)
 *   POST   { department_id, subject_id, periods_per_week, stream_id? }   (409 if already in the template)
 *   PATCH  { id, periods_per_week }
 *   DELETE ?id=
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'PATCH', 'DELETE']);
require_role('ADMIN');
$inst = institution_id();

if ($method === 'GET') {
    $gradeId = (string) query_param('department_id', '');
    if (!find_grade($gradeId, $inst)) {
        json_not_found('Grade not found');
    }
    if ($streamId = query_param('stream_id')) {
        json_success(['items' => grade_template($inst, $gradeId, (string) $streamId)]);
    }
    $rows = db_all(
        "SELECT gs.id, gs.subject_id, s.name AS subject_name, s.code AS subject_code, gs.stream_id, st.name AS stream_name, gs.periods_per_week
         FROM grade_subjects gs JOIN subjects s ON s.id = gs.subject_id LEFT JOIN streams st ON st.id = gs.stream_id
         WHERE gs.institution_id = ? AND gs.department_id = ? ORDER BY st.name, s.name",
        [$inst, $gradeId]
    );
    json_success(['items' => array_map(static fn ($r) => cast_ints($r, ['periods_per_week']), $rows)]);
}

if ($method === 'POST') {
    $v = validator();
    $gradeId = $v->string('department_id', true, 36);
    $subjectId = $v->string('subject_id', true, 36);
    $streamId = $v->string('stream_id', false, 36);
    $periods = $v->int('periods_per_week', true, 1, 20);
    $grade = $gradeId ? find_grade($gradeId, $inst) : null;
    if ($gradeId && (!$grade || $grade['kind'] !== 'GRADE')) {
        $v->addError('department_id', 'Grade not found');
    }
    if ($subjectId && !db_val("SELECT 1 FROM subjects WHERE id = ? AND institution_id = ?", [$subjectId, $inst])) {
        $v->addError('subject_id', 'Subject not found');
    }
    if ($streamId && !db_val("SELECT 1 FROM streams WHERE id = ? AND institution_id = ?", [$streamId, $inst])) {
        $v->addError('stream_id', 'Stream not found');
    }
    $v->check();
    if (db_val("SELECT 1 FROM grade_subjects WHERE department_id = ? AND subject_id = ? AND COALESCE(stream_id, '') = ?", [$gradeId, $subjectId, $streamId ?? ''])) {
        json_error('CONFLICT', 'That subject is already in this template', 409, ['subject_id' => 'Already added']);
    }
    $id = uuid_v4();
    db_exec(
        "INSERT INTO grade_subjects (id, institution_id, department_id, stream_id, subject_id, periods_per_week) VALUES (?, ?, ?, ?, ?, ?)",
        [$id, $inst, $gradeId, $streamId, $subjectId, $periods]
    );
    json_success(['item' => db_one("SELECT * FROM grade_subjects WHERE id = ?", [$id])], 'Added to the template', 201);
}

if ($method === 'PATCH') {
    $v = validator();
    $id = $v->string('id', true, 36);
    $periods = $v->int('periods_per_week', true, 1, 20);
    $v->check();
    if (!db_val("SELECT 1 FROM grade_subjects WHERE id = ? AND institution_id = ?", [$id, $inst])) {
        json_not_found('Template row not found');
    }
    db_exec("UPDATE grade_subjects SET periods_per_week = ? WHERE id = ?", [$periods, $id]);
    json_success(['id' => $id, 'periods_per_week' => $periods], 'Template updated');
}

$id = (string) query_param('id', '');
$deleted = db_exec("DELETE FROM grade_subjects WHERE id = ? AND institution_id = ?", [$id, $inst]);
$deleted ? json_success(['id' => $id], 'Removed from the template') : json_not_found('Template row not found');
