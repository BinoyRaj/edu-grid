<?php
/**
 * /api/admin/classes.php — ADMIN. Class sections (scoped to the active academic year by default).
 *   GET   ?academic_year_id=|all [&section_id=|none &department_id=]
 *         list classes (+ subject, faculty, student count, section); section_id=none → not yet in a section
 *   POST  { section_id, subject_id, faculty_id? }   — preferred: year, grade and name come from the section
 *         { name, department_id, subject_id, faculty_id?, academic_year_id? }   — legacy, no section
 *         409 DUPLICATE_SUBJECT when the section already has that subject
 *   PATCH { id, name?, faculty_id?, section_id? (null = take out of its section) }
 *         409 CONFLICT when the new teacher is already busy at one of the class's timetable slots
 *   PATCH { class_ids: [...], faculty_id }   assign one teacher to many classes; classes whose slots
 *         would double-book the teacher are skipped and reported
 *   DELETE ?id=
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'PATCH', 'DELETE']);
require_role('ADMIN');
$inst = institution_id();

function list_classes(string $inst, ?string $yearId, array $f = []): array
{
    $params = [$inst];
    $sql = "SELECT cs.id, cs.name, cs.academic_year_id, ay.name AS academic_year_name, ay.is_active AS year_is_active,
                cs.department_id, d.name AS department_name, cs.subject_id, s.name AS subject_name, s.code AS subject_code,
                cs.faculty_id, fu.name AS faculty_name, cs.section_id, sec.name AS section_name,
                gd.id AS grade_id, gd.name AS grade_name, gd.code AS grade_code, gd.sort_order AS grade_order,
                (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = cs.id) AS student_count
            FROM class_sections cs
            JOIN academic_years ay ON ay.id = cs.academic_year_id
            JOIN departments d ON d.id = cs.department_id
            JOIN subjects s ON s.id = cs.subject_id
            LEFT JOIN faculty_profiles fp ON fp.id = cs.faculty_id
            LEFT JOIN users fu ON fu.id = fp.user_id
            LEFT JOIN sections sec ON sec.id = cs.section_id
            LEFT JOIN departments gd ON gd.id = sec.department_id
            WHERE cs.institution_id = ?";
    if ($yearId !== null) {
        $sql .= " AND cs.academic_year_id = ?";
        $params[] = $yearId;
    }
    if (($f['section_id'] ?? null) === 'none') {
        $sql .= " AND cs.section_id IS NULL";
    } elseif (!empty($f['section_id'])) {
        $sql .= " AND cs.section_id = ?";
        $params[] = $f['section_id'];
    }
    if (!empty($f['department_id'])) { // grade (via the section) or the class's own department
        $sql .= " AND (sec.department_id = ? OR (cs.section_id IS NULL AND cs.department_id = ?))";
        array_push($params, $f['department_id'], $f['department_id']);
    }
    if (!empty($f['id'])) {
        $sql .= " AND cs.id = ?";
        $params[] = $f['id'];
    }
    $rows = db_all($sql . " ORDER BY ay.start_date DESC, gd.sort_order, sec.name, cs.name, s.name", $params);
    return array_map(static function ($r) {
        $r = cast_ints(cast_bools($r, ['year_is_active']), ['student_count', 'grade_order']);
        $r['section_label'] = $r['section_id'] ? section_label($r['grade_order'], (string) $r['grade_code'], (string) $r['section_name']) : null;
        unset($r['grade_order'], $r['grade_code']);
        return $r;
    }, $rows);
}

/** 409 when the section already teaches that subject. */
function assert_subject_free(string $sectionId, string $subjectId, string $exceptClassId = ''): void
{
    if (db_val("SELECT 1 FROM class_sections WHERE section_id = ? AND subject_id = ? AND id <> ?", [$sectionId, $subjectId, $exceptClassId])) {
        json_error('DUPLICATE_SUBJECT', 'This section already has a class for that subject', 409, ['subject_id' => 'Already in this section']);
    }
}

