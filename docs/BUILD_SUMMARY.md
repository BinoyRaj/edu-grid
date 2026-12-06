# Edu-Grid LMS v1 — Build Summary (for Claude / future sessions)

> Written at the end of the v1 build session. Source of truth for behaviour is still `docs/LLD.md`, `README.md` and `docs/E2E_TESTING.md`; this file records **what was actually built, how it is wired, and the decisions/deviations** so a fresh session needs no re-discovery.

## 1. Status

- **Built:** everything in `docs/LLD.md` except **Section 12 Phase 2** (leave requests, PDF report cards/receipts, WhatsApp/email alerts, `notification_logs` — deliberately NOT implemented).
- **Tests:** Playwright API + browser suite in `tests/` — **123 tests, all passing** (also passing on a re-used database, i.e. safe to re-run on a persistent STG DB).
- **Git:** branch `revamp/php-cpanel`, remote `origin` = `https://github.com/BinoyRaj/edu-grid.git`. v1 is commit `86cb965` (109 files). The uncommitted follow-ups are the `.gitignore` entry for `.obsidian/` and the docs added after (this file, `CLAUDE.md`).
- **Open item:** a temporary fork `github.com/Avinashjnair/edu-grid` still exists (deleting it needs `gh auth refresh -h github.com -s delete_repo`).

## 2. Stack & conventions

| Area | Choice |
|---|---|
| Backend | PHP 8.2+, PDO. **MySQL** in production (cPanel), **SQLite** for local dev/tests. No framework, no Composer. |
| Frontend | Vanilla ES modules, no bundler. Tailwind v3 compiled once to `public/assets/css/app.css` (**no CDN**). Rebuild with `npm run build:css` after changing any class names. Tailwind scans the JS, so build class names literally (no `` `badge-${tone}` ``). |
| Routing | Apache `.htaccess`; `router.php` mirrors it for `php -S` (including security headers). |
| Tenancy | Shared DB; rows isolated by `institution_id` taken **only from the session/token, never client input**. |
| Auth | Web: PHP session (HttpOnly, SameSite=Lax, `session_regenerate_id`). Mobile: `client=mobile` at login → Bearer token (SHA-256 stored in `api_tokens`, 30-day TTL), **Enterprise only**. |
| CSRF | Session (cookie) non-GET requests must send header `X-CSRF-Token` (value from `GET /api/auth/me.php` → `csrf_token`). Login is exempt. Logout is **not** exempt (403 `CSRF_INVALID` without it). Bearer-token calls need no CSRF. |
| Rate limit | `login_attempts` table keyed by IP+email: 5 failures / 15 min, the 6th → **429** `TOO_MANY_REQUESTS`; success clears the counter. |
| Responses | `{success, message, data}` or `{success:false, error:{code, message, details?}}`. DB unique/FK violations → 409 `CONFLICT`; unexpected → clean 500 JSON (no stack traces). |
| XSS | UI inserts data only via `textContent`/builder `h()`; never `innerHTML` for data. |
| Timezone | `Asia/Kolkata` default (`APP_TIMEZONE`). |

Config: `config/env.example.php` (defaults) is overridden by `config/env.php` (gitignored) and `EDUGRID_*` environment variables (`EDUGRID_DB_DRIVER`, `EDUGRID_DB_PATH`, `EDUGRID_APP_ENV`, …). Key defaults: `LOGIN_MAX_ATTEMPTS=5`, `LOGIN_WINDOW_MINUTES=15`, `DEFAULT_IMPORT_PASSWORD=Welcome@123`, `TOKEN_TTL_DAYS=30`, upload max 5 MB (pdf/png/jpg/webp), CSV limits.

## 3. Repository map

```
.htaccess            Apache rules: HTTPS redirect (not localhost), blocks config/includes/database/tests/uploads/docs/dotfiles/*.sql/*.md,
                     /public/dashboard/ hidden; API pretty routes; dashboard/x → public/page.php?p=x; ErrorDocuments; security headers
router.php           php -S mirror of .htaccess (+ MIME map, security headers)
config/              env.example.php, database.php (Database::get()/driver()/sqlitePath(), app_config())
includes/            bootstrap.php (error → clean JSON), response.php, csrf.php, helpers.php (Validator, DB helpers, dates, uploads),
                     auth.php (session/token, require_role/require_module_access/require_tier), student_data.php (shared student overview)
api/
  auth/              login, logout, me, change-password
  superadmin/        institutions (GET/POST/PATCH; create_admin)
  admin/             academic-years, users, departments, subjects, classes, enrollments, schedules, exams, import-csv,
                     dashboard, fees, library, transport, hostel
  faculty/           classes, attendance, marks, assignments
  student/           overview          parent/  children, fees
  common/            notices, birthdays          files/  download     _notfound.php (JSON 404)
database/            schema.sql (MySQL), schema.sqlite.sql, seed.sql (prod), seed_stg.sql (E2E), install.php (CLI), .htaccess
public/
  index.html login.html page.php (server-side dashboard guard)
  dashboard/*.html   9 role shells      errors/403|404|500.html
  assets/css/        tailwind.src.css → app.css       assets/js/  api.js ui.js layout.js widgets.js login.js entry.js
  assets/js/modules/ library.js fees.js transport.js hostel.js      assets/js/pages/ admin faculty student parent superadmin specialist
tests/               playwright.config.js, support/{global-setup,helpers}.js, fixtures/sample-students.csv, api/*.spec.js, e2e/*.spec.js
uploads/             .htaccess denies direct access (files served through api/files/download.php)
```

