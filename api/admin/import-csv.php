<?php
/**
 * POST /api/admin/import-csv.php — ADMIN, Growth plan and above (LLD §6.3).
 *
 * multipart/form-data: type=students|timetable|calendar|sections, file=<csv>   (or JSON { type, csv_text })
 *
 * students  — header: student_name,email,enrollment_number,parent_email,parent_name,phone
 *             optional columns: department_code, date_of_birth, gender, batch
 *             optional params:  department_id (default dept), class_id (enroll everyone into this class)
 *             Creates users + parent_profiles + student_profiles (linked), must_change_password = TRUE,
 *             all inside ONE transaction — any invalid row aborts the whole import (400 + row errors).
 * timetable — header: class_id,day_of_week,start_time,end_time,room
 *             or by name: grade_code,section,subject_code,day_of_week,period  (+ optional room; period = bell
 *             period number of the grade's stage). Every row is clash-checked (teacher / room / section).
 * sections  — header: grade_code,section,class_teacher_email,home_room  optional: stream_code, capacity
 *             (+ param apply_template, default true: each new section gets its grade's template subjects).
 *             Existing sections (same grade + name) are skipped, so a re-import is harmless.
 * calendar  — header: title,type,start_date,end_date  optional: department_code,description,classes_held
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

allow_methods(['POST']);
require_role('ADMIN');
$inst = institution_id();
require_tier('GROWTH', 'Bulk CSV import');

$in = input();
$type = strtolower((string) ($in['type'] ?? ''));
if (!in_array($type, ['students', 'timetable', 'calendar', 'sections'], true)) {
    json_validation_error(['type' => 'Must be one of: students, timetable, calendar, sections']);
}

// ── Read CSV text from upload or body ──
$csv = null;
if (!empty($_FILES['file']) && ($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
    if ((int) $_FILES['file']['size'] > (int) app_config('CSV_MAX_BYTES')) {
        json_validation_error(['file' => 'CSV file is too large']);
    }
    $csv = file_get_contents($_FILES['file']['tmp_name']);
} elseif (isset($in['csv_text']) && is_string($in['csv_text'])) {
    $csv = $in['csv_text'];
}
if ($csv === null || trim($csv) === '') {
    json_validation_error(['file' => 'Please upload a CSV file']);
}
if (strlen($csv) > (int) app_config('CSV_MAX_BYTES')) {
    json_validation_error(['file' => 'CSV file is too large']);
}

/** Parse CSV into [headers, rows(assoc)]; strips BOM; normalises header names. */
function parse_csv(string $csv): array
{
    $csv = preg_replace('/^\xEF\xBB\xBF/', '', $csv);
    $fh = fopen('php://temp', 'r+');
    fwrite($fh, $csv);
    rewind($fh);
    $headers = null;
    $rows = [];
    $line = 0;
    while (($cols = fgetcsv($fh, 0, ',', '"', '')) !== false) {
        $line++;
        if ($cols === [null] || (count($cols) === 1 && trim((string) $cols[0]) === '')) {
            continue;
        }
        if ($headers === null) {
            $headers = array_map(static fn ($h) => strtolower(trim((string) $h)), $cols);
            continue;
        }
        $row = ['_line' => $line];
        foreach ($headers as $i => $h) {
            $row[$h] = isset($cols[$i]) ? trim((string) $cols[$i]) : '';
        }
        $rows[] = $row;
    }
    fclose($fh);
    return [$headers ?? [], $rows];
}

[$headers, $rows] = parse_csv($csv);
if (!$rows) {
    json_validation_error(['file' => 'The CSV has no data rows']);
}
if (count($rows) > (int) app_config('CSV_MAX_ROWS')) {
    json_validation_error(['file' => 'Too many rows (max ' . app_config('CSV_MAX_ROWS') . ')']);
}

function require_headers(array $headers, array $required): void
{
    $missing = array_diff($required, $headers);
    if ($missing) {
        json_validation_error(['file' => 'Missing required column(s): ' . implode(', ', $missing)]);
    }
}

