<?php
/**
 * POST /api/admin/import-csv.php — ADMIN, Growth plan and above (LLD §6.3).
 *
 * multipart/form-data: type=students|timetable, file=<csv>   (or JSON { type, csv_text })
 *
 * students  — header: student_name,email,enrollment_number,parent_email,parent_name,phone
 *             optional columns: department_code, date_of_birth, gender, batch
 *             optional params:  department_id (default dept), class_id (enroll everyone into this class)
 *             Creates users + parent_profiles + student_profiles (linked), must_change_password = TRUE,
 *             all inside ONE transaction — any invalid row aborts the whole import (400 + row errors).
 * timetable — header: class_id,day_of_week,start_time,end_time,room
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
if (!in_array($type, ['students', 'timetable', 'calendar'], true)) {
    json_validation_error(['type' => 'Must be one of: students, timetable, calendar']);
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

/* ─────────────────────────── Timetable ─────────────────────────── */
if ($type === 'timetable') {
    require_headers($headers, ['class_id', 'day_of_week', 'start_time', 'end_time']);
    $errors = [];
    $valid = [];
    $classCache = [];
    foreach ($rows as $r) {
        $line = $r['_line'];
        $classId = $r['class_id'];
        $classCache[$classId] ??= (bool) find_class($classId, $inst);
        $day = strtoupper($r['day_of_week']);
        if (!$classCache[$classId]) {
            $errors["row_{$line}"] = 'Unknown class_id';
        } elseif (!in_array($day, DAYS_OF_WEEK, true)) {
            $errors["row_{$line}"] = 'Invalid day_of_week';
        } elseif (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $r['start_time']) || !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $r['end_time'])) {
            $errors["row_{$line}"] = 'Times must be HH:MM (24h)';
        } elseif ($r['end_time'] <= $r['start_time']) {
            $errors["row_{$line}"] = 'end_time must be after start_time';
        } else {
            $valid[] = [$classId, $day, $r['start_time'], $r['end_time'], ($r['room'] ?? '') ?: null];
        }
    }
    if ($errors) {
        json_validation_error($errors, 'Import aborted: ' . count($errors) . ' invalid row(s). No data was saved.');
    }
    with_transaction(function () use ($valid) {
        foreach ($valid as [$classId, $day, $start, $end, $room]) {
            db_exec(
                "INSERT INTO schedules (id, class_id, day_of_week, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?)",
                [uuid_v4(), $classId, $day, $start, $end, $room]
            );
        }
    });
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
