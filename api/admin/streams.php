<?php
/**
 * /api/admin/streams.php — ADMIN. Senior-secondary streams (Science, Commerce, Humanities …).
 *   GET            list (+ how many sections use each, across all years)
 *   POST           { name, code }
 *   PATCH          { id, name }
 *   DELETE ?id=    409 STREAM_IN_USE while sections use it
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'PATCH', 'DELETE']);
require_role('ADMIN');
$inst = institution_id();

if ($method === 'GET') {
    $rows = db_all(
        "SELECT st.id, st.name, st.code, (SELECT COUNT(*) FROM sections sec WHERE sec.stream_id = st.id) AS section_count
         FROM streams st WHERE st.institution_id = ? ORDER BY st.name",
        [$inst]
    );
    json_success(['items' => array_map(static fn ($r) => cast_ints($r, ['section_count']), $rows)]);
}

if ($method === 'POST') {
    $v = validator();
    $name = $v->string('name', true, 100);
    $code = strtoupper((string) $v->string('code', true, 20));
    $v->check();
    if (db_val("SELECT 1 FROM streams WHERE institution_id = ? AND code = ?", [$inst, $code])) {
        json_error('CONFLICT', 'Stream code already exists', 409, ['code' => 'Already exists']);
    }
    $id = uuid_v4();
    db_exec("INSERT INTO streams (id, institution_id, name, code) VALUES (?, ?, ?, ?)", [$id, $inst, $name, $code]);
    json_success(['stream' => compact('id', 'name', 'code')], 'Stream created', 201);
}

if ($method === 'PATCH') {
    $v = validator();
    $id = $v->string('id', true, 36);
    $name = $v->string('name', true, 100);
    $v->check();
    if (!db_exec("UPDATE streams SET name = ? WHERE id = ? AND institution_id = ?", [$name, $id, $inst])
        && !db_val("SELECT 1 FROM streams WHERE id = ? AND institution_id = ?", [$id, $inst])) {
        json_not_found('Stream not found');
    }
    json_success(['stream' => db_one("SELECT id, name, code FROM streams WHERE id = ?", [$id])], 'Stream updated');
}

$id = (string) query_param('id', '');
if (!db_val("SELECT 1 FROM streams WHERE id = ? AND institution_id = ?", [$id, $inst])) {
    json_not_found('Stream not found');
}
if ($n = (int) db_val("SELECT COUNT(*) FROM sections WHERE stream_id = ?", [$id])) {
    json_error('STREAM_IN_USE', "{$n} section(s) use this stream", 409);
}
db_exec("DELETE FROM streams WHERE id = ? AND institution_id = ?", [$id, $inst]);
json_success(['id' => $id], 'Stream deleted');