/* ─────────────────────────── Calendar ─────────────────────────── */
if ($type === 'calendar') {
    require_headers($headers, ['title', 'type', 'start_date', 'end_date']);
    $deptByCode = [];
    foreach (db_all("SELECT id, code FROM departments WHERE institution_id = ?", [$inst]) as $d) {
        $deptByCode[strtoupper($d['code'])] = $d['id'];
    }
    $years = db_all("SELECT id, start_date, end_date FROM academic_years WHERE institution_id = ?", [$inst]);
    $okDate = static fn ($s) => ($d = DateTime::createFromFormat('!Y-m-d', $s)) && $d->format('Y-m-d') === $s;
    $errors = [];
    $valid = [];
    foreach ($rows as $r) {
        $line = $r['_line'];
        $type2 = strtoupper($r['type']);
        $dept = null;
        $yearId = null;
        foreach ($years as $y) {
            if ($okDate($r['start_date']) && $r['start_date'] >= $y['start_date'] && $r['start_date'] <= $y['end_date'] && $r['end_date'] <= $y['end_date']) {
                $yearId = $y['id'];
            }
        }
        if ($r['title'] === '') {
            $errors["row_{$line}"] = 'title is required';
        } elseif (!in_array($type2, CALENDAR_TYPES, true)) {
            $errors["row_{$line}"] = 'type must be one of: ' . implode(', ', CALENDAR_TYPES);
        } elseif (!$okDate($r['start_date']) || !$okDate($r['end_date']) || $r['end_date'] < $r['start_date']) {
            $errors["row_{$line}"] = 'start_date/end_date must be YYYY-MM-DD with end on or after start';
        } elseif (!$yearId) {
            $errors["row_{$line}"] = 'dates must fall inside one academic year';
        } elseif (($r['department_code'] ?? '') !== '' && !($dept = $deptByCode[strtoupper($r['department_code'])] ?? null)) {
            $errors["row_{$line}"] = 'unknown department_code';
        } else {
            $valid[] = [$yearId, $dept, $type2, $r['title'], ($r['description'] ?? '') ?: null, $r['start_date'], $r['end_date'], in_array(strtolower($r['classes_held'] ?? ''), ['1', 'true', 'yes'], true) && in_array($type2, ['HOLIDAY', 'VACATION'], true) ? 1 : 0];
        }
    }
    if ($errors) {
        json_validation_error($errors, 'Import aborted: ' . count($errors) . ' invalid row(s). No data was saved.');
    }
    $created = with_transaction(function () use ($valid, $inst) {
        $n = 0;
        foreach ($valid as [$yearId, $dept, $t, $title, $desc, $s, $e, $held]) {
            if (db_val("SELECT id FROM calendar_events WHERE institution_id = ? AND type = ? AND title = ? AND start_date = ? AND end_date = ? AND COALESCE(department_id,'') = ?", [$inst, $t, $title, $s, $e, $dept ?? ''])) {
                continue;   // idempotent re-import
            }
            db_exec("INSERT INTO calendar_events (id, institution_id, academic_year_id, department_id, type, title, description, start_date, end_date, classes_held) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [uuid_v4(), $inst, $yearId, $dept, $t, $title, $desc, $s, $e, $held]);
            $n++;
        }
        return $n;
    });
    json_success(['type' => 'calendar', 'created' => $created, 'skipped' => count($valid) - $created], "{$created} calendar event(s) imported", 201);
}

/** Active-year sections keyed "GRADECODE|NAME" (for the by-name formats). */
function sections_by_code(string $inst, string $yearId): array
{
    $map = [];
    foreach (db_all(
        "SELECT sec.id, sec.name, d.code, d.stage, d.sort_order FROM sections sec JOIN departments d ON d.id = sec.department_id
         WHERE sec.institution_id = ? AND sec.academic_year_id = ?",
        [$inst, $yearId]
    ) as $r) {
        $map[strtoupper($r['code']) . '|' . strtoupper($r['name'])] = $r;
    }
    return $map;
}

/* ─────────────────────────── Sections ─────────────────────────── */
if ($type === 'sections') {
    require_headers($headers, ['grade_code', 'section', 'class_teacher_email', 'home_room']);
    $yearId = active_academic_year($inst)['id'] ?? null;
    if (!$yearId) {
        json_validation_error(['file' => 'Create and activate an academic year first']);
    }
    $grades = [];
    foreach (db_all("SELECT id, name, code, kind, stage, sort_order FROM departments WHERE institution_id = ? AND kind = 'GRADE'", [$inst]) as $g) {
        $grades[strtoupper($g['code'])] = cast_ints($g, ['sort_order']);
    }
    $streams = array_column(db_all("SELECT id, UPPER(code) AS code FROM streams WHERE institution_id = ?", [$inst]), 'id', 'code');
    $teachers = array_column(db_all(
        "SELECT fp.id, LOWER(u.email) AS email FROM faculty_profiles fp JOIN users u ON u.id = fp.user_id WHERE u.institution_id = ?",
        [$inst]
    ), 'id', 'email');
    $existing = sections_by_code($inst, $yearId);
    $usedRooms = array_flip(array_map('mb_strtolower', array_column(db_all(
        "SELECT home_room FROM sections WHERE institution_id = ? AND academic_year_id = ? AND home_room IS NOT NULL", [$inst, $yearId]
    ), 'home_room')));
    $errors = [];
    $valid = [];
    $skipped = 0;
    $seen = [];
    foreach ($rows as $r) {
        $line = $r['_line'];
        $g = $grades[strtoupper($r['grade_code'])] ?? null;
        $name = strtoupper($r['section']);
        $key = strtoupper($r['grade_code']) . '|' . $name;
        $room = trim($r['home_room']);
        $senior = $g && ($g['stage'] ?: stage_for_rank($g['sort_order'] ?: 14)) === 'SENIOR_SECONDARY';
        $stream = ($r['stream_code'] ?? '') !== '' ? ($streams[strtoupper($r['stream_code'])] ?? false) : null;
        $cap = ($r['capacity'] ?? '') === '' ? null : filter_var($r['capacity'], FILTER_VALIDATE_INT);
        if (!$g) {
            $errors["row_{$line}"] = 'unknown grade_code (create the grade first)';
        } elseif (!preg_match('/^[A-Z0-9][A-Z0-9 ._-]{0,19}$/', $name)) {
            $errors["row_{$line}"] = 'section must be a short name such as A';
        } elseif (isset($existing[$key])) {
            $skipped++;
        } elseif (isset($seen[$key])) {
            $errors["row_{$line}"] = 'this section appears twice in the file';
        } elseif (!($teacher = $teachers[strtolower($r['class_teacher_email'])] ?? null)) {
            $errors["row_{$line}"] = 'class_teacher_email is not a teacher of this school';
        } elseif ($room === '' || isset($usedRooms[mb_strtolower($room)])) {
            $errors["row_{$line}"] = $room === '' ? 'home_room is required' : "home room {$room} is already taken";
        } elseif ($stream === false) {
            $errors["row_{$line}"] = 'unknown stream_code';
        } elseif ($senior && !$stream) {
            $errors["row_{$line}"] = 'stream_code is required for Grade 11–12 sections';
        } elseif (!$senior && $stream) {
            $errors["row_{$line}"] = 'streams apply to Grade 11–12 sections only';
        } elseif ($cap === false || ($cap !== null && ($cap < 1 || $cap > 200))) {
            $errors["row_{$line}"] = 'capacity must be a whole number 1–200';
        } else {
            $seen[$key] = true;
            $usedRooms[mb_strtolower($room)] = true;
            $valid[] = [$g, $name, $stream, $teacher, $room, $cap];
        }
    }
    if ($errors) {
        json_validation_error($errors, 'Import aborted: ' . count($errors) . ' invalid row(s). No data was saved.');
    }
    $applyTemplate = to_bool($in['apply_template'] ?? true);
    $classes = with_transaction(function () use ($valid, $inst, $yearId, $applyTemplate) {
        $n = 0;
        foreach ($valid as [$g, $name, $stream, $teacher, $room, $cap]) {
            $id = uuid_v4();
            db_exec(
                "INSERT INTO sections (id, institution_id, academic_year_id, department_id, name, stream_id, class_teacher_id, home_room, capacity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [$id, $inst, $yearId, $g['id'], $name, $stream, $teacher, $room, $cap]
            );
            if ($applyTemplate) {
                $label = section_label($g['sort_order'], $g['code'], $name);
                foreach (grade_template($inst, $g['id'], $stream) as $t) {
                    db_exec(
                        "INSERT INTO class_sections (id, institution_id, academic_year_id, department_id, subject_id, faculty_id, name, section_id) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)",
                        [uuid_v4(), $inst, $yearId, $g['id'], $t['subject_id'], $label, $id]
                    );
                    $n++;
                }
            }
        }
        return $n;
    });
    json_success(['type' => 'sections', 'created' => count($valid), 'skipped' => $skipped, 'classes_created' => $classes],
        count($valid) . " section(s) imported with {$classes} subject class(es)", 201);
}

/* ─────────────────────────── Timetable ─────────────────────────── */
if ($type === 'timetable') {
    $byName = in_array('grade_code', $headers, true);
    require_headers($headers, $byName
        ? ['grade_code', 'section', 'subject_code', 'day_of_week', 'period']
        : ['class_id', 'day_of_week', 'start_time', 'end_time']);
    $errors = [];
    $valid = [];
    $classCache = [];
    if ($byName) {
        $yearId = active_academic_year($inst)['id'] ?? '';
        $secs = sections_by_code($inst, $yearId);
        $bells = [];
        $subjectClass = [];
        foreach (db_all("SELECT cs.id, cs.section_id, UPPER(s.code) AS code FROM class_sections cs JOIN subjects s ON s.id = cs.subject_id WHERE cs.institution_id = ? AND cs.academic_year_id = ? AND cs.section_id IS NOT NULL", [$inst, $yearId]) as $c) {
            $subjectClass[$c['section_id'] . '|' . $c['code']] = $c['id'];
        }
    }
    foreach ($rows as $r) {
        $line = $r['_line'];
        $day = strtoupper($r['day_of_week']);
        if ($byName) {
            $sec = $secs[strtoupper($r['grade_code']) . '|' . strtoupper($r['section'])] ?? null;
            $classId = $sec ? ($subjectClass[$sec['id'] . '|' . strtoupper($r['subject_code'])] ?? null) : null;
            $stage = $sec ? ($sec['stage'] ?: stage_for_rank((int) $sec['sort_order'] ?: 14)) : null;
            if ($stage) {
                $bells[$stage] ??= bell_for_stage($inst, $stage, $yearId)['periods'];
            }
            $p = $stage ? ($bells[$stage][(int) $r['period'] - 1] ?? null) : null;
            if (!$sec) {
                $errors["row_{$line}"] = 'unknown grade_code + section';
                continue;
            }
            if (!$classId) {
                $errors["row_{$line}"] = 'that section has no class for subject_code ' . $r['subject_code'];
                continue;
            }
            if (!$p) {
                $errors["row_{$line}"] = 'period must be a bell period number of this grade';
                continue;
            }
            $r['class_id'] = $classId;
            $r['start_time'] = $p['start_time'];
            $r['end_time'] = $p['end_time'];
        }
        $classId = $r['class_id'];
        $classCache[$classId] ??= (bool) find_class($classId, $inst);
        if (!$classCache[$classId]) {
            $errors["row_{$line}"] = 'Unknown class_id';
        } elseif (!in_array($day, DAYS_OF_WEEK, true)) {
            $errors["row_{$line}"] = 'Invalid day_of_week';
        } elseif (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $r['start_time']) || !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $r['end_time'])) {
            $errors["row_{$line}"] = 'Times must be HH:MM (24h)';
        } elseif ($r['end_time'] <= $r['start_time']) {
            $errors["row_{$line}"] = 'end_time must be after start_time';
        } else {
            $valid[] = [$line, $classId, $day, $r['start_time'], $r['end_time'], ($r['room'] ?? '') ?: null];
        }
    }
    if ($errors) {
        json_validation_error($errors, 'Import aborted: ' . count($errors) . ' invalid row(s). No data was saved.');
    }
    // Insert one by one so later rows are checked against earlier ones; any clash rolls everything back.
    $pdo = db();
    $pdo->beginTransaction();
    foreach ($valid as [$line, $classId, $day, $start, $end, $room]) {
        if ($room === null && ($home = db_val("SELECT sec.home_room FROM class_sections cs JOIN sections sec ON sec.id = cs.section_id WHERE cs.id = ?", [$classId]))) {
            $room = $home;
        }
        if ($clash = timetable_clash($classId, $day, $start, $end, $room)) {
            $errors["row_{$line}"] = $clash;
            continue;
        }
        db_exec(
            "INSERT INTO schedules (id, class_id, day_of_week, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?)",
            [uuid_v4(), $classId, $day, $start, $end, $room]
        );
    }
    if ($errors) {
        $pdo->rollBack();
        json_validation_error($errors, 'Import aborted: ' . count($errors) . ' clashing row(s). No data was saved.');
    }
    $pdo->commit();
    json_success(['type' => 'timetable', 'created' => count($valid)], count($valid) . ' timetable slot(s) imported', 201);
}

