<?php
/**
 * Common bootstrap for every API endpoint.
 * - Never displays errors (LLD §9): logs server-side, returns clean JSON 500.
 */
declare(strict_types=1);

define('APP_ROOT', dirname(__DIR__));

require_once APP_ROOT . '/config/database.php';
require_once APP_ROOT . '/includes/response.php';
require_once APP_ROOT . '/includes/helpers.php';
require_once APP_ROOT . '/includes/csrf.php';
require_once APP_ROOT . '/includes/auth.php';
require_once APP_ROOT . '/includes/calendar.php';
require_once APP_ROOT . '/includes/sections.php';

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
date_default_timezone_set((string) app_config('APP_TIMEZONE', 'UTC'));

set_error_handler(static function (int $severity, string $message, string $file, int $line): bool {
    if (!(error_reporting() & $severity)) {
        return false;
    }
    throw new ErrorException($message, 0, $severity, $file, $line);
});

set_exception_handler(static function (Throwable $e): void {
    error_log('[edu-grid] ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    if (is_unique_violation($e)) {
        json_error('CONFLICT', 'A record with the same unique value already exists', 409);
    }
    if (is_fk_violation($e)) {
        json_error('CONFLICT', 'This record is referenced by other data and cannot be changed', 409);
    }
    json_error('SERVER_ERROR', 'An unexpected error occurred. Please try again later.', 500);
});

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
