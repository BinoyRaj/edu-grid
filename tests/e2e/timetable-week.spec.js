// @ts-check
/** Weekly timetable grid: days × periods, week navigation, calendar overlay (clock is frozen for determinism). */
const { test, expect } = require('@playwright/test');
const { USERS, DASHBOARDS, uiLogin } = require('../support/helpers');

const open = async (page, user, dash, when) => {
  await page.clock.install({ time: new Date(when) });
  await uiLogin(page, user, dash);
  await page.click('#nav-timetable');
  await expect(page.locator('#week-timetable-table')).toBeVisible();
};

test.describe('Weekly timetable grid', () => {
  test('student: periods across, days across, classes in cells', async ({ page }) => {
    await open(page, USERS.studentA, DASHBOARDS.studentA, '2026-10-05T10:00:00');
    await expect(page.locator('#week-timetable-label')).toContainText(/5 – (9|10) Oct 2026/);
    await expect(page.locator('#week-timetable-table tbody tr').first().locator('th')).toContainText('Period 1');
    await expect(page.locator('thead th[data-day="MONDAY"]')).toBeVisible();
    await expect(page.locator('thead th[data-day="FRIDAY"]')).toBeVisible();
    await expect(page.locator('#section-timetable')).toContainText(/Mathematics|Physics/);
  });

  test('week navigation: next, previous and "This week"', async ({ page }) => {
    await open(page, USERS.studentA, DASHBOARDS.studentA, '2026-10-05T10:00:00');
    await page.click('#week-timetable-next');
    await expect(page.locator('#week-timetable-label')).toContainText(/12 – (16|17) Oct 2026/);
    await page.click('#week-timetable-next');
    await page.click('#week-timetable-prev');
    await expect(page.locator('#week-timetable-label')).toContainText(/12 – (16|17) Oct 2026/);
    await page.click('#week-timetable-today');
    await expect(page.locator('#week-timetable-label')).toContainText(/5 – (9|10) Oct 2026/);
  });

  test('calendar overlay: the Diwali break week shows closed days, a normal week does not', async ({ page }) => {
    await open(page, USERS.studentA, DASHBOARDS.studentA, '2026-11-09T10:00:00');
    await expect(page.locator('td[data-closed-cell][data-day="TUESDAY"]')).toContainText('Diwali break');
    await expect(page.locator('th[data-closed="true"]')).toHaveCount(4);   // Mon–Thu (break runs 8–12 Nov); Friday is a school day
    await page.click('#week-timetable-prev');
    await expect(page.locator('th[data-closed="true"][data-day="TUESDAY"]')).toHaveCount(0);
  });

  test('"By day" keeps the classic cards; faculty and parent get the grid too', async ({ page }) => {
    await open(page, USERS.studentA, DASHBOARDS.studentA, '2026-10-05T10:00:00');
    await page.click('#tt-v-day');
    await expect(page.locator('#timetable')).toBeVisible();
    await page.click('#tt-v-week');
    await expect(page.locator('#week-timetable-table')).toBeVisible();
  });

  for (const [who, key] of [['faculty', 'facultyA'], ['parent', 'parentA']]) {
    test(`${who} sees the weekly grid`, async ({ page }) => {
      await open(page, USERS[key], DASHBOARDS[key], '2026-10-05T10:00:00');
      await expect(page.locator('#week-timetable-label')).toContainText('Oct 2026');
    });
  }
});

test.describe('One-subject teachers: subject is not repeated', () => {
  const { GWH } = require('../support/gwh');
  const asTeacher = async (page, id) => {
    await page.clock.install({ time: new Date('2026-10-05T10:00:00') });
    await uiLogin(page, GWH.teachers[id], '/dashboard/faculty.html');
    await page.click('#nav-timetable');
    await expect(page.locator('#week-timetable-table')).toBeVisible();
  };

  test('TCH-01 (Mathematics only): cells show the class, not the subject, in grid and by-day views', async ({ page }) => {
    await asTeacher(page, 'TCH-01');
    const cells = page.locator('#week-timetable-table tbody td');
    await expect(cells.filter({ hasText: /Class 10A/ }).first()).toBeVisible();
    await expect(page.locator('#week-timetable-table')).not.toContainText('Mathematics');
    await page.click('#tt-v-day');
    await expect(page.locator('#timetable')).not.toContainText('Mathematics');
    await page.click('#nav-overview');
    await expect(page.locator('#my-classes')).not.toContainText('Mathematics');
  });

  test('TCH-05 (English + Economics): subjects are still shown', async ({ page }) => {
    await asTeacher(page, 'TCH-05');
    await expect(page.locator('#week-timetable-table')).toContainText(/English|Economics/);
  });
});
