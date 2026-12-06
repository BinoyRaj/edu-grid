# Edu-Grid — Login Reference

> Only **seed / test** credentials live here (they come from `database/seed_stg.sql` and `database/seed.sql`, both already in the repo). Never put real user passwords in this file. `docs/` is blocked from web access by `.htaccess`.

Login page: `http://localhost:8000/login.html` (local) · STG: `https://stg.edugrid.veltrixlabs.in/login.html`
Start the local server: `npm run serve` (after `php database/install.php --fresh --seed=stg`).

## 1. STG / E2E accounts — password for **all**: `TestPass@123`

| Email | Role | School | Lands on | Notes / what to use it for |
|---|---|---|---|---|
| `super@edugrid.test` | GLOBAL_ADMIN | Platform | `/dashboard/superadmin.html` | Create schools, change plan tier, toggle module flags |
| `admin.a@edugrid.test` | ADMIN | A (Enterprise) | `/dashboard/admin.html` | Full access: people, classes, exams, import, rollover, fees, library, transport, hostel |
| `faculty.a@edugrid.test` | FACULTY | A | `/dashboard/faculty.html` | Rahul Verma — teaches Maths (Grade 10 - A): attendance, marks, assignments |
| `faculty2.a@edugrid.test` | FACULTY | A | `/dashboard/faculty.html` | Teaches Physics; used to prove faculty can't edit others' classes (403) |
| `lib.a@edugrid.test` | LIBRARIAN | A | `/dashboard/librarian.html` | Library only; 403 on fees/transport/hostel |
| `accountant.a@edugrid.test` | ACCOUNTANT | A | `/dashboard/accountant.html` | Fees only |
| `transport.a@edugrid.test` | TRANSPORT_ADMIN | A | `/dashboard/transport.html` | Transport only |
| `warden.a@edugrid.test` | HOSTEL_WARDEN | A | `/dashboard/warden.html` | Hostel only |
| `student.a@edugrid.test` | STUDENT | A | `/dashboard/student.html` | Aarav Patel — **birthday = today**; bus, hostel room T-204, borrowed books; no fees |
| `student2.a@edugrid.test` | STUDENT | A | `/dashboard/student.html` | Diya Reddy — low attendance (< 75%) alert |
| `parent.a@edugrid.test` | PARENT | A | `/dashboard/parent.html` | Vikram Patel — linked to Aarav; sees fees |
| `parent2.a@edugrid.test` | PARENT | A | `/dashboard/parent.html` | Not linked to Aarav (isolation checks) |
| `admin.b@edugrid.test` | ADMIN | B (Starter) | `/dashboard/admin.html` | Tier gating: fees/library/transport/hostel/import locked |
| `faculty.b@edugrid.test` | FACULTY | B | `/dashboard/faculty.html` | Cross-school checks |
| `student.b@edugrid.test` | STUDENT | B | `/dashboard/student.html` | Neha Gupta — must never see School A data |

Schools: **A** = Greenwood International School (`11111111-1111-4111-8111-111111111111`, ENTERPRISE, all modules on). **B** = Riverside Public School (`22222222-2222-4222-8222-222222222222`, STARTER, only notices on).

Reset the data any time: `php database/install.php --fresh --seed=stg` (the birthday and exam countdowns are relative to the day you run it).

## 2. Production seed (`database/seed.sql`)

| Email | Role | Password | Note |
|---|---|---|---|
| `superadmin@edugrid.app` | GLOBAL_ADMIN | `ChangeMe@2026` | `must_change_password` is set — **change it on first login**, before going live |

## 3. Other default passwords

- **Bulk CSV import / new accounts without an explicit password:** `Welcome@123` (config `DEFAULT_IMPORT_PASSWORD`, overridable via `EDUGRID_DEFAULT_IMPORT_PASSWORD`). Users must change it at first login.
- **Admin-created users / password resets:** the admin sets a temporary password; the user is forced to change it on next login.

## 4. Behaviours that affect logging in

