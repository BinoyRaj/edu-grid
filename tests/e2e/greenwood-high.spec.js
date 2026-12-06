// @ts-check
/** Greenwood High dataset (inside School A / Greenwood International School) in the browser: quick-login buttons, 3/3 student access, role dashboards. */
const { test, expect } = require('@playwright/test');
const { GWH, LOGIN_STUDENTS, studentEmail } = require('../support/gwh');
const { PASSWORD } = require('../support/helpers');

test.describe('Greenwood High School (UI)', () => {
  test('quick-login stays short: one dataset teacher + ONLY the 3 login students', async ({ page }) => {
    await page.goto('/login.html');
    await expect(page.locator('#quick-login')).toBeVisible();
    const emails = await page.locator('[data-quick-login]').evaluateAll((els) => els.map((e) => /** @type {HTMLElement} */ (e).dataset.quickLogin));
    const gwh = emails.filter((e) => e && e.endsWith('@greenwoodschool.edu'));
    expect(gwh.sort()).toEqual([GWH.teachers['TCH-01'], ...LOGIN_STUDENTS.map(studentEmail)].sort());
    expect(emails.length).toBeLessThanOrEqual(16); // the panel is meant to stay compact
    expect(gwh.filter((e) => e.startsWith('stu-'))).toHaveLength(3);
  });

  test('the one Greenwood admin sees the dataset students in the merged school', async ({ page }) => {
    await page.goto('/login.html');
    await page.locator(`[data-quick-login="${GWH.admin}"]`).click();
    await page.waitForURL('**/dashboard/admin.html');
    await expect(page.locator('#sidebar-institution-name')).toContainText('Greenwood International School');
    await expect(page.locator('#content')).toContainText('STU-10A-09'); // dataset student in the low-attendance list
    await expect(page.locator('#content')).toContainText('Diya Reddy'); // original sample student, same school
  });

  test('dataset teacher (Dr. Menon, 10th lead) quick-login lands on the faculty dashboard', async ({ page }) => {
    await page.goto('/login.html');
    await page.locator(`[data-quick-login="${GWH.teachers['TCH-01']}"]`).click();
    await page.waitForURL('**/dashboard/faculty.html');
    await expect(page.locator('#page-title')).not.toBeEmpty();
  });

  for (const id of LOGIN_STUDENTS) {
    test(`${id}: one click → student dashboard with results`, async ({ page }) => {
      await page.goto('/login.html');
      await page.locator(`[data-quick-login="${studentEmail(id)}"]`).click();
      await page.waitForURL('**/dashboard/student.html');
      await expect(page.locator('#results-table')).toBeVisible();
      await expect(page.locator('#attendance-pct')).toBeVisible();
    });
  }

  test('Devansh (10A) shows 60% attendance on the dashboard', async ({ page }) => {
    await page.goto('/login.html');
    await page.locator(`[data-quick-login="${studentEmail('STU-10A-05')}"]`).click();
    await page.waitForURL('**/dashboard/student.html');
    await expect(page.locator('#attendance-pct')).toContainText('60');
  });

  test('every other student is locked out — normal login shows the standard error', async ({ page }) => {
    await page.goto('/login.html');
    await page.fill('#email', studentEmail('STU-10A-01'));
    await page.fill('#password', PASSWORD);
    await page.click('#login-btn');
    await expect(page.locator('#login-error')).toContainText(/invalid email or password/i);
    await expect(page).toHaveURL(/login\.html/);
  });
});
