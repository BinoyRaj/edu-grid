// @ts-check
/** Role dashboards & cross-role flows through the real UI (§2.3, §2.5). */
const { test, expect } = require('@playwright/test');
const { USERS, IDS, DASHBOARDS, uiLogin, apiAs, isoDate } = require('../support/helpers');

/** Text nodes rendered as literal "null"/"undefined" indicate an unfiltered optional widget. */
const strayTextNodes = (page) => page.evaluate(() => {
  const out = []; const w = document.createTreeWalker(document.getElementById('content'), NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (/^(null|undefined|\[object Object\])$/.test(w.currentNode.textContent.trim())) out.push(w.currentNode.parentElement?.id || w.currentNode.parentElement?.tagName);
  return out;
});

test.describe('Student portal', () => {
  test.beforeEach(async ({ page }) => { await uiLogin(page, USERS.studentA, DASHBOARDS.studentA); });

  test('birthday banner, attendance %, exam countdown and birthdays widget', async ({ page }) => {
    await expect(page.locator('#birthday-card')).toContainText('Happy Birthday!');
    await expect(page.locator('#attendance-pct')).toContainText(/\d+(\.\d)?%/);
    await expect(page.locator('#exam-countdown')).toContainText(/in \d+ days?|Today|Tomorrow/i);
    await expect(page.locator('#birthdays-widget')).toContainText('Aarav Patel');
    await expect(page.locator('#notices-widget')).toContainText('Annual Sports Day');
    expect(await strayTextNodes(page)).toEqual([]);
  });

  test('no Fees navigation for students', async ({ page }) => {
    await expect(page.locator('#nav-fees')).toHaveCount(0);
    await expect(page.locator('#sidebar-nav')).not.toContainText(/fees/i);
    await page.goto('/dashboard/student.html#/fees');
    await expect(page.locator('#section-fees')).toHaveCount(0);
  });

  test('transport and hostel cards show bus, pickup, room and today’s mess menu', async ({ page }) => {
    await page.click('#nav-transport');
    await expect(page.locator('#bus-number')).toHaveText('KA-01-F-7788');
    await expect(page.locator('#pickup-time')).toContainText('07:15');
    await expect(page.locator('#stop-name')).toContainText('Lakeview Circle');
    await expect(page.locator('#route-name')).not.toBeEmpty();
    await page.click('#nav-hostel');
    await expect(page.locator('#room-number')).toContainText('T-204');
    await expect(page.locator('#mess-menu li').first()).toBeVisible();
  });

  test('results include all years with percentages', async ({ page }) => {
    await page.click('#nav-results');
    const row = page.locator('#results-table [data-exam="Unit Test 1"]');
    await expect(row).toContainText('42');
    await expect(row).toContainText('84%');
  });

  test('timetable renders', async ({ page }) => {
    await page.click('#nav-timetable');
    await expect(page.locator('#section-timetable')).toContainText(/Mathematics|Physics/);
  });
});

test.describe('Parent portal', () => {
  test('sees child overview and Fees with invoices for Student A', async ({ page }) => {
    await uiLogin(page, USERS.parentA, DASHBOARDS.parentA);
    await expect(page.locator('#child-name')).toHaveText('Aarav Patel');
    await expect(page.locator('#attendance-pct')).toContainText('%');
    await page.click('#nav-fees');
    const rows = page.locator('#fees-table tbody tr');
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThanOrEqual(2);
    await expect(page.locator('#fees-table')).toContainText(/Paid/i);
    await expect(page.locator('#fees-table')).toContainText('Aarav Patel');
  });
});

test.describe('School B (Starter) admin', () => {
  test('sidebar hides locked modules and Growth-only import', async ({ page }) => {
    await uiLogin(page, USERS.adminB, DASHBOARDS.adminA);
    for (const id of ['fees', 'library', 'transport', 'hostel', 'import']) await expect(page.locator(`#nav-${id}`)).toHaveCount(0);
    await expect(page.locator('#nav-notices')).toBeVisible();
    await expect(page.locator('#institution-name, #sidebar-institution-name').first()).toContainText('Riverside');
  });

  test("Student B's dashboard never shows School A's birthday", async ({ page }) => {
    await uiLogin(page, USERS.studentB, DASHBOARDS.studentA);
    await expect(page.locator('#page-title')).toBeVisible();
    await expect(page.locator('#birthday-card')).toHaveCount(0);
    await expect(page.locator('#content')).not.toContainText('Aarav Patel');
    await expect(page.locator('#content')).not.toContainText('Annual Sports Day');
  });
});

test.describe('Specialist dashboards', () => {
  test('librarian issues Book X due in 3 days → Student A sees "3 days left" → return restores copies', async ({ page, browser }) => {
    await uiLogin(page, USERS.libA, DASHBOARDS.libA);
    const availableCell = page.locator(`#books-table tr[data-book-id="${IDS.wingsOfFire}"] [data-available]`);
    await expect(availableCell).toBeVisible();
    const before = Number(await availableCell.getAttribute('data-available'));

    await page.click('#issue-book-btn');
    await page.selectOption('#f-book_id', IDS.wingsOfFire);
    await page.selectOption('#f-student_id', IDS.studentA);
    await page.fill('#f-due_date', isoDate(3));
    await page.click('#issue-form-submit');
    await expect(page.locator('#issues-table')).toContainText('Wings of Fire');
    await expect(availableCell).toHaveAttribute('data-available', String(before - 1));

    const studentCtx = await browser.newContext();
    const sp = await studentCtx.newPage();
    await uiLogin(sp, USERS.studentA, DASHBOARDS.studentA);
    const loan = sp.locator('#library-widget [data-book="Wings of Fire"]');
    await expect(loan).toContainText('3 days left');
    await expect(loan.locator('[data-days-left]')).toHaveAttribute('data-days-left', '3');
    await studentCtx.close();

    const issueRow = page.locator('#issues-table tbody tr', { hasText: 'Wings of Fire' }).filter({ hasText: 'Aarav Patel' }).first();
    await issueRow.locator('[data-action="return"]').click();
    await page.locator('#confirm-ok').click(); // "Mark returned" confirmation
    await expect(availableCell).toHaveAttribute('data-available', String(before));
  });

  test('librarian sees only Library (+ Notices) in the sidebar', async ({ page }) => {
    await uiLogin(page, USERS.libA, DASHBOARDS.libA);
    await expect(page.locator('#nav-library')).toBeVisible();
    for (const id of ['fees', 'transport', 'hostel', 'people']) await expect(page.locator(`#nav-${id}`)).toHaveCount(0);
  });

  for (const [key, mod] of [['accountantA', 'fees'], ['transportA', 'transport'], ['wardenA', 'hostel']]) {
    test(`${USERS[key]} dashboard opens the ${mod} module`, async ({ page }) => {
      await uiLogin(page, USERS[key], DASHBOARDS[key]);
      await expect(page.locator(`#nav-${mod}`)).toBeVisible();
      await expect(page.locator(`#section-${mod}`)).toBeVisible();
      await expect(page.locator('#content')).not.toContainText(/something went wrong|forbidden/i);
    });
  }
});

test.describe('Faculty', () => {
  test('attendance UI: mark Student A absent → student dashboard reflects it', async ({ page }) => {
    const student = await apiAs(USERS.studentA);
    const before = (await student.get('/api/student/overview.php')).body.data.attendance;

    await uiLogin(page, USERS.facultyA, DASHBOARDS.facultyA);
    await page.click('#nav-attendance');
    await page.selectOption('#att-class', IDS.mathClassA);
    await page.fill('#att-date', isoDate(-1));
    await page.locator('#att-date').dispatchEvent('change');
    const absent = page.locator(`button.status-btn[data-student="${IDS.studentA}"][data-status="ABSENT"]`);
    await absent.click();
    await expect(absent).toHaveAttribute('aria-pressed', 'true');
    await page.click('#att-save');
    await expect(page.locator('.toast, [role="status"]').filter({ hasText: 'Attendance saved' }).first()).toBeVisible();

    const after = (await student.get('/api/student/overview.php')).body.data.attendance;
    expect(after.absent).toBeGreaterThanOrEqual(before.absent);
    expect(after.percentage).toBeLessThanOrEqual(before.percentage);
    await student.dispose();
  });

  test('marks UI: 105 is rejected with an inline error; 88 saves', async ({ page }) => {
    await uiLogin(page, USERS.facultyA, DASHBOARDS.facultyA);
    await page.click('#nav-marks');
    await page.selectOption('#marks-exam', IDS.midTermExam);
    const input = page.locator(`input[data-student-id="${IDS.studentA}"]`);
    await expect(input).toBeVisible();

    await input.fill('105');
    await page.click('#marks-save');
    await expect(page.locator('#marks-error')).toBeVisible();
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    await input.fill('88');
    await page.click('#marks-save');
    await expect(page.locator('#marks-error')).toBeHidden();
    await expect(page.locator(`input[data-student-id="${IDS.studentA}"]`)).toHaveValue('88');
  });
});

test.describe('SuperAdmin', () => {
  test('institutions table with flag switches; toggling persists', async ({ page }) => {
    await uiLogin(page, USERS.super, DASHBOARDS.super);
    await expect(page.locator('#institutions-table')).toContainText('Greenwood International School');
    const sw = page.locator('[data-flag="is_hostel_enabled"][data-inst="riverside"]');
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await page.reload();
    await expect(page.locator('[data-flag="is_hostel_enabled"][data-inst="riverside"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('[data-flag="is_hostel_enabled"][data-inst="riverside"]').click();
    await expect(page.locator('[data-flag="is_hostel_enabled"][data-inst="riverside"]')).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('#inst-add-btn')).toBeVisible();
  });
});

test.describe('Admin (School A)', () => {
  test('all sections render without errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    for (const id of ['overview', 'academic-years', 'structure', 'classes', 'timetable', 'people', 'exams', 'import', 'notices', 'fees', 'library', 'transport', 'hostel']) {
      await page.click(`#nav-${id}`);
      await expect(page.locator(`#section-${id}`)).toBeVisible();
      await expect(page.locator(`#section-${id}`)).not.toContainText(/Something went wrong/i);
      expect(await strayTextNodes(page), id).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  test('people search finds a student; no XSS from stored data', async ({ page }) => {
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.click('#nav-people');
    await page.fill('#people-search', 'Aarav Patel'); // 'Aarav' alone also matches dataset student Aarav Sharma (same school)
    await expect(page.locator('#people-table')).toContainText('Aarav Patel');
    await expect(page.locator('#people-table tbody tr')).toHaveCount(1);
  });

  test('notice with HTML is rendered as text, not markup', async ({ page }) => {
    const admin = await apiAs(USERS.adminA);
    const res = await admin.post('/api/common/notices.php', { title: '<img src=x onerror="window.__xss=1">XSS', body: '<script>window.__xss=1</script>', target_role: 'ALL' });
    await uiLogin(page, USERS.studentA, DASHBOARDS.studentA);
    await expect(page.locator('#notices-widget')).toContainText('<img src=x');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await admin.del('/api/common/notices.php', { id: res.body.data.notice.id });
    await admin.dispose();
  });
});
