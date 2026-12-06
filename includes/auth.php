<?php
/**
 * Dual authentication (LLD §6.1, §8): PHP sessions for the web, Bearer tokens
 * (api_tokens, SHA-256 hashed) for mobile. Tenant id ALWAYS comes from here —
 * never from client input.
 */
declare(strict_types=1);

const ROLE_DASHBOARDS = [
    'GLOBAL_ADMIN'    => '/dashboard/superadmin.html',
    'ADMIN'           => '/dashboard/admin.html',
    'FACULTY'         => '/dashboard/faculty.html',
    'STUDENT'         => '/dashboard/student.html',
    'PARENT'          => '/dashboard/parent.html',
    'LIBRARIAN'       => '/dashboard/librarian.html',
    'ACCOUNTANT'      => '/dashboard/accountant.html',
    'TRANSPORT_ADMIN' => '/dashboard/transport.html',
    'HOSTEL_WARDEN'   => '/dashboard/warden.html',
];

/** Add-on module => specialist role that may manage it (besides ADMIN). */
const MODULE_SPECIALISTS = [
    'library'     => 'LIBRARIAN',
    'fees'        => 'ACCOUNTANT',
    'transport'   => 'TRANSPORT_ADMIN',
    'hostel'      => 'HOSTEL_WARDEN',
    'assignments' => null,
    'notices'     => null,
];

const SPECIALIST_ROLES = ['LIBRARIAN', 'ACCOUNTANT', 'TRANSPORT_ADMIN', 'HOSTEL_WARDEN'];

const INSTITUTION_FLAG_FIELDS = [
    'is_assignments_enabled', 'is_fees_enabled', 'is_library_enabled',
    'is_transport_enabled', 'is_hostel_enabled', 'is_notices_enabled',
];

function dashboard_for_role(string $role): string
{
    return ROLE_DASHBOARDS[$role] ?? '/login.html';
}

function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || ((int) ($_SERVER['SERVER_PORT'] ?? 0) === 443);
}

function start_app_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name((string) app_config('SESSION_NAME', 'EDUGRIDSESS'));
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'secure'   => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    $savePath = session_save_path();
    if ($savePath === '' || !is_dir($savePath) || !is_writable($savePath)) {
        session_save_path(sys_get_temp_dir());
    }
    session_start();
}

function bearer_token(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $v) {
            if (strcasecmp($k, 'Authorization') === 0) {
                $header = $v;
                break;
            }
        }
    }
    if (preg_match('/^Bearer\s+([A-Za-z0-9._~-]{20,})$/i', trim((string) $header), $m)) {
        return $m[1];
    }
    return null;
}

function fetch_auth_user(string $userId): ?array
{
    $u = db_one(
        "SELECT id, institution_id, email, name, role, avatar_url, must_change_password
         FROM users WHERE id = ?",
        [$userId]
    );
    return $u ? cast_bools($u, ['must_change_password']) : null;
}

/**
 * Resolve the authenticated user (cached per request), or null.
 * Bearer header takes precedence; otherwise the PHP session is used.
 */
function auth_context(): ?array
{
    static $resolved = false;
    static $ctx = null;
    if ($resolved) {
        return $ctx;
    }
    $resolved = true;

    $token = bearer_token();
    if ($token !== null) {
        $row = db_one(
            "SELECT id, user_id, expires_at FROM api_tokens WHERE token_hash = ?",
            [hash('sha256', $token)]
        );
        if (!$row || strtotime($row['expires_at']) < time()) {
            return $ctx = null;
        }
        $user = fetch_auth_user($row['user_id']);
        if ($user) {
            $user['via'] = 'token';
            $user['token_id'] = $row['id'];
        }
        return $ctx = $user;
    }

    if (isset($_COOKIE[(string) app_config('SESSION_NAME', 'EDUGRIDSESS')])) {
        start_app_session();
    }
    if (session_status() === PHP_SESSION_ACTIVE && !empty($_SESSION['user_id'])) {
        $user = fetch_auth_user((string) $_SESSION['user_id']);
        // User deleted, or tenant changed underneath the session → treat as logged out.
        if (!$user || $user['institution_id'] !== ($_SESSION['institution_id'] ?? null)) {
            destroy_session();
            return $ctx = null;
        }
        $user['via'] = 'session';
        return $ctx = $user;
    }
    return $ctx = null;
}

/** Require any authenticated user. Enforces CSRF on state-changing session requests. */
function require_auth(): array
{
    $ctx = auth_context();
    if (!$ctx) {
        json_error('UNAUTHORIZED', 'Authentication required', 401);
    }
    if ($ctx['via'] === 'session' && !in_array(request_method(), ['GET', 'HEAD', 'OPTIONS'], true)) {
        verify_csrf();
    }
    return $ctx;
}