- **Rate limit:** 5 failed attempts per email+IP in 15 minutes → the 6th returns **429**. A successful login clears it. Locally, reset by re-seeding or deleting rows from `login_attempts`.
- **Mobile / API token login** (Enterprise schools only; School B gets 403):
  ```
  POST /api/auth/login.php   {"email":"student.a@edugrid.test","password":"TestPass@123","client":"mobile"}
  → data.token   then   Authorization: Bearer <token>   (valid 30 days; logout revokes it)
  ```
- **Browser API calls** need the `X-CSRF-Token` header (value from `GET /api/auth/me.php` → `data.csrf_token`) on every non-GET request.
- **Sessions:** logging out in one tab invalidates all tabs; the next request redirects to `/login.html`.
- Wrong-role dashboard URLs redirect to your own dashboard; signed-out visits redirect to `/login.html`.

## Quick-login buttons (dev / staging only)
`/login.html` shows a compact "Quick login" panel (served by `api/auth/quick-accounts.php`): one button per role for Greenwood, Dr. Menon + the 3 dataset students, and Riverside's three — 16 buttons. Every other seeded account (e.g. `faculty2.a`, `student2.a`, the other 4 dataset teachers) still works if typed in; edit the `$catalog` in that file to add buttons.
- On by default when `APP_ENV` is `development`, `staging` or `testing`; **always off in `production`** (endpoint 404s, panel never renders).
- Override with `EDUGRID_QUICK_LOGIN=0|1` / `QUICK_LOGIN` in `config/env.php`; shared password via `QUICK_LOGIN_PASSWORD` (default `TestPass@123`).
- Only accounts that exist in the DB are listed, so a prod-seeded DB shows nothing. Covered by `tests/e2e/quick-login.spec.js`.

## Greenwood High School dataset — merged INTO School A (Greenwood International School)
Greenwood and Greenwood High are **one school** (School A, `11111111-1111-4111-8111-111111111111`, ENTERPRISE). Source of truth for the added data: `docs/greenwood_high_school_test_dataset.md` → generated into `database/seed_greenwood_high.sql` by `node database/tools/gen-greenwood-high.js` (loaded by `--seed=stg` after `seed_stg.sql`). Password for all logins: `TestPass@123`.

The school therefore holds the original sample data (Aarav Patel, Diya Reddy, Rahul Verma, Meera Iyer, class "Grade 10 - A"…) **plus** the dataset: 90 students in divisions 10A–12C, 5 teachers, 54 class sections. One admin manages everything: `admin.a@edugrid.test`.

| Role | Login |
|---|---|
| Teachers (5) | `r.menon@` (MATH, 10th lead) · `m.krishnan@` (PHY, 11th lead) · `a.deshmukh@` (CHEM, 12th lead) · `s.kulkarni@` (CS) · `d.thomas@` (ENG + ECON) `greenwoodschool.edu` |
| **Dataset students — only 3 of 90 can log in (one per standard)** | `stu-10a-05@` Devansh Singh (60% attendance, low-attendance alert) · `stu-11b-05@` Pranay Mishra (absent/AB in Physics) · `stu-12a-02@` Tara Menon (school topper) `greenwoodschool.edu` |

The other 87 dataset students exist as data (enrolments, attendance, marks) but have a locked password hash — they can never sign in. To change who may log in, edit `LOGIN_STUDENTS` in `database/tools/gen-greenwood-high.js` and `tests/support/gwh.js`, then regenerate.

Modelling notes: each division × subject is one class section (9 × 6 = 54); the dataset shares School A's academic year, SCI/HUM departments and Mathematics/Physics subjects (their codes are now `MATH`/`PHY`, previously `MATH10`/`PHY10`); attendance is recorded on the standard lead's section (10th→MATH, 11th→PHY, 12th→CHEM); `AB` = no marks row (never 0, excluded from averages); the doc has attendance detail only for 10A, the other 8 divisions are generated to match the summary table exactly. Not modelled (no schema/feature): homework submission statuses, exam-hall seating and invigilation rosters, pass/compartment status (derived from marks in tests).
