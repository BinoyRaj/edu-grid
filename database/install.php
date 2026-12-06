<?php
/**
 * Edu-Grid database installer (CLI only).
 *
 *   php database/install.php --fresh --seed=stg     # drop everything, schema + STG/E2E seed
 *   php database/install.php --seed=prod            # schema + initial GLOBAL_ADMIN
 *   php database/install.php --seed=none            # schema only
 *
 * Uses config/env.php (or EDUGRID_* env vars). Works for MySQL and SQLite:
 * MySQL uses schema.sql, SQLite uses schema.sqlite.sql. Seed date expressions
 * (CURDATE(), DATE_ADD/DATE_SUB ... INTERVAL n DAY|YEAR) are resolved to literal
 * dates in PHP so both engines get identical data in the app's timezone.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Forbidden');
}

require_once __DIR__ . '/../config/database.php';
date_default_timezone_set((string) app_config('APP_TIMEZONE', 'UTC'));

$opts = getopt('', ['fresh', 'seed::']);
$fresh = isset($opts['fresh']);
$seed = $opts['seed'] ?? 'stg';
if (!in_array($seed, ['stg', 'prod', 'none'], true)) {
    fwrite(STDERR, "Unknown --seed value '{$seed}' (use stg|prod|none)\n");
    exit(1);
}

$driver = Database::driver();
echo "Edu-Grid installer — driver: {$driver}\n";

if ($driver === 'sqlite') {
    $path = Database::sqlitePath();
    if ($fresh) {
        foreach ([$path, "{$path}-wal", "{$path}-shm", "{$path}-journal"] as $f) {
            if (is_file($f)) {
                unlink($f);
            }
        }
        echo "Removed existing SQLite database.\n";
    }
    if (!is_dir(dirname($path))) {
        mkdir(dirname($path), 0755, true);
    }
}

$pdo = db();

if ($fresh && $driver === 'mysql') {
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
    foreach ($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $table) {
        $pdo->exec('DROP TABLE IF EXISTS `' . str_replace('`', '', $table) . '`');
    }
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
    echo "Dropped existing MySQL tables.\n";
}

/** Split a .sql file into executable statements (no stored procedures in our files). */
function sql_statements(string $sql): array
{
    $lines = array_filter(
        preg_split('/\R/', $sql),
        static fn ($l) => !preg_match('/^\s*--/', $l)
    );
    $parts = preg_split('/;\s*(\R|$)/', implode("\n", $lines));
    return array_values(array_filter(array_map('trim', $parts), static fn ($s) => $s !== ''));
}

/** Resolve MySQL date expressions to literal 'Y-m-d' strings. */
function resolve_dates(string $sql): string
{
    $sql = str_replace('CURDATE()', "'" . date('Y-m-d') . "'", $sql);
    $pattern = "/DATE_(ADD|SUB)\\(\\s*'(\\d{4}-\\d{2}-\\d{2})'\\s*,\\s*INTERVAL\\s+(\\d+)\\s+(DAY|YEAR)\\s*\\)/i";
    do {
        $sql = preg_replace_callback($pattern, static function ($m) {
            $sign = strtoupper($m[1]) === 'ADD' ? '+' : '-';
            $unit = strtoupper($m[4]) === 'YEAR' ? 'years' : 'days';
            return "'" . date('Y-m-d', strtotime("{$m[2]} {$sign}{$m[3]} {$unit}")) . "'";
        }, $sql, -1, $count);
    } while ($count > 0);
    return $sql;
}

function run_file(PDO $pdo, string $file, string $driver, bool $resolveDates = false): int
{
    $sql = file_get_contents($file);
    if ($resolveDates) {
        $sql = resolve_dates($sql);
    }
    $n = 0;
    foreach (sql_statements($sql) as $stmt) {
        if ($driver === 'sqlite' && preg_match('/^SET\s/i', $stmt)) {
            continue;
        }
        if ($driver === 'mysql' && preg_match('/^PRAGMA\s/i', $stmt)) {
            continue;
        }
        $pdo->exec($stmt);
        $n++;
    }
    return $n;
}

$schemaFile = __DIR__ . ($driver === 'sqlite' ? '/schema.sqlite.sql' : '/schema.sql');
$exists = $driver === 'sqlite'
    ? (bool) $pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name='institutions'")->fetchColumn()
    : (bool) $pdo->query("SHOW TABLES LIKE 'institutions'")->fetchColumn();

if ($exists) {
    echo "Schema already present — skipping (use --fresh to rebuild).\n";
} else {
    $n = run_file($pdo, $schemaFile, $driver);
    echo "Applied schema: {$n} statements from " . basename($schemaFile) . "\n";
}

if ($seed !== 'none') {
    // STG/E2E = the two small schools + the Greenwood High School dataset
    // (generated from docs/greenwood_high_school_test_dataset.md by database/tools/gen-greenwood-high.js).
    $seedFiles = $seed === 'stg' ? ['seed_stg.sql', 'seed_greenwood_high.sql', 'seed_calendar.sql'] : ['seed.sql'];
    $pdo->beginTransaction();
    try {
        foreach ($seedFiles as $name) {
            $n = run_file($pdo, __DIR__ . '/' . $name, $driver, true);
            echo "Seeded: {$n} statements from {$name}\n";
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        fwrite(STDERR, 'Seed failed: ' . $e->getMessage() . "\n");
        exit(1);
    }
}

echo "Done.\n";
