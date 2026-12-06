<?php
/**
 * Organise existing subject classes into grades & sections (one-off, after migration 001_sections).
 *
 *   php database/tools/backfill-sections.php                 # DRY RUN — prints the plan, changes nothing
 *   php database/tools/backfill-sections.php --apply         # do it (one transaction)
 *   php database/tools/backfill-sections.php --institution=<id>
 *
 * 1. Departments whose name reads as a grade ("Grade 7", "UKG", "11th Standard") are marked GRADE
 *    with their stage and order.
 * 2. Every class without a section is matched by its name ("Grade 10 - A", "10A", "Class 5 - B",
 *    "LKG-B") to grade + section letter; the section is created if needed and the class attached.
 *    Classes that can't be matched, or whose section already has that subject, are listed and skipped.
 * New sections get no class teacher / home room — the Classes overview flags them for the admin.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Forbidden');
}
require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/helpers.php';
require_once __DIR__ . '/../../includes/sections.php';

$opts = getopt('', ['apply', 'institution::']);
$apply = isset($opts['apply']);
$pdo = db();

/** [grade rank, section letter] from a class name, or null. */
function parse_class_name(string $name): ?array
{
    if (!preg_match('/(LKG|UKG|\d{1,2})(?:st|nd|rd|th)?\s*(?:standard|std\.?)?\s*[-–·:\/\s]*\s*([A-Z])\s*$/i', trim($name), $m)) {
        return null;
    }
    $g = strtoupper($m[1]);
    $rank = $g === 'LKG' ? 1 : ($g === 'UKG' ? 2 : ((int) $g >= 1 && (int) $g <= 12 ? (int) $g + 2 : null));
    return $rank ? [$rank, strtoupper($m[2])] : null;
}

$insts = isset($opts['institution'])
    ? db_all("SELECT id, name FROM institutions WHERE id = ?", [$opts['institution']])
    : db_all("SELECT id, name FROM institutions ORDER BY name");

$ops = [];
foreach ($insts as $inst) {
    echo "\n== {$inst['name']} ({$inst['id']})\n";
    $grades = []; // rank → department id
    foreach (db_all("SELECT id, name, kind, sort_order FROM departments WHERE institution_id = ?", [$inst['id']]) as $d) {
        if ($d['kind'] === 'GRADE' && (int) $d['sort_order'] > 0) {
            $grades[(int) $d['sort_order']] ??= $d['id'];
        } elseif ($d['kind'] !== 'GRADE' && ($rank = grade_rank_from_name($d['name']))) {
            $stage = stage_for_rank($rank);
            echo "  mark grade    {$d['name']}  → order {$rank}, {$stage}\n";
            $ops[] = ["UPDATE departments SET kind = 'GRADE', sort_order = ?, stage = ? WHERE id = ?", [$rank, $stage, $d['id']]];
            $grades[$rank] ??= $d['id'];
        }
    }

    $existing = []; // "year|grade|letter" → section id
    foreach (db_all("SELECT id, academic_year_id, department_id, name FROM sections WHERE institution_id = ?", [$inst['id']]) as $s) {
        $existing["{$s['academic_year_id']}|{$s['department_id']}|{$s['name']}"] = $s['id'];
    }
    $subjects = []; // section id → [subject ids]
    foreach (db_all("SELECT section_id, subject_id FROM class_sections WHERE institution_id = ? AND section_id IS NOT NULL", [$inst['id']]) as $r) {
        $subjects[$r['section_id']][] = $r['subject_id'];
    }

    $classes = db_all(
        "SELECT cs.id, cs.name, cs.academic_year_id, cs.subject_id, s.name AS subject_name, d.kind, d.sort_order
         FROM class_sections cs JOIN subjects s ON s.id = cs.subject_id JOIN departments d ON d.id = cs.department_id
         WHERE cs.institution_id = ? AND cs.section_id IS NULL ORDER BY cs.name, s.name",
        [$inst['id']]
    );
    if (!$classes) {
        echo "  (every class is already in a section)\n";
    }
    foreach ($classes as $c) {
        $parsed = parse_class_name($c['name']);
        if (!$parsed) {
            echo "  SKIP          {$c['name']} · {$c['subject_name']}  — can't read grade + section from the name\n";
            continue;
        }
        [$rank, $letter] = $parsed;
        if ($c['kind'] === 'GRADE' && (int) $c['sort_order'] > 0) {
            $rank = (int) $c['sort_order'];
        }
        $gradeId = $grades[$rank] ?? null;
        if (!$gradeId) {
            echo "  SKIP          {$c['name']} · {$c['subject_name']}  — no grade '" . grade_short($rank) . "' exists yet (create it, then re-run)\n";
            continue;
        }
        $key = "{$c['academic_year_id']}|{$gradeId}|{$letter}";
        if (!isset($existing[$key])) {
            $existing[$key] = uuid_v4();
            echo "  new section   " . section_label($rank, '', $letter) . "\n";
            $ops[] = ["INSERT INTO sections (id, institution_id, academic_year_id, department_id, name) VALUES (?, ?, ?, ?, ?)",
                [$existing[$key], $inst['id'], $c['academic_year_id'], $gradeId, $letter]];
        }
        $sid = $existing[$key];
        if (in_array($c['subject_id'], $subjects[$sid] ?? [], true)) {
            echo "  SKIP          {$c['name']} · {$c['subject_name']}  — " . section_label($rank, '', $letter) . " already has {$c['subject_name']}\n";
            continue;
        }
        $subjects[$sid][] = $c['subject_id'];
        echo "  attach        {$c['name']} · {$c['subject_name']}  → " . section_label($rank, '', $letter) . "\n";
        $ops[] = ["UPDATE class_sections SET section_id = ? WHERE id = ?", [$sid, $c['id']]];
    }
}

if (!$ops) {
    echo "\nNothing to do.\n";
    exit(0);
}
if (!$apply) {
    echo "\nDRY RUN — " . count($ops) . " change(s) planned. Re-run with --apply to make them.\n";
    exit(0);
}
$pdo->beginTransaction();
try {
    foreach ($ops as [$sql, $params]) {
        db_exec($sql, $params);
    }
    $pdo->commit();
    echo "\nApplied " . count($ops) . " change(s).\n";
} catch (Throwable $e) {
    $pdo->rollBack();
    fwrite(STDERR, 'Backfill failed, nothing changed: ' . $e->getMessage() . "\n");
    exit(1);
}