function require_role(string ...$roles): array
{
    $ctx = require_auth();
    if (!in_array($ctx['role'], $roles, true)) {
        json_forbidden();
    }
    return $ctx;
}

/** Server-side tenant id of the current user (never from client input). */
function institution_id(): string
{
    $ctx = require_auth();
    if (empty($ctx['institution_id'])) {
        json_forbidden('This action requires an institution account');
    }
    return (string) $ctx['institution_id'];
}

function load_institution(string $id): ?array
{
    $row = db_one(
        "SELECT id, name, subdomain, logo_url, plan_tier, is_assignments_enabled, is_fees_enabled,
                is_library_enabled, is_transport_enabled, is_hostel_enabled, is_notices_enabled,
                created_at, updated_at
         FROM institutions WHERE id = ?",
        [$id]
    );
    return $row ? cast_bools($row, INSTITUTION_FLAG_FIELDS) : null;
}

function current_institution(): array
{
    static $inst = null;
    if ($inst === null) {
        $inst = load_institution(institution_id());
        if (!$inst) {
            json_forbidden('Institution not found');
        }
    }
    return $inst;
}

function module_enabled(string $module, ?array $institution = null): bool
{
    $institution ??= current_institution();
    return !empty($institution['is_' . $module . '_enabled']);
}

function tier_at_least(string $tier, ?array $institution = null): bool
{
    $institution ??= current_institution();
    return (TIER_RANK[$institution['plan_tier']] ?? 0) >= (TIER_RANK[$tier] ?? 99);
}

function require_tier(string $tier, string $feature): void
{
    if (!tier_at_least($tier)) {
        json_forbidden("{$feature} requires the " . ucfirst(strtolower($tier)) . ' plan or higher', 'PLAN_UPGRADE_REQUIRED');
    }
}

/**
 * Module & specialist role guard (LLD §8.1.4).
 * Feature flag must be ON and the role must be ADMIN or the module's specialist
 * (or one of $roles when given explicitly). Returns the auth context.
 */
function require_module_access(string $module, ?array $roles = null): array
{
    $ctx = require_auth();
    if (!array_key_exists($module, MODULE_SPECIALISTS)) {
        throw new InvalidArgumentException("Unknown module {$module}");
    }
    if (empty($ctx['institution_id'])) {
        json_forbidden();
    }
    if (!module_enabled($module)) {
        json_forbidden('The ' . ucfirst($module) . ' module is not enabled for your institution', 'MODULE_DISABLED');
    }
    $allowed = $roles ?? array_values(array_filter(['ADMIN', MODULE_SPECIALISTS[$module]]));
    if (!in_array($ctx['role'], $allowed, true)) {
        json_forbidden();
    }
    return $ctx;
}

function login_session(array $user): void
{
    start_app_session();
    session_regenerate_id(true);
    $_SESSION = [
        'user_id'        => $user['id'],
        'role'           => $user['role'],
        'institution_id' => $user['institution_id'],
        'logged_in_at'   => time(),
    ];
    csrf_token();
}

function destroy_session(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        return;
    }
    $_SESSION = [];
    $p = session_get_cookie_params();
    setcookie(session_name(), '', [
        'expires'  => time() - 42000,
        'path'     => $p['path'],
        'secure'   => $p['secure'],
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_destroy();
}

/** Issue a mobile Bearer token (stored as SHA-256 hash). Returns [token, expires_at]. */
function issue_api_token(string $userId): array
{
    $token = bin2hex(random_bytes(32));
    $expires = date('Y-m-d H:i:s', time() + 86400 * (int) app_config('TOKEN_TTL_DAYS', 30));
    db_exec(
        "INSERT INTO api_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
        [uuid_v4(), $userId, hash('sha256', $token), $expires]
    );
    return [$token, $expires];
}

/** Public, safe user payload (never includes password_hash). */
function public_user(array $u): array
{
    return [
        'id'                   => $u['id'],
        'name'                 => $u['name'],
        'email'                => $u['email'],
        'role'                 => $u['role'],
        'institution_id'       => $u['institution_id'],
        'avatar_url'           => $u['avatar_url'] ?? null,
        'must_change_password' => (bool) ($u['must_change_password'] ?? false),
    ];
}

/** Current user's faculty profile or 403. */
function current_faculty(): array
{
    $ctx = require_role('FACULTY');
    $fp = db_one("SELECT id, department_id, employee_id FROM faculty_profiles WHERE user_id = ?", [$ctx['id']]);
    if (!$fp) {
        json_forbidden('Faculty profile not found');
    }
    return $fp;
}