function assert_faculty(?string $facultyId, string $inst, Validator $v): void
{
    if ($facultyId && !db_val(
        "SELECT 1 FROM faculty_profiles fp JOIN users u ON u.id = fp.user_id WHERE fp.id = ? AND u.institution_id = ?",
        [$facultyId, $inst]
    )) {
        $v->addError('faculty_id', 'Faculty member not found');
    }
}

if ($method === 'GET') {
    $yearParam = query_param('academic_year_id');
    if ($yearParam === 'all') {
        $yearId = null;
    } elseif ($yearParam) {
        $yearId = $yearParam;
    } else {
        $active = active_academic_year($inst);
        if (!$active) {
            json_success(['items' => [], 'academic_year' => null]);
        }
        $yearId = $active['id'];
    }
    $filters = ['section_id' => query_param('section_id'), 'department_id' => query_param('department_id')];
    json_success(['items' => list_classes($inst, $yearId, $filters), 'academic_year_id' => $yearId]);
}

if ($method === 'POST' && ($sectionIdIn = (string) (input()['section_id'] ?? '')) !== '') {
    // Section-based create: year, grade and class name all come from the section.
    $v = validator();
    $subjectId = $v->string('subject_id', true, 36);
    $facultyId = $v->string('faculty_id', false, 36);
    $sec = find_section($sectionIdIn, $inst);
    if (!$sec) {
        $v->addError('section_id', 'Section not found');
    }
    if ($subjectId && !db_val("SELECT 1 FROM subjects WHERE id = ? AND institution_id = ?", [$subjectId, $inst])) {
        $v->addError('subject_id', 'Subject not found');
    }
    assert_faculty($facultyId, $inst, $v);
    $v->check();
    assert_subject_free($sec['id'], $subjectId);
    $id = uuid_v4();
    db_exec(
        "INSERT INTO class_sections (id, institution_id, academic_year_id, department_id, subject_id, faculty_id, name, section_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [$id, $inst, $sec['academic_year_id'], $sec['department_id'], $subjectId, $facultyId, $sec['label'], $sec['id']]
    );
    json_success(['class' => list_classes($inst, null, ['id' => $id])[0] ?? null], 'Class created', 201);
}

if ($method === 'POST') {
    $v = validator();
    $name = $v->string('name', true, 100);
    $deptId = $v->string('department_id', true, 36);
    $subjectId = $v->string('subject_id', true, 36);
    $facultyId = $v->string('faculty_id', false, 36);
    $yearId = $v->string('academic_year_id', false, 36);
    if (!$yearId) {
        $yearId = active_academic_year($inst)['id'] ?? null;
        if (!$yearId) {
            $v->addError('academic_year_id', 'Create and activate an academic year first');
        }
    } elseif (!db_val("SELECT 1 FROM academic_years WHERE id = ? AND institution_id = ?", [$yearId, $inst])) {
        $v->addError('academic_year_id', 'Academic year not found');
    }
    if ($deptId && !db_val("SELECT 1 FROM departments WHERE id = ? AND institution_id = ?", [$deptId, $inst])) {
        $v->addError('department_id', 'Department not found');
    }
    if ($subjectId && !db_val("SELECT 1 FROM subjects WHERE id = ? AND institution_id = ?", [$subjectId, $inst])) {
        $v->addError('subject_id', 'Subject not found');
    }
    assert_faculty($facultyId, $inst, $v);
    $v->check();

    $id = uuid_v4();
    db_exec(
        "INSERT INTO class_sections (id, institution_id, academic_year_id, department_id, subject_id, faculty_id, name) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [$id, $inst, $yearId, $deptId, $subjectId, $facultyId, $name]
    );
    $created = list_classes($inst, null, ['id' => $id])[0] ?? null;
    json_success(['class' => $created], 'Class created', 201);
}

