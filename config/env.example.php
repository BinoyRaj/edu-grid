<?php
/**
 * Edu-Grid environment configuration (TEMPLATE).
 *
 * Copy this file to `config/env.php` (gitignored) and fill in real values.
 * If `config/env.php` does not exist, this template is loaded instead, so every
 * value can also be supplied through EDUGRID_* environment variables (used by the
 * local dev server and the Playwright suite).
 */

$env = static function (string $key, $default) {
    $value = getenv('EDUGRID_' . $key);
    return ($value === false || $value === '') ? $default : $value;
};

return [
    // development | staging | production
    'APP_ENV'      => $env('APP_ENV', 'development'),
    'APP_NAME'     => 'Edu-Grid',
    'APP_URL'      => $env('APP_URL', 'http://localhost:8000'),
    'APP_TIMEZONE' => $env('APP_TIMEZONE', 'Asia/Kolkata'),

    // Database: 'mysql' (cPanel / production) or 'sqlite' (local dev)
    'DB_DRIVER'      => $env('DB_DRIVER', 'sqlite'),
    'DB_HOST'        => $env('DB_HOST', 'localhost'),
    'DB_PORT'        => (int) $env('DB_PORT', 3306),
    'DB_NAME'        => $env('DB_NAME', 'edugrid'),
    'DB_USER'        => $env('DB_USER', 'root'),
    'DB_PASS'        => $env('DB_PASS', ''),
    'DB_SQLITE_PATH' => $env('DB_PATH', __DIR__ . '/../database/edugrid.sqlite'),

    // Quick-login buttons on /login.html (dev/staging testing aid). Defaults to ON for
    // development|staging|testing and is ALWAYS off when APP_ENV is 'production'.
    // Only seeded demo accounts that exist in the DB are listed.
    'QUICK_LOGIN'          => $env('QUICK_LOGIN', in_array($env('APP_ENV', 'development'), ['development', 'staging', 'testing'], true) ? '1' : '0'),
    'QUICK_LOGIN_PASSWORD' => $env('QUICK_LOGIN_PASSWORD', 'TestPass@123'),

    // Sessions & mobile tokens
    'SESSION_NAME'   => 'EDUGRIDSESS',
    'TOKEN_TTL_DAYS' => (int) $env('TOKEN_TTL_DAYS', 30),

    // Brute-force protection (LLD §8.2.4)
    'LOGIN_MAX_ATTEMPTS'   => (int) $env('LOGIN_MAX_ATTEMPTS', 5),
    'LOGIN_WINDOW_MINUTES' => (int) $env('LOGIN_WINDOW_MINUTES', 15),

    // Password given to CSV-imported / admin-created accounts when none is supplied.
    // Those accounts are always flagged must_change_password = TRUE.
    'DEFAULT_IMPORT_PASSWORD' => $env('DEFAULT_IMPORT_PASSWORD', 'Welcome@123'),

    // Uploads (assignments & logos) — stored in /uploads, served only via api/files/download.php
    'UPLOAD_DIR'          => __DIR__ . '/../uploads',
    'UPLOAD_MAX_BYTES'    => 5 * 1024 * 1024,
    'UPLOAD_ALLOWED_MIME' => [
        'application/pdf' => 'pdf',
        'image/png'       => 'png',
        'image/jpeg'      => 'jpg',
        'image/webp'      => 'webp',
    ],
    'CSV_MAX_BYTES' => 2 * 1024 * 1024,
    'CSV_MAX_ROWS'  => 2000,
];