/* ─────────────────────────── Students + Parents ─────────────────────────── */
require_headers($headers, ['student_name', 'email', 'enrollment_number', 'parent_email', 'parent_name', 'phone']);

$defaultDept = trim((string) ($in['department_id'] ?? ''));
if ($defaultDept !== '' && !db_val("SELECT 1 FROM departments WHERE id = ? AND institution_id = ?", [$defaultDept, $inst])) {
    json_validation_error(['department_id' => 'Department not found']);
}
$deptByCode = [];
foreach (db_all("SELECT id, code FROM departments WHERE institution_id = ?", [$inst]) as $d) {
    $deptByCode[strtoupper($d['code'])] = $d['id'];
}
$classId = trim((string) ($in['class_id'] ?? ''));
if ($classId !== '') {
    $class = find_class($classId, $inst);
    if (!$class) {
        json_validation_error(['class_id' => 'Class not found']);
    }
    if (!$class['year_is_active']) {
        json_validation_error(['class_id' => 'Students can only be enrolled into active academic year classes']);
    }
}

$errors = [];
$seenEmails = [];
$seenEnrollments = [];
$parents = []; // parent_email => [name, phone]
$students = [];

foreach ($rows as $r) {
    $line = $r['_line'];
    $email = strtolower($r['email']);
    $parentEmail = strtolower($r['parent_email']);
    $rowErr = [];
    if ($r['student_name'] === '') {
        $rowErr[] = 'student_name is required';
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $rowErr[] = 'invalid student email';
    }
    if ($r['enrollment_number'] === '') {
        $rowErr[] = 'enrollment_number is required';
    }
    if ($parentEmail !== '' && !filter_var($parentEmail, FILTER_VALIDATE_EMAIL)) {
        $rowErr[] = 'invalid parent_email';
    }
    if ($parentEmail !== '' && $r['parent_name'] === '') {
        $rowErr[] = 'parent_name is required when parent_email is given';
    }
    if ($parentEmail !== '' && $parentEmail === $email) {
        $rowErr[] = 'student and parent email must differ';
    }
    if (isset($seenEmails[$email])) {
        $rowErr[] = 'duplicate student email in file';
    }
    if (isset($seenEnrollments[$r['enrollment_number']])) {
        $rowErr[] = 'duplicate enrollment_number in file';
    }
    $deptId = $defaultDept;
    if (($r['department_code'] ?? '') !== '') {
        $deptId = $deptByCode[strtoupper($r['department_code'])] ?? '';
        if ($deptId === '') {
            $rowErr[] = 'unknown department_code';
        }
    }
    if ($deptId === '') {
        $rowErr[] = 'department is required (pass department_id or a department_code column)';
    }
    $dob = ($r['date_of_birth'] ?? '') ?: null;
    if ($dob !== null && !(($d = DateTime::createFromFormat('!Y-m-d', $dob)) && $d->format('Y-m-d') === $dob)) {
        $rowErr[] = 'date_of_birth must be YYYY-MM-DD';
    }
    $gender = strtoupper($r['gender'] ?? '') ?: null;
    if ($gender !== null && !in_array($gender, ['MALE', 'FEMALE', 'OTHER'], true)) {
        $rowErr[] = 'gender must be MALE, FEMALE or OTHER';
    }

    if ($rowErr) {
        $errors["row_{$line}"] = implode('; ', $rowErr);
        continue;
    }
    $seenEmails[$email] = true;
    $seenEnrollments[$r['enrollment_number']] = true;
    if ($parentEmail !== '') {
        $parents[$parentEmail] ??= ['name' => $r['parent_name'], 'phone' => $r['phone'] ?: null];
    }
    $students[] = [
        'line' => $line, 'name' => $r['student_name'], 'email' => $email, 'enrollment_number' => $r['enrollment_number'],
        'parent_email' => $parentEmail, 'department_id' => $deptId, 'date_of_birth' => $dob, 'gender' => $gender,
        'batch' => ($r['batch'] ?? '') ?: null,
    ];
}