## 4. Domain rules implemented (these are tested)

- **Roles → dashboards:** `GLOBAL_ADMIN`→`superadmin`, `ADMIN`→`admin`, `FACULTY`→`faculty`, `STUDENT`→`student`, `PARENT`→`parent`, `LIBRARIAN`→`librarian`, `ACCOUNTANT`→`accountant`, `TRANSPORT_ADMIN`→`transport`, `HOSTEL_WARDEN`→`warden` (`/dashboard/{x}.html`). `public/page.php` redirects signed-out users to `/login.html` and wrong-role users to their own dashboard.
- **Module gating:** `require_module_access(module, roles?)` = feature flag on **and** (ADMIN or that module's specialist). Failures: 403 `MODULE_DISABLED` (flag off) or `FORBIDDEN` (wrong role). Specialists: librarian→library, accountant→fees, transport admin→transport, warden→hostel. Notices are gated by `is_notices_enabled`.
- **Tier gating (from README pricing):** CSV import and rollover clone/promote need **GROWTH+** (403 `PLAN_UPGRADE_REQUIRED`); specialist-user creation and mobile login need **ENTERPRISE**; low-attendance alerts and exam countdowns are GROWTH+. Superadmin can still toggle individual flags independent of tier.
- **Academic years:** one active year; activating another archives the old one. Writes to past years are read-only (attendance, marks, exams, enrollments, assignments) → marks POST returns **403 `YEAR_READ_ONLY`**. Results/report cards show **all** years. Rollover = `clone_classes` (idempotent) then `promote` (old enrollments kept as history).
- **Attendance %:** (PRESENT+LATE) / (PRESENT+ABSENT+LATE) × 100; **< 75% = low**. Faculty can only mark their own classes, no future dates, upsert per (class, student, date).
- **Marks:** `0 ≤ marks ≤ exam.max_marks`, whole batch rejected (400 `VALIDATION_ERROR`, nothing saved) if any entry is invalid; non-owner faculty → 403; student must be enrolled.
- **Fees:** parent-only visibility — `GET /api/parent/fees.php` is `require_module_access('fees',['PARENT'])`, students get 403 and `student/overview` never contains fee data. OVERDUE is computed from due date. ADMIN/ACCOUNTANT manage invoices.
- **Library:** `issue` atomically decrements `available_copies` (409 when none left; due date default +14 days, never in the past); `return` increments with a CASE capped at `total_copies` (double-return → 409). Student overview shows `days_left`/`is_overdue` ("3 days left").
- **Birthdays:** matched on `SUBSTR(date_of_birth, 6, 5) = 'MM-DD'` (portable MySQL/SQLite), always scoped to the caller's institution.
- **CSV import** (`POST /api/admin/import-csv.php`, multipart `file` or `csv_text`): `type=students` header `student_name,email,enrollment_number,parent_email,parent_name,phone[,date_of_birth,gender]`; `type=timetable` header `class_id,day_of_week,start_time,end_time,room`. **All-or-nothing**, row-level errors under `error.details.row_N`. Creates users with `must_change_password=1`, student + parent profiles, re-uses parents by email; password hashed once.
- **First login:** `must_change_password` makes the UI show a non-dismissible `#change-password-modal`.

## 5. Frontend structure

- `api.js`: `api(path,{method,body,form,query,redirectOn401})` (path without leading `/` ⇒ `/api/{path}.php`), shortcuts `get/post/patch/del/upload`, `ApiError`; 401 ⇒ redirect to `/login.html`; retries once on `CSRF_INVALID`.
- `ui.js`: builders (`h`, `icon`, `card`, `stat`, `badge`, `dataTable`, `buildForm`/`formModal`, `openModal`, `confirmDialog` (OK button `#confirm-ok`), `toast`, `segmented`, `fmt.*`), plus `scratchRoot()`/`rerenderInto(host, render)` for in-place re-rendering. **Rule:** screens that refresh themselves must re-render into the live `host`, not a detached node (this bug broke the 2nd action on Library/Fees/Transport/Hostel/Classes until fixed).
- `layout.js`: `bootLayout({roles, sections:[{id,label,icon,module?,tier?,render(container,ctx)}]})` builds sidebar/mobile navbar/hash router; section containers drop `null` children automatically; hides nav items for disabled modules/tiers.
- `widgets.js`: birthday card, birthdays/notices widgets, results table, library list, transport/hostel cards, etc.
- **Test-contract element IDs (do not rename):** `#email #password #login-btn #login-error #toggle-password #logout-btn #sidebar #sidebar-backdrop #mobile-navbar #menu-toggle #institution-name #sidebar-institution-name #nav-{section} #page-title #content #section-{id}`; admin: `#ay-new-btn #years-table #rollover-wizard #clone-source #clone-target #clone-btn #promote-from #promote-to #promote-students #promote-btn`; faculty: `#att-class #att-date button.status-btn[data-student][data-status] #att-save #marks-exam input[data-student-id] #marks-save #marks-error`; student/parent: `#birthday-card #attendance-pct #exam-countdown #results-table #library-widget #transport-card #bus-number #pickup-time #hostel-card #room-number #mess-menu #child-select #fees-table`; library: `#issue-book-btn #issue-form #books-table[data-available] #issues-table`; superadmin: `#institutions-table [data-flag][data-inst] #inst-add-btn`. Form fields are `f-{name}`, submit button `{formId}-submit`.

## 6. Seed data (`database/seed_stg.sql`) — all passwords `TestPass@123`

- **School A** `11111111-1111-4111-8111-111111111111` Greenwood International School, **ENTERPRISE**, all modules on. **School B** `22222222-2222-4222-8222-222222222222` Riverside Public School, **STARTER**, only notices on.
- Accounts (`@edugrid.test`): `super`, `admin.a`, `faculty.a` (Rahul Verma, teaches Maths), `faculty2.a` (teaches Physics), `lib.a`, `accountant.a`, `transport.a`, `warden.a`, `student.a` (Aarav Patel, **birthday = today**), `student2.a` (Diya Reddy, low attendance), `parent.a` (Vikram, linked to Aarav), `parent2.a`, `admin.b`, `faculty.b`, `student.b` (Neha Gupta).
- Active year `a5000000-0000-4000-8000-000000000001` = 2026-2027. Classes: Maths `a8000000-…0001` ("Grade 10 - A"), Physics `…0002`. Exams: Mid-Term `a9000000-…0001` (max 100, no mark for Aarav), Unit Test 1 `…0002` (max 50, Aarav 42, Physics), Final `…0003` (today+10). Book "Wings of Fire" `a0b00000-…0001` (3 copies). Bus KA-01-F-7788, stop Lakeview Circle 07:15; hostel room T-204 with a full 7-day mess menu.
- The seed uses `CURDATE()/DATE_ADD/DATE_SUB`; `install.php` rewrites them to literal dates for SQLite. Re-seed before each local run: `php database/install.php --fresh --seed=stg`.
- Production seed creates only `superadmin@edugrid.app` / `ChangeMe@2026` with `must_change_password`.

## 7. Running things

PHP is **not on PATH** on the author's Windows machine — set `PHP_BIN` (e.g. a portable `php.exe`).

```bash
npm install && npx playwright install chromium
npm run build:css                          # after any UI/class change
php database/install.php --fresh --seed=stg
npm run serve                              # php -S localhost:8000 router.php
npm test                                   # boots server + fresh database/e2e.sqlite, runs all 123 tests (~1.7 min)
npm run test:api | test:e2e | test:report
SKIP_DB_RESET=1 npm test                   # keep the DB;  BASE_URL=https://stg… npx playwright test  → remote STG (never PROD)
```

Playwright projects: `api`, `e2e`, and `rollover` (runs last; it changes the active year and re-activates 2026-2027 in `afterAll`). `workers: 1` because the suite shares one DB.

## 8. Deviations from the LLD (be aware)

1. Added table `login_attempts` (for the 429 rate limit).
2. Extra endpoints/dashboards beyond the LLD folder tree: specialist dashboards (`librarian/accountant/transport/warden`), `api/admin/dashboard.php`, `api/admin/schedules.php`, `api/admin/enrollments.php`, `api/common/birthdays.php`, `api/files/download.php`, `api/auth/change-password.php`.
3. **Student assignment submissions are not implemented** (the schema has no table for them); assignments are faculty-posted with optional file, visible to students/parents.
4. Session logout requires CSRF; archived-year writes return 403 (not 400) `YEAR_READ_ONLY`.
5. Phase 2 intentionally absent.

## 9. Gotchas learned

- `router.php` `chdir`s into the script folder, so SQLite paths must be resolved against the project root (`Database::sqlitePath()`).
- Use portable SQL (no SQLite-only `MIN(a,b)` scalar; use `CASE`).
- Tailwind purges class names built by string concatenation.
- Optional widgets are written `cond ? node : null`; layout section roots filter nulls, scratch roots from `scratchRoot()` do too.
- Never run the suite against PROD (creates/deletes data).

## 10. Environment / workflow notes

- This repo folder is now the **Obsidian vault** itself (`.obsidian/` is gitignored; vault ignore filters skip `node_modules`, `test-results`, `playwright-report`, `.git`, `uploads`, SQLite files). The older vault `EUDGRID V2/` inside the repo is obsolete and untracked — never commit it.
- GitHub: `gh` is logged in as `Avinashjnair`; repo-local git identity uses the GitHub noreply address (keeps the real email out of history). Commits end with the Co-Authored-By line given by the session's attribution reminder.
- Commit/push only when the user asks.
