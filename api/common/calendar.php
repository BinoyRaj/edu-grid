<?php
/**
 * GET /api/common/calendar.php?from=YYYY-MM-DD&to=YYYY-MM-DD — every signed-in role (incl. PARENT).
 * One merged, read-only feed for the caller's institution:
 *   events     calendar events (school-wide + grade-specific)
 *   off_days   school-wide non-working dates (weekly offs + holidays/vacations without classes)
 *   exams      exam dates grouped by date+name, limited to what the caller may see
 *              (admin: all · faculty: own classes · student: enrolled · parent: children's)
 *   birthdays  student & faculty birthdays that fall in the range (names + grade only)
 * Add &format=ics to download the same events + exams as an .ics file (birthdays excluded).
 * Defaults to the active academic year. institution_id comes from the session only.
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

allow_methods(['GET']);
$ctx = require_auth();
$inst = institution_id();
$role = $ctx['role'];

$year = active_academic_year($inst);
$v = validator($_GET);
$from = $v->date('from', false) ?? ($year['start_date'] ?? today());
$to = $v->date('to', false) ?? ($year['end_date'] ?? date_offset(365));
if ($to < $from) {
    $v->addError('to', 'Must not be before "from"');
}
if ((strtotime($to) - strtotime($from)) > 800 * 86400) {
    $v->addError('to', 'Range too long (max ~2 years)');
}
$v->check();

$events = db_all(
    "SELECT ce.id, ce.type, ce.title, ce.description, ce.start_date, ce.end_date, ce.classes_held, ce.department_id, d.name AS grade_name
     FROM calendar_events ce LEFT JOIN departments d ON d.id = ce.department_id
     WHERE ce.institution_id = ? AND ce.start_date <= ? AND ce.end_date >= ? ORDER BY ce.start_date, ce.title",
    [$inst, $to, $from]
);
$events = array_map(static fn ($r) => cast_bools($r, ['classes_held']), $events);

// School-wide off days
$settings = calendar_settings($inst);
$yearStart = $year['start_date'] ?? null;
$off = [];
for ($t = strtotime($from), $end = strtotime($to); $t <= $end; $t += 86400) {
    $d = date('Y-m-d', $t);
    $dayEvents = array_values(array_filter($events, static fn ($e) => $e['department_id'] === null && $e['start_date'] <= $d && $e['end_date'] >= $d));
    $info = classify_day($d, $dayEvents, $settings, $yearStart);
    if (!$info['working']) {
        $off[] = ['date' => $d, 'reason' => $info['reason'], 'kind' => $info['kind']];
    }
}

// Exams visible to the caller
$scope = ''; $p = [$inst, $from, $to];
if ($role === 'FACULTY') {
    $scope = " AND cs.faculty_id = (SELECT id FROM faculty_profiles WHERE user_id = ?)"; $p[] = $ctx['id'];
} elseif ($role === 'STUDENT') {
    $scope = " AND cs.id IN (SELECT e.class_id FROM enrollments e JOIN student_profiles sp ON sp.id = e.student_id WHERE sp.user_id = ?)"; $p[] = $ctx['id'];
} elseif ($role === 'PARENT') {
    $scope = " AND cs.id IN (SELECT e.class_id FROM enrollments e JOIN student_profiles sp ON sp.id = e.student_id JOIN parent_profiles pp ON pp.id = sp.parent_id WHERE pp.user_id = ?)"; $p[] = $ctx['id'];
} elseif (!in_array($role, ['ADMIN', 'GLOBAL_ADMIN'], true)) {
    $scope = ' AND 1 = 0';   // library / accounts / transport / hostel staff: no exam detail
}
$exams = [];
foreach (db_all(
    "SELECT ex.exam_date, ex.name, s.name AS subject_name, d.name AS grade_name
     FROM exams ex JOIN class_sections cs ON cs.id = ex.class_id JOIN subjects s ON s.id = cs.subject_id JOIN departments d ON d.id = cs.department_id
     WHERE cs.institution_id = ? AND ex.exam_date >= ? AND ex.exam_date <= ?{$scope} ORDER BY ex.exam_date, ex.name, s.name",
    $p
) as $r) {
    $k = $r['exam_date'] . '|' . $r['name'];
    $exams[$k] ??= ['date' => $r['exam_date'], 'name' => $r['name'], 'subjects' => [], 'grades' => []];
    $exams[$k]['subjects'][$r['subject_name']] = true;
    $exams[$k]['grades'][$r['grade_name']] = true;
}
$exams = array_values(array_map(static fn ($e) => ['date' => $e['date'], 'name' => $e['name'], 'subjects' => array_keys($e['subjects']), 'grades' => array_keys($e['grades'])], $exams));

// Birthdays: map each date_of_birth onto the year(s) inside the range.
$people = db_all(
    "SELECT u.name, sp.date_of_birth AS dob, 'STUDENT' AS role,
            (SELECT d.name FROM enrollments e JOIN class_sections cs ON cs.id = e.class_id JOIN departments d ON d.id = cs.department_id WHERE e.student_id = sp.id LIMIT 1) AS grade_name
     FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.institution_id = ? AND sp.date_of_birth IS NOT NULL
     UNION ALL
     SELECT u.name, fp.date_of_birth, 'FACULTY', NULL FROM faculty_profiles fp JOIN users u ON u.id = fp.user_id WHERE u.institution_id = ? AND fp.date_of_birth IS NOT NULL",
    [$inst, $inst]
);
$birthdays = [];
$y0 = (int) substr($from, 0, 4); $y1 = (int) substr($to, 0, 4);
foreach ($people as $pr) {
    $md = substr((string) $pr['dob'], 5, 5);
    for ($y = $y0; $y <= $y1; $y++) {
        $d = "$y-$md";
        if ($md === '02-29' && !checkdate(2, 29, $y)) {
            $d = "$y-02-28";
        }
        if ($d >= $from && $d <= $to) {
            $birthdays[] = ['date' => $d, 'name' => $pr['name'], 'role' => $pr['role'], 'grade_name' => $pr['grade_name']];
        }
    }
}
usort($birthdays, static fn ($a, $b) => [$a['date'], $a['name']] <=> [$b['date'], $b['name']]);

if (query_param('format') === 'ics') {
    $esc = static fn (string $t) => str_replace(["\\", ';', ',', "\n"], ["\\\\", '\\;', '\\,', '\\n'], $t);
    $lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Edu-Grid//Academic Calendar//EN', 'CALSCALE:GREGORIAN'];
    $stamp = gmdate('Ymd\THis\Z');
    $add = static function (string $uid, string $title, string $start, string $end, string $desc = '') use (&$lines, $stamp, $esc) {
        array_push($lines, 'BEGIN:VEVENT', "UID:{$uid}@edugrid", "DTSTAMP:{$stamp}",
            'DTSTART;VALUE=DATE:' . str_replace('-', '', $start),
            'DTEND;VALUE=DATE:' . date('Ymd', strtotime("{$end} +1 day")),
            'SUMMARY:' . $esc($title));
        if ($desc !== '') {
            $lines[] = 'DESCRIPTION:' . $esc($desc);
        }
        $lines[] = 'END:VEVENT';
    };
    foreach ($events as $e) {
        $add($e['id'], $e['title'] . ($e['grade_name'] ? " ({$e['grade_name']})" : ''), $e['start_date'], $e['end_date'], (string) ($e['description'] ?? ''));
    }
    foreach ($exams as $i => $x) {
        $add('exam-' . md5($x['date'] . $x['name']), $x['name'], $x['date'], $x['date'], implode(', ', $x['subjects']));
    }
    $lines[] = 'END:VCALENDAR';
    header('Content-Type: text/calendar; charset=utf-8');
    header('Content-Disposition: attachment; filename="academic-calendar.ics"');
    echo implode("\r\n", $lines) . "\r\n";
    exit;
}

json_success([
    'from' => $from, 'to' => $to,
    'academic_year' => $year ? ['id' => $year['id'], 'name' => $year['name'], 'start_date' => $year['start_date'], 'end_date' => $year['end_date']] : null,
    'settings' => ['saturday_rule' => $settings['saturday_rule']],
    'events' => $events, 'off_days' => $off, 'exams' => $exams, 'birthdays' => $birthdays,
]);
