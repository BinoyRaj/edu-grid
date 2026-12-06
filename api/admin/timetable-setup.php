<?php
/**
 * /api/admin/timetable-setup.php — ADMIN. Bell schedules per stage + timetable settings.
 *   GET                       { settings, stages: [{ stage, label, derived, periods[] }] }
 *                             (a stage with no bell schedule shows periods derived from its slots)
 *   POST { stage, periods: [{ start_time, end_time, label? }] }   replace that stage's bell schedule
 *                             (periods must be in order and must not overlap; [] clears it)
 *   POST { settings: { max_teacher_periods?, include_saturday? } }
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST']);
require_role('ADMIN');
$inst = institution_id();

if ($method === 'GET') {
    $stages = [];
    foreach (GRADE_STAGES as $stage => $label) {
        $stages[] = ['stage' => $stage, 'label' => $label] + bell_for_stage($inst, $stage);
    }
    json_success(['settings' => timetable_settings($inst), 'stages' => $stages]);
}

$in = input();
if (isset($in['settings']) && is_array($in['settings'])) {
    $v = validator($in['settings']);
    $cur = timetable_settings($inst);
    $max = $v->has('max_teacher_periods') ? $v->int('max_teacher_periods', true, 1, 80) : $cur['max_teacher_periods'];
    $sat = $v->has('include_saturday') ? $v->bool('include_saturday') : $cur['include_saturday'];
    $v->check();
    db_exec("DELETE FROM timetable_settings WHERE institution_id = ?", [$inst]);
    db_exec("INSERT INTO timetable_settings (institution_id, max_teacher_periods, include_saturday) VALUES (?, ?, ?)", [$inst, $max, $sat ? 1 : 0]);
    json_success(['settings' => timetable_settings($inst)], 'Timetable settings saved');
}

$v = validator();
$stage = $v->enum('stage', array_keys(GRADE_STAGES));
$periods = $in['periods'] ?? null;
if (!is_array($periods)) {
    $v->addError('periods', 'Give the list of periods');
    $periods = [];
}
$clean = [];
foreach (array_values($periods) as $i => $p) {
    $pv = validator(is_array($p) ? $p : []);
    $start = $pv->time('start_time');
    $end = $pv->time('end_time');
    $label = $pv->string('label', false, 30);
    $n = $i + 1;
    if ($pv->errors()) {
        $v->addError("periods.{$i}", "Period {$n}: enter a start and end time");
    } elseif ($end <= $start) {
        $v->addError("periods.{$i}", "Period {$n}: end must be after start");
    } elseif ($clean && $start < end($clean)['end_time']) {
        $v->addError("periods.{$i}", "Period {$n} starts before period " . ($n - 1) . ' ends');
    } else {
        $clean[] = ['start_time' => $start, 'end_time' => $end, 'label' => $label ?: null];
    }
}
$v->check();
with_transaction(function () use ($inst, $stage, $clean) {
    db_exec("DELETE FROM bell_periods WHERE institution_id = ? AND stage = ?", [$inst, $stage]);
    foreach ($clean as $i => $p) {
        db_exec(
            "INSERT INTO bell_periods (id, institution_id, stage, period_no, label, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [uuid_v4(), $inst, $stage, $i + 1, $p['label'], $p['start_time'], $p['end_time']]
        );
    }
});
json_success(['stage' => $stage] + bell_for_stage($inst, $stage), GRADE_STAGES[$stage] . ' bell schedule saved');
