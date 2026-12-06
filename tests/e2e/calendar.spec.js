// @ts-check
const { test, expect } = require('@playwright/test');
const { USERS, DASHBOARDS, uiLogin } = require('../support/helpers');

test.describe('Academic calendar page', () => {
  for (const who of ['adminA', 'facultyA', 'studentA', 'parentA']) {
    test(`${who} sees the calendar with holidays, exams and school days`, async ({ page }) => {
      await uiLogin(page, USERS[who], DASHBOARDS[who]);
      await page.evaluate(() => { window.location.hash = '#/calendar'; });
      await expect(page.locator('#calendar')).toBeVisible();
      await page.locator('#cal-v-agenda').click();
      await expect(page.locator('#calendar-agenda')).toContainText('Diwali break');
      await expect(page.locator('#calendar-add')).toHaveCount(who === 'adminA' ? 1 : 0);
    });
  }

  test('year view and day details; admin adds then deletes an event', async ({ page }) => {
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.evaluate(() => { window.location.hash = '#/calendar'; });
    await page.locator('#cal-v-year').click();
    await expect(page.locator('#calendar-year')).toBeVisible();
    await page.locator('#calendar-year [data-date="2026-11-10"]').click();
    await expect(page.locator('#calendar-day')).toContainText('Diwali break');

    await page.locator('#cal-v-agenda').click();
    await page.locator('#calendar-add').click();
    await page.locator('#f-title').fill('E2E Open House');
    await page.locator('#f-type').selectOption('EVENT');
    await page.locator('#f-start_date').fill('2027-02-02');
    await page.locator('#f-end_date').fill('2027-02-02');
    await page.locator('#calendar-form-submit').click();
    await expect(page.locator('#calendar-agenda')).toContainText('E2E Open House');
    await page.locator('[aria-label="Delete E2E Open House"]').click();
    await page.getByRole('button', { name: 'Delete' }).last().click();
    await expect(page.locator('#calendar-agenda')).not.toContainText('E2E Open House');
  });

  test('dashboard shows the upcoming breaks card; calendar offers .ics export; CSV import card exists', async ({ page }) => {
    await uiLogin(page, USERS.studentA, DASHBOARDS.studentA);
    await expect(page.locator('#upcoming-breaks')).toBeVisible();
    await page.evaluate(() => { window.location.hash = '#/calendar'; });
    await expect(page.locator('#calendar-ics')).toHaveAttribute('href', /format=ics/);
  });

  test('admin: import card for the calendar CSV is on the Bulk Import page', async ({ page }) => {
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.click('#nav-import');
    await expect(page.locator('#csv-calendar-card')).toBeVisible();
  });
});