// Conflicts with existing data
if ($students) {
    $emails = array_column($students, 'email');
    foreach (db_all("SELECT email FROM users WHERE email IN (" . placeholders($emails) . ")", $emails) as $row) {
        foreach ($students as $s) {
            if ($s['email'] === $row['email']) {
                $errors["row_{$s['line']}"] = 'email already exists';
            }
        }
    }
    $enrs = array_column($students, 'enrollment_number');
    foreach (db_all("SELECT enrollment_number FROM student_profiles WHERE enrollment_number IN (" . placeholders($enrs) . ")", $enrs) as $row) {
        foreach ($students as $s) {
            if ($s['enrollment_number'] === $row['enrollment_number']) {
                $errors["row_{$s['line']}"] = 'enrollment_number already exists';
            }
        }
    }
}
// Existing parent accounts: re-use when they are PARENTs of this school, otherwise reject.
$existingParents = [];
if ($parents) {
    $pEmails = array_keys($parents);
    foreach (db_all(
        "SELECT u.email, u.role, u.institution_id, pp.id AS parent_profile_id
         FROM users u LEFT JOIN parent_profiles pp ON pp.user_id = u.id WHERE u.email IN (" . placeholders($pEmails) . ")",
        $pEmails
    ) as $row) {
        if ($row['role'] === 'PARENT' && $row['institution_id'] === $inst && $row['parent_profile_id']) {
            $existingParents[$row['email']] = $row['parent_profile_id'];
        } else {
            foreach ($students as $s) {
                if ($s['parent_email'] === $row['email']) {
                    $errors["row_{$s['line']}"] = 'parent_email belongs to a non-parent account';
                }
            }
        }
    }
    foreach ($students as $s) {
        if (isset($seenEmails[$s['parent_email']])) {
            $errors["row_{$s['line']}"] = 'parent_email is also used as a student email';
        }
    }
}

