<?php
/**
 * /api/admin/academic-years.php — ADMIN. Academic years & Year Rollover (LLD §6.2).
 *
 *   GET                         list years (+ class counts)
 *   POST  { name, start_date, end_date, activate?=true }
 *         Creates the year; when activate=true it becomes the ONLY active year (transaction).
 *   PATCH { id, action: "activate" }
 *   PATCH { id, action: "clone_classes", source_year_id?, include_timetable? }
 *         copy sections (class teacher, home room, stream) + class_sections (no attendance/marks);
 *         include_timetable=true also copies each class's timetable slots
 *   PATCH { action: "promote", from_class_id, to_class_id, student_ids?[] }  bulk-promote (enroll) students
 *   PATCH { id, action: "update", name?, start_date?, end_date? }
 *
 * copy_calendar (PATCH action) copies the calendar into another year shifted by whole years.
 * Clone & promote are part of the Rollover Wizard (Growth plan and above).
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

$method = allow_methods(['GET', 'POST', 'PATCH']);
require_role('ADMIN');
$inst = institution_id();

function find_year(string $id, string $inst): array
{
    $row = db_one("SELECT * FROM academic_years WHERE id = ? AND institution_id = ?", [$id, $inst]);
    if (!$row) {
        json_not_found('Academic year not found');
    }
    return cast_bools($row, ['is_active']);
}

function activate_year(string $id, string $inst): void
{
    with_transaction(function () use ($id, $inst) {
        db_exec("UPDATE academic_years SET is_active = 0 WHERE institution_id = ?", [$inst]);
        db_exec("UPDATE academic_years SET is_active = 1 WHERE id = ? AND institution_id = ?", [$id, $inst]);
    });
}

function list_years(string $inst): array
{
    $rows = db_all(
        "SELECT ay.id, ay.name, ay.start_date, ay.end_date, ay.is_active, ay.created_at,
                (SELECT COUNT(*) FROM class_sections cs WHERE cs.academic_year_id = ay.id) AS class_count
         FROM academic_years ay WHERE ay.institution_id = ? ORDER BY ay.start_date DESC",
        [$inst]
    );
    return array_map(static fn ($r) => cast_ints(cast_bools($r, ['is_active']), ['class_count']), $rows);
}

if ($method === 'GET') {
    json_success(['items' => list_years($inst)]);
}

if ($method === 'POST') {
    $v = validator();
    $name = $v->string('name', true, 50);
    $start = $v->date('start_date');
    $end = $v->date('end_date');
    $activate = $v->bool('activate', true);
    if ($start && $end && $end <= $start) {
        $v->addError('end_date', 'End date must be after start date');
    }
    $v->check();

    if (db_val("SELECT 1 FROM academic_years WHERE institution_id = ? AND name = ?", [$inst, $name])) {
        json_error('CONFLICT', 'An academic year with this name already exists', 409, ['name' => 'Already exists']);
    }

    $id = uuid_v4();
    with_transaction(function () use ($id, $inst, $name, $start, $end, $activate) {
        if ($activate) {
            db_exec("UPDATE academic_years SET is_active = 0 WHERE institution_id = ?", [$inst]);
        }
        db_exec(
            "INSERT INTO academic_years (id, institution_id, name, start_date, end_date, is_active) VALUES (?, ?, ?, ?, ?, ?)",
            [$id, $inst, $name, $start, $end, $activate ? 1 : 0]
        );
    });

    json_success(['year' => find_year($id, $inst), 'items' => list_years($inst)], 'Academic year created', 201);
}

// PATCH
$in = input();
$action = strtolower((string) ($in['action'] ?? 'update'));

switch ($action) {
    case 'activate':
        $year = find_year((string) ($in['id'] ?? ''), $inst);
        activate_year($year['id'], $inst);
        json_success(['items' => list_years($inst)], "Academic year {$year['name']} is now active");

    case 'clone_classes':
        require_tier('GROWTH', 'The Academic Year Rollover Wizard');
        $target = find_year((string) ($in['id'] ?? ''), $inst);
        $sourceId = (string) ($in['source_year_id'] ?? '');
        if ($sourceId === '') {
            $sourceId = (string) db_val(
                "SELECT id FROM academic_years WHERE institution_id = ? AND id <> ? AND start_date < ?
                 ORDER BY start_date DESC LIMIT 1",
                [$inst, $target['id'], $target['start_date']]
            );
        }
        if ($sourceId === '' || $sourceId === $target['id']) {
            json_validation_error(['source_year_id' => 'Choose a different source academic year']);
        }
        $source = find_year($sourceId, $inst);

        $withSlots = to_bool($in['include_timetable'] ?? false);
        $sectionsCloned = 0;
        $created = with_transaction(function () use ($source, $target, $inst, $withSlots, &$sectionsCloned) {
            // Sections first (same grade + name), so cloned classes keep their section.
            $secMap = [];
            foreach (db_all("SELECT * FROM sections WHERE institution_id = ? AND academic_year_id = ?", [$inst, $source['id']]) as $sec) {
                $existing = db_val(
                    "SELECT id FROM sections WHERE academic_year_id = ? AND department_id = ? AND name = ?",
                    [$target['id'], $sec['department_id'], $sec['name']]
                );
                if (!$existing) {
                    $existing = uuid_v4();
                    db_exec(
                        "INSERT INTO sections (id, institution_id, academic_year_id, department_id, name, stream_id, class_teacher_id, home_room, capacity)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        [$existing, $inst, $target['id'], $sec['department_id'], $sec['name'], $sec['stream_id'], $sec['class_teacher_id'], $sec['home_room'], $sec['capacity']]
                    );
                    $sectionsCloned++;
                }
                $secMap[$sec['id']] = $existing;
            }
            $classes = db_all(
                "SELECT id, department_id, subject_id, faculty_id, name, section_id FROM class_sections
                 WHERE institution_id = ? AND academic_year_id = ?",
                [$inst, $source['id']]
            );
            $map = [];
            foreach ($classes as $c) {
                // Idempotent: skip classes already cloned (same name + subject in target year).
                $existing = db_val(
                    "SELECT id FROM class_sections WHERE institution_id = ? AND academic_year_id = ? AND name = ? AND subject_id = ?",
                    [$inst, $target['id'], $c['name'], $c['subject_id']]
                );
                if ($existing) {
                    $map[$c['id']] = $existing;
                    continue;
                }
                $newId = uuid_v4();
                db_exec(
                    "INSERT INTO class_sections (id, institution_id, academic_year_id, department_id, subject_id, faculty_id, name, section_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    [$newId, $inst, $target['id'], $c['department_id'], $c['subject_id'], $c['faculty_id'], $c['name'], $c['section_id'] ? ($secMap[$c['section_id']] ?? null) : null]
                );
                $map[$c['id']] = $newId;
                if ($withSlots) {
                    foreach (db_all("SELECT day_of_week, start_time, end_time, room FROM schedules WHERE class_id = ?", [$c['id']]) as $sl) {
                        db_exec("INSERT INTO schedules (id, class_id, day_of_week, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?)",
                            [uuid_v4(), $newId, $sl['day_of_week'], $sl['start_time'], $sl['end_time'], $sl['room']]);
                    }
                }
            }
            return $map;
        });

        json_success([
            'source_year_id' => $source['id'],
            'target_year_id' => $target['id'],
            'class_map'      => $created,
            'cloned'         => count($created),
            'sections_cloned' => $sectionsCloned,
        ], count($created) . " class section(s) cloned from {$source['name']} to {$target['name']}");

    case 'copy_calendar':
        require_tier('GROWTH', 'The Academic Year Rollover Wizard');
        $target = find_year((string) ($in['id'] ?? ''), $inst);
        $source = find_year((string) ($in['source_year_id'] ?? ''), $inst);
        if ($source['id'] === $target['id']) {
            json_validation_error(['source_year_id' => 'Choose a different source academic year']);
        }
        // Shift every event by the whole-year difference between the two years' start dates.
        $shift = (int) substr($target['start_date'], 0, 4) - (int) substr($source['start_date'], 0, 4);
        $copied = with_transaction(function () use ($source, $target, $inst, $shift) {
            $n = 0;
            foreach (db_all("SELECT * FROM calendar_events WHERE institution_id = ? AND academic_year_id = ?", [$inst, $source['id']]) as $e) {
                $s = date('Y-m-d', strtotime("{$e['start_date']} {$shift} year"));
                $en = date('Y-m-d', strtotime("{$e['end_date']} {$shift} year"));
                if ($s < $target['start_date'] || $en > $target['end_date']) {
                    continue;
                }
                if (db_val("SELECT id FROM calendar_events WHERE institution_id = ? AND academic_year_id = ? AND type = ? AND title = ? AND start_date = ? AND COALESCE(department_id,'') = ?", [$inst, $target['id'], $e['type'], $e['title'], $s, $e['department_id'] ?? ''])) {
                    continue;
                }
                db_exec("INSERT INTO calendar_events (id, institution_id, academic_year_id, department_id, type, title, description, start_date, end_date, classes_held) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    [uuid_v4(), $inst, $target['id'], $e['department_id'], $e['type'], $e['title'], $e['description'], $s, $en, $e['classes_held']]);
                $n++;
            }
            return $n;
        });
        json_success(['copied' => $copied], "{$copied} calendar event(s) copied to {$target['name']} — review the dates, moving holidays need adjusting");

    case 'promote':
        require_tier('GROWTH', 'The Academic Year Rollover Wizard');
        $v = validator();
        $fromId = $v->string('from_class_id', true, 36);
        $toId = $v->string('to_class_id', true, 36);
        $studentIds = $v->idList('student_ids', false);
        $v->check();
        $from = find_class($fromId, $inst);
        $to = find_class($toId, $inst);
        if (!$from || !$to) {
            json_not_found('Class not found');
        }
        if ($fromId === $toId) {
            json_validation_error(['to_class_id' => 'Target class must differ from the source class']);
        }
        if (!$to['year_is_active']) {
            json_validation_error(['to_class_id' => 'Students can only be promoted into a class of the active academic year']);
        }
        $enrolled = array_column(db_all("SELECT student_id FROM enrollments WHERE class_id = ?", [$fromId]), 'student_id');
        if (!$studentIds) {
            $studentIds = $enrolled;
        }
        $notEnrolled = array_diff($studentIds, $enrolled);
        if ($notEnrolled) {
            json_validation_error(['student_ids' => count($notEnrolled) . ' selected student(s) are not enrolled in the source class']);
        }
        $count = with_transaction(function () use ($studentIds, $toId) {
            $n = 0;
            foreach ($studentIds as $sid) {
                if (!db_val("SELECT 1 FROM enrollments WHERE student_id = ? AND class_id = ?", [$sid, $toId])) {
                    db_exec("INSERT INTO enrollments (id, student_id, class_id) VALUES (?, ?, ?)", [uuid_v4(), $sid, $toId]);
                    $n++;
                }
            }
            return $n;
        });
        json_success(['promoted' => $count, 'to_class_id' => $toId], "{$count} student(s) promoted");

    case 'update':
        $year = find_year((string) ($in['id'] ?? ''), $inst);
        $v = validator();
        $name = $v->string('name', false, 50) ?? $year['name'];
        $start = $v->date('start_date', false) ?? $year['start_date'];
        $end = $v->date('end_date', false) ?? $year['end_date'];
        if ($end <= $start) {
            $v->addError('end_date', 'End date must be after start date');
        }
        $v->check();
        db_exec(
            "UPDATE academic_years SET name = ?, start_date = ?, end_date = ? WHERE id = ? AND institution_id = ?",
            [$name, $start, $end, $year['id'], $inst]
        );
        json_success(['year' => find_year($year['id'], $inst)], 'Academic year updated');

    default:
        json_validation_error(['action' => 'Unknown action']);
}
