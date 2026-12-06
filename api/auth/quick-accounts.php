<?php
/**
 * GET /api/auth/quick-accounts.php — demo accounts for the login page's quick-login buttons.
 *
 * TESTING AID ONLY. Returns 404 unless QUICK_LOGIN is enabled (default: development/staging/
 * testing) and is hard-disabled when APP_ENV = production. Only seeded accounts that exist
 * and are active are listed. The shared demo password is returned so the page can sign in
 * through the normal /api/auth/login.php flow (rate-limit, CSRF and session rules unchanged).
 */
declare(strict_types=1);
require_once __DIR__ . '/../../includes/bootstrap.php';

allow_methods(['GET']);

if (app_config('APP_ENV') === 'production' || !to_bool(app_config('QUICK_LOGIN', false))) {
    json_not_found();
}

// [email, label, group, dashboard-role hint]
// Deliberately SHORT: one button per role for the sample data + the 3 dataset students. Every other seeded
// account (faculty2.a, student2.a, parent2.a, the other 4 dataset teachers…) still exists and can be typed in.
$GW = 'Greenwood (Enterprise)';
$catalog = [
    ['super@edugrid.test',       'Super Admin',        'Platform',              'GLOBAL_ADMIN'],
    ['admin.a@edugrid.test',     'Admin',              $GW,                     'ADMIN'],
    ['faculty.a@edugrid.test',   'Faculty',            $GW,                     'FACULTY'],
    ['student.a@edugrid.test',   'Student',            $GW,                     'STUDENT'],
    ['parent.a@edugrid.test',    'Parent',             $GW,                     'PARENT'],
    ['lib.a@edugrid.test',       'Librarian',          $GW,                     'LIBRARIAN'],
    ['accountant.a@edugrid.test','Accountant',         $GW,                     'ACCOUNTANT'],
    ['transport.a@edugrid.test', 'Transport',          $GW,                     'TRANSPORT_ADMIN'],
    ['warden.a@edugrid.test',    'Warden',             $GW,                     'HOSTEL_WARDEN'],
    // Greenwood High dataset (docs/greenwood_high_school_test_dataset.md) lives INSIDE this school. Only 3 of its 90 students can log in (1 per standard).
    ['r.menon@greenwoodschool.edu',      'Teacher · Dr. Menon',            'Greenwood · dataset (10A–12C)', 'FACULTY'],
    ['stu-10a-05@greenwoodschool.edu',   '10A Devansh · low attendance',   'Greenwood · dataset (10A–12C)', 'STUDENT'],
    ['stu-11b-05@greenwoodschool.edu',   '11B Pranay · absent in Physics', 'Greenwood · dataset (10A–12C)', 'STUDENT'],
    ['stu-12a-02@greenwoodschool.edu',   '12A Tara · topper',              'Greenwood · dataset (10A–12C)', 'STUDENT'],
    ['admin.b@edugrid.test',     'Admin',              'Riverside (Starter)',   'ADMIN'],
    ['faculty.b@edugrid.test',   'Faculty',            'Riverside (Starter)',   'FACULTY'],
    ['student.b@edugrid.test',   'Student',            'Riverside (Starter)',   'STUDENT'],
];

$emails = array_column($catalog, 0);
$found  = db_all(
    'SELECT email FROM users WHERE email IN (' . placeholders($emails) . ')',
    $emails
);
$present = array_flip(array_column($found, 'email'));

$accounts = [];
foreach ($catalog as [$email, $label, $group, $role]) {
    if (isset($present[$email])) {
        $accounts[] = ['email' => $email, 'label' => $label, 'group' => $group, 'role' => $role];
    }
}

json_success([
    'env'      => app_config('APP_ENV'),
    'password' => (string) app_config('QUICK_LOGIN_PASSWORD', 'TestPass@123'),
    'accounts' => $accounts,
]);