if ($errors) {
    ksort($errors, SORT_NATURAL);
    json_validation_error($errors, 'Import aborted: ' . count($errors) . ' invalid row(s). No data was saved.');
}

// Hash the shared default password once (bcrypt per row is too slow for large files);
// every imported account is forced to set its own password on first login.
$defaultHash = password_hash((string) app_config('DEFAULT_IMPORT_PASSWORD'), PASSWORD_BCRYPT);

$result = with_transaction(function () use ($students, $parents, $existingParents, $inst, $defaultHash, $classId) {
    $parentIds = $existingParents;
    $createdParents = 0;
    foreach ($parents as $email => $p) {
        if (isset($parentIds[$email])) {
            continue;
        }
        $uid = uuid_v4();
        $ppid = uuid_v4();
        db_exec(
            "INSERT INTO users (id, institution_id, email, password_hash, name, role, must_change_password) VALUES (?, ?, ?, ?, ?, 'PARENT', 1)",
            [$uid, $inst, $email, $defaultHash, $p['name']]
        );
        db_exec("INSERT INTO parent_profiles (id, user_id, phone_number) VALUES (?, ?, ?)", [$ppid, $uid, $p['phone']]);
        $parentIds[$email] = $ppid;
        $createdParents++;
    }
    $created = [];
    foreach ($students as $s) {
        $uid = uuid_v4();
        $spid = uuid_v4();
        db_exec(
            "INSERT INTO users (id, institution_id, email, password_hash, name, role, must_change_password) VALUES (?, ?, ?, ?, ?, 'STUDENT', 1)",
            [$uid, $inst, $s['email'], $defaultHash, $s['name']]
        );
        db_exec(
            "INSERT INTO student_profiles (id, user_id, parent_id, department_id, enrollment_number, batch, date_of_birth, gender)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [$spid, $uid, $s['parent_email'] !== '' ? $parentIds[$s['parent_email']] : null, $s['department_id'],
             $s['enrollment_number'], $s['batch'], $s['date_of_birth'], $s['gender']]
        );
        if ($classId !== '') {
            db_exec("INSERT INTO enrollments (id, student_id, class_id) VALUES (?, ?, ?)", [uuid_v4(), $spid, $classId]);
        }
        $created[] = ['student_profile_id' => $spid, 'user_id' => $uid, 'email' => $s['email'], 'enrollment_number' => $s['enrollment_number']];
    }
    return ['students' => $created, 'parents_created' => $createdParents, 'parents_linked' => count($existingParents)];
});

json_success([
    'type'             => 'students',
    'students_created' => count($result['students']),
    'parents_created'  => $result['parents_created'],
    'parents_reused'   => $result['parents_linked'],
    'students'         => $result['students'],
], count($result['students']) . ' student(s) and ' . $result['parents_created'] . ' parent(s) imported', 201);