/** First slot of the class at which $facultyId is already teaching something else, as a message. */
function teacher_busy_for_class(string $classId, ?string $facultyId): ?string
{
    if (!$facultyId) {
        return null;
    }
    $c = db_one(
        "SELECT o.name, s.name AS subject, x.day_of_week, x.start_time, x.end_time
         FROM schedules mine JOIN class_sections me ON me.id = mine.class_id
         JOIN class_sections o ON o.faculty_id = ? AND o.academic_year_id = me.academic_year_id AND o.id <> me.id
         JOIN schedules x ON x.class_id = o.id AND x.day_of_week = mine.day_of_week AND x.start_time < mine.end_time AND x.end_time > mine.start_time
         JOIN subjects s ON s.id = o.subject_id
         WHERE me.id = ? LIMIT 1",
        [$facultyId, $classId]
    );
    return $c ? "Teacher is already teaching {$c['name']} · {$c['subject']} on " . ucfirst(strtolower($c['day_of_week'])) . " {$c['start_time']}–{$c['end_time']}" : null;
}

if ($method === 'PATCH' && is_array(input()['class_ids'] ?? null)) {
    $in = input();
    $v = validator();
    $facultyId = $v->string('faculty_id', false, 36);
    assert_faculty($facultyId, $inst, $v);
    $ids = array_values(array_unique(array_filter(array_map('strval', $in['class_ids']))));
    if (!$ids || count($ids) > 200) {
        $v->addError('class_ids', 'Choose between 1 and 200 classes');
    }
    $v->check();
    $result = with_transaction(function () use ($ids, $facultyId, $inst) {
        $updated = [];
        $skipped = [];
        foreach ($ids as $cid) {
            $class = find_class($cid, $inst);
            if (!$class) {
                $skipped[] = ['class_id' => $cid, 'reason' => 'Class not found'];
                continue;
            }
            if ($busy = teacher_busy_for_class($cid, $facultyId)) {
                $skipped[] = ['class_id' => $cid, 'reason' => "{$class['name']} · {$class['subject_name']}: {$busy}"];
                continue;
            }
            db_exec("UPDATE class_sections SET faculty_id = ? WHERE id = ? AND institution_id = ?", [$facultyId, $cid, $inst]);
            $updated[] = $cid;
        }
        return compact('updated', 'skipped');
    });
    json_success($result, count($result['updated']) . ' class(es) updated' . ($result['skipped'] ? ', ' . count($result['skipped']) . ' skipped' : ''));
}

if ($method === 'PATCH') {
    $v = validator();
    $id = $v->string('id', true, 36);
    $v->check();
    if (!find_class($id, $inst)) {
        json_not_found('Class not found');
    }
    $in = input();
    if (array_key_exists('name', $in)) {
        $name = $v->string('name', true, 100);
        $v->check();
        db_exec("UPDATE class_sections SET name = ? WHERE id = ? AND institution_id = ?", [$name, $id, $inst]);
    }
    if (array_key_exists('faculty_id', $in)) {
        $facultyId = $v->string('faculty_id', false, 36);
        assert_faculty($facultyId, $inst, $v);
        $v->check();
        if ($busy = teacher_busy_for_class($id, $facultyId)) {
            json_error('CONFLICT', $busy, 409);
        }
        db_exec("UPDATE class_sections SET faculty_id = ? WHERE id = ? AND institution_id = ?", [$facultyId, $id, $inst]);
    }
    if (array_key_exists('section_id', $in)) {
        $class = find_class($id, $inst);
        $target = $in['section_id'] ? find_section((string) $in['section_id'], $inst) : null;
        if ($in['section_id'] && !$target) {
            json_validation_error(['section_id' => 'Section not found']);
        }
        if ($target && $target['academic_year_id'] !== $class['academic_year_id']) {
            json_validation_error(['section_id' => 'Section belongs to a different academic year']);
        }
        if ($target) {
            assert_subject_free($target['id'], $class['subject_id'], $id);
        }
        db_exec("UPDATE class_sections SET section_id = ? WHERE id = ? AND institution_id = ?", [$target['id'] ?? null, $id, $inst]);
    }
    json_success(['class' => list_classes($inst, null, ['id' => $id])[0] ?? null], 'Class updated');
}

$id = (string) query_param('id', '');
$deleted = db_exec("DELETE FROM class_sections WHERE id = ? AND institution_id = ?", [$id, $inst]);
$deleted ? json_success(['id' => $id], 'Class deleted') : json_not_found('Class not found');
