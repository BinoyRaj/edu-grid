<?php
/**
 * /api/admin/departments.php — ADMIN. Departments (subject groups) and grades share this table:
 * kind = 'DEPARTMENT' | 'GRADE'. Grades carry a stage and a sort_order (LKG=1 … Grade 12=14).
 *   GET   [?kind=GRADE|DEPARTMENT]  list (grades first, in school order) + subject / student / faculty
 *                                   counts (+ section count for grades in the active year)
 *   POST  { name, code, kind?, stage?, sort_order? }  — for a GRADE, stage & sort_order default from
 *                                   the name ("Grade 7", "UKG", "11th Standard" …)
 *   PATCH { id, name?, kind?, stage?, sort_order? }
 *   DELETE ?id=    only when unused
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'PATCH', 'DELETE']);
require_role('ADMIN');
$inst = institution_id();

if ($method === 'GET') {
    $params = [active_academic_year($inst)['id'] ?? '', $inst];
    $sql = "SELECT d.id, d.name, d.code, d.kind, d.stage, d.sort_order,
            (SELECT COUNT(*) FROM subjects s WHERE s.department_id = d.id) AS subject_count,
            (SELECT COUNT(*) FROM student_profiles sp WHERE sp.department_id = d.id) AS student_count,
            (SELECT COUNT(*) FROM faculty_profiles fp WHERE fp.department_id = d.id) AS faculty_count,
            (SELECT COUNT(*) FROM sections sec WHERE sec.department_id = d.id AND sec.academic_year_id = ?) AS section_count
         FROM departments d WHERE d.institution_id = ?";
    if ($kind = query_param('kind')) {
        $sql .= " AND d.kind = ?";
        $params[] = strtoupper((string) $kind);
    }
    $rows = db_all($sql . " ORDER BY CASE d.kind WHEN 'GRADE' THEN 0 ELSE 1 END, d.sort_order, d.name", $params);
    json_success(['items' => array_map(static function ($r) {
        $r = cast_ints($r, ['sort_order', 'subject_count', 'student_count', 'faculty_count', 'section_count']);
        $r['short'] = $r['kind'] === 'GRADE' ? grade_short($r['sort_order'], $r['code']) : null;
        return $r;
    }, $rows)]);
}

/** Grade fields: explicit values win, otherwise derived from the name. */
function grade_fields(Validator $v, string $name, ?array $current): array
{
    $in = input();
    $order = array_key_exists('sort_order', $in) ? $v->int('sort_order', true, 1, 99) : ($current['sort_order'] ?? null);
    if (!$order) {
        $order = grade_rank_from_name($name);
    }
    if (!$order) {
        $v->addError('sort_order', 'Could not tell which grade this is from the name — give sort_order (LKG=1, UKG=2, Grade 1=3 … Grade 12=14)');
    }
    $stage = array_key_exists('stage', $in) ? $v->enum('stage', array_keys(GRADE_STAGES)) : ($current['stage'] ?? null);
    return [$order, $stage ?: ($order ? stage_for_rank($order) : null)];
}

if ($method === 'POST') {
    $v = validator();
    $name = $v->string('name');
    $code = strtoupper((string) $v->string('code', true, 50));
    $kind = $v->enum('kind', ['DEPARTMENT', 'GRADE'], false, 'DEPARTMENT');
    [$order, $stage] = $kind === 'GRADE' && $name ? grade_fields($v, $name, null) : [0, null];
    $v->check();
    if (db_val("SELECT 1 FROM departments WHERE institution_id = ? AND code = ?", [$inst, $code])) {
        json_error('CONFLICT', 'Department code already exists', 409, ['code' => 'Already exists']);
    }
    $id = uuid_v4();
    db_exec(
        "INSERT INTO departments (id, institution_id, name, code, kind, stage, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [$id, $inst, $name, $code, $kind, $stage, (int) $order]
    );
    $label = $kind === 'GRADE' ? 'Grade' : 'Department';
    json_success(['department' => ['id' => $id, 'name' => $name, 'code' => $code, 'kind' => $kind, 'stage' => $stage, 'sort_order' => (int) $order]], "{$label} created", 201);
}

if ($method === 'PATCH') {
    $v = validator();
    $id = $v->string('id', true, 36);
    $v->check();
    $current = find_grade((string) $id, $inst);
    if (!$current) {
        json_not_found('Department not found');
    }
    $in = input();
    $name = array_key_exists('name', $in) ? $v->string('name') : $current['name'];
    $kind = array_key_exists('kind', $in) ? $v->enum('kind', ['DEPARTMENT', 'GRADE']) : $current['kind'];
    [$order, $stage] = $kind === 'GRADE' && $name ? grade_fields($v, $name, $current['kind'] === 'GRADE' ? $current : null) : [0, null];
    $v->check();
    if ($kind === 'DEPARTMENT' && $current['kind'] === 'GRADE' && db_val("SELECT 1 FROM sections WHERE department_id = ?", [$id])) {
        json_error('GRADE_IN_USE', 'This grade has sections; it cannot become a department', 409);
    }
    db_exec("UPDATE departments SET name = ?, kind = ?, stage = ?, sort_order = ? WHERE id = ? AND institution_id = ?",
        [$name, $kind, $stage, (int) $order, $id, $inst]);
    json_success(['department' => find_grade((string) $id, $inst)], 'Updated');
}

$id = (string) query_param('id', '');
if (db_val("SELECT 1 FROM sections WHERE department_id = ? AND institution_id = ?", [$id, $inst])) {
    json_error('GRADE_IN_USE', 'This grade still has sections', 409);
}
$deleted = db_exec("DELETE FROM departments WHERE id = ? AND institution_id = ?", [$id, $inst]);
$deleted ? json_success(['id' => $id], 'Department deleted') : json_not_found('Department not found');
