# Edu-Grid LMS — Claude context

Multi-tenant school LMS: **PHP 8.2 + PDO (MySQL prod / SQLite dev), vanilla JS, compiled Tailwind, deployed on cPanel/Apache.** v1 is built (everything in `docs/LLD.md` except Section 12 Phase 2) and covered by a 217-test Playwright suite (+2 documented `fixme`).

**Logins:** `docs/LOGIN_INFO.md` (all seed accounts, password `TestPass@123`).
**Change log:** `docs/CHANGE_REGISTER.md` (add a CR entry for every change).
**Read first:** `docs/BUILD_SUMMARY.md` (what exists, rules, seed data, gotchas) → then `docs/LLD.md`, `README.md`, `docs/E2E_TESTING.md` as needed.

## Working rules
- This folder is both the git repo (`revamp/php-cpanel`, remote `origin` = BinoyRaj/edu-grid) and the user's Obsidian vault (`.obsidian/` is gitignored). Commit/push **only when asked**; end commit messages with the Co-Authored-By line from the session's attribution reminder. Never commit secrets, `config/env.php`, SQLite files or `uploads/*`.
- **Do not implement Phase 2** (leave requests, PDF reports/receipts, WhatsApp/email alerts, `notification_logs`).
- Security invariants: `institution_id` comes from session/token only; CSRF header `X-CSRF-Token` on cookie-session non-GET; no `innerHTML` for data; clean JSON errors (no stack traces); never touch PROD with tests.
- After changing UI classes run `npm run build:css` (Tailwind scans JS; write class names literally). Keep the test-contract element IDs listed in `docs/BUILD_SUMMARY.md` §5.
- Screens that refresh must re-render into the live host (`rerenderInto`), not a detached node.

## Commands
PHP is not on PATH on the author's Windows box → set `PHP_BIN` to a `php.exe`.
```
npm run build:css
php database/install.php --fresh --seed=stg      # all seed passwords: TestPass@123
npm run serve                                    # http://localhost:8000/login.html
npm test                                         # fresh e2e DB + all tests (SKIP_DB_RESET=1 keeps DB)
```
Seed logins: `super|admin.a|faculty.a|faculty2.a|lib.a|accountant.a|transport.a|warden.a|student.a|student2.a|parent.a|admin.b|faculty.b|student.b @edugrid.test`.

## Greenwood High dataset (merged into School A — one school)
`docs/greenwood_high_school_test_dataset.md` is the source of truth → `node database/tools/gen-greenwood-high.js` regenerates `database/seed_greenwood_high.sql` (loaded by `--seed=stg`) **into School A / Greenwood International School** (no separate school; admin = `admin.a@edugrid.test`). Only 3 of its 90 students can log in (see `docs/LOGIN_INFO.md`). Tests: `tests/api/greenwood-high.spec.js`, `tests/e2e/greenwood-high.spec.js`. Login page shows quick-login buttons outside production (`QUICK_LOGIN`).

## Academic calendar
Tables `calendar_events` + `calendar_settings` (seed: `database/seed_calendar.sql`, loaded last by `--seed=stg`). Rules live in `includes/calendar.php` (Mon–Fri, alternate Saturdays via anchor, holidays/vacations, `SPECIAL_WORKING_DAY`, `classes_held`). APIs: `api/admin/calendar.php` (admin CRUD + `?settings=1`), `api/common/calendar.php` (merged feed for all roles: events, off days, role-scoped exams, birthdays). Attendance POST returns 409 `SCHOOL_CLOSED` on closures; weekly-off blocking is a setting (School A seed has it OFF so tests run any day). UI: `public/assets/js/pages/calendar.js` (section `calendar` on admin/faculty/student/parent), dashboard widgets in `public/assets/js/calendar-widgets.js`. Extras: exam-date soft warning (`warnings[]` from POST admin/exams), `import-csv type=calendar`, rollover `copy_calendar`, `.ics` via `?format=ics`, opt-in `post_notice` on event create.

## Grades, sections & streams, timetable setup (Classes & Timetable reorganisation — Phases A–D done)
`departments.kind` = `DEPARTMENT` (subject group) | `GRADE` (+ `stage`, `sort_order` LKG=1 … Grade 12=14). `sections` = grade × letter × year with **required class teacher + unique home room**, `stream_id` required for Senior Secondary only (`streams` table). `class_sections.section_id` links subject classes (NULL = not yet organised; School A's legacy `Grade 10 - A` classes are deliberately left so). Logic in `includes/sections.php`; APIs `api/admin/sections.php` (`?summary=1` overview, list, `?id=` detail, CRUD), `streams.php`, grade-aware `departments.php`, `classes.php` (`section_id` create/move, filters), `schedules.php` (filters section/grade/teacher/room). Existing installs: `install.php` now runs `database/migrations/*` once each; then `php database/tools/backfill-sections.php` (dry run; `--apply`). Scale demo: `node database/tools/gen-scale.js` → `install.php --fresh --seed=scale` (School C, `admin.c@edugrid.test`, 182 sections; output git-ignored). Decisions: KG runs half day (4 periods), Grades 11–12 use streams. Timetable setup: `bell_periods` (per stage), `grade_subjects` (subject template per grade/stream + periods/week), `timetable_settings` (max teacher periods, Saturday); APIs `timetable-setup.php`, `grade-subjects.php`; `sections.php` also has `?health=1` (setup checks), `action:generate` (bulk sections) and `action:apply_template`; `schedules.php` POST/PATCH clash-check via `timetable_clash()` (checks teacher, then section, then room), `action:copy`, `?free_teachers=1`, `?rooms=1`; `classes.php` bulk `{class_ids, faculty_id}`; CSV `type=sections` and timetable rows by `grade_code,section,subject_code,day_of_week,period`; rollover clones sections (+ timetable with `include_timetable`).
UI: `public/assets/js/pages/admin-classes.js` — nav `classes` (`#/classes?grade=&section=&tab=`, `?view=health|list`) and `timetable` (`?lens=section|teacher|room|free|bells`); editable grid `public/assets/js/timetable-editor.js`. Tests: `tests/api/sections.spec.js`, `tests/api/timetable-setup.spec.js`, `tests/e2e/classes-timetable.spec.js`. The scale seed has never been loaded/verified (needs the user to run it).

## Open items
- Temporary fork `Avinashjnair/edu-grid` still exists (delete needs `gh auth refresh -h github.com -s delete_repo`).
- Student assignment submissions not implemented (no schema table).
- Obsolete vault folder `EUDGRID V2/` can be deleted once Obsidian has it closed (untracked; never commit).
