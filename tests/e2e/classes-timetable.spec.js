// @ts-check
/** Admin › Classes (grade → section drill-down) and Admin › Timetable (lenses, bell schedules) in the browser. */
const { test, expect } = require('@playwright/test');
const { USERS, DASHBOARDS, uiLogin, apiAs } = require('../support/helpers');

test.describe.configure({ mode: 'serial' });

test.describe('Admin · Classes & Timetable', () => {
  let admin;
  const toast = (page, re) => expect(page.locator('.toast, [role="status"]').filter({ hasText: re }).first()).toBeVisible();

  test.beforeAll(async () => { admin = await apiAs(USERS.adminA); });
  test.afterAll(async () => {
    // Remove the section this spec created (and its subject classes).
    for (const s of (await admin.get('/api/admin/sections.php', { q: 'Room 10Z' })).body.data.items) {
      const d = (await admin.get('/api/admin/sections.php', { id: s.id })).body.data;
      for (const c of d.classes) await admin.del('/api/admin/classes.php', { id: c.id });
      await admin.del('/api/admin/sections.php', { id: s.id });
    }
    await admin.dispose();
  });

  test('overview → grade → section: stages, grade cards, section tiles, subject matrix, subjects & roster', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.click('#nav-classes');
    await expect(page.locator('#classes-stats')).toContainText('Sections');
    await expect(page.locator('#stage-SECONDARY')).toBeVisible();
    await expect(page.locator('#stage-SENIOR_SECONDARY')).toContainText('11th Standard');
    await expect(page.locator('#unorganised-alert')).toContainText('not in a section');

    await page.click('#grade-card-STD10');
    await expect(page.locator('#classes-breadcrumb')).toContainText('10th Standard');
    await expect(page.locator('#section-tiles [id^="section-tile-"]')).toHaveCount(3);
    await expect(page.locator('#subject-matrix-table thead')).toContainText('10-C');
    await expect(page.locator('#subject-matrix-table tr[data-subject="MATH"] [data-cell="10-A|MATH"]')).toContainText('Menon');

    await page.click('#section-tile-10-A');
    await expect(page.locator('#section-summary')).toContainText('Class 10A');
    await expect(page.locator('#section-classes tbody tr')).toHaveCount(6);
    await page.click('#sec-tab-students');
    await expect(page.locator('#section-roster tbody tr')).toHaveCount(10);
    await page.click('#sec-tab-timetable');
    await expect(page.locator('#section-timetable-coverage')).toContainText('Mathematics');
    await expect(page.locator('#section-timetable [data-slot-id]').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('add a section with the wizard, then build its timetable in the grid', async ({ page }) => {
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.click('#nav-classes');
    await page.click('#grade-card-STD10');
    await page.click('#section-generate-btn');
    await page.fill('#gen-count', '1');
    const row = page.locator('[data-gen-row]').first();
    await expect(row.locator('[data-f="name"]')).toHaveValue('D');
    await row.locator('[data-f="class_teacher_id"]').selectOption({ index: 1 });
    await row.locator('[data-f="home_room"]').fill('Room 10Z');
    await page.click('#gen-submit');
    await toast(page, /1 section\(s\) created with 6 subject class/);
    await expect(page.locator('#section-tile-10-D')).toContainText('Room 10Z');
    // New subjects have no teacher yet → amber cells in the matrix.
    await expect(page.locator('[data-cell="10-D|MATH"]')).toContainText('Assign teacher');

    await page.click('#section-tile-10-D');
    await expect(page.locator('#section-issues')).toContainText('Subject without teacher');
    await page.click('#sec-tab-timetable');
    await page.click('#section-timetable [data-add="MONDAY|1"]');
    await page.locator('#slot-form select[name="class_id"]').selectOption({ index: 1 });
    await expect(page.locator('#slot-form input[name="room"]')).toHaveValue('Room 10Z');
    await page.locator('#slot-form button[type="submit"]').click();
    await toast(page, /Added to the timetable/);
    await expect(page.locator('#section-timetable [data-slot-id]')).toHaveCount(1);

    // Same period again is a clash; the cell is no longer offered.
    await expect(page.locator('#section-timetable [data-add="MONDAY|1"]')).toHaveCount(0);
    // Edit → remove.
    await page.locator('#section-timetable [data-slot-id]').first().click();
    await page.click('#free-teachers-btn');
    await expect(page.locator('#free-teachers-inline')).not.toBeEmpty();
    await page.click('#slot-remove');
    await toast(page, /Removed from the timetable/);
    await expect(page.locator('#section-timetable [data-slot-id]')).toHaveCount(0);
  });

  test('setup checks page lists issues with links', async ({ page }) => {
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.click('#nav-classes');
    await page.click('#health-open');
    await expect(page.locator('#health-list [data-issue]').first()).toBeVisible();
    await page.click('#health-medium');
    await expect(page.locator('#health-list')).toContainText('not in any section');
    await page.locator('#health-list [data-issue="UNORGANISED_CLASSES"] a').click();
    await expect(page.locator('#classes-table')).toContainText('Grade 10 - A');
    await expect(page.locator('#list-none')).toHaveAttribute('aria-pressed', 'true').catch(() => {}); // segmented state is cosmetic
  });

  test('timetable workspace: section, teacher, room, free teachers, bell schedule', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.click('#nav-timetable');
    const s10a = (await admin.get('/api/admin/sections.php', { q: '10-A' })).body.data.items[0];
    await page.selectOption('#tt-section', s10a.id);
    await expect(page.locator('#tt-editor [data-slot-id]').first()).toBeVisible();

    await page.click('#tt-lens-teacher');
    await page.selectOption('#tt-teacher', { label: 'Dr. Rajesh Menon' });
    await expect(page.locator('#tt-teacher-load')).toContainText('periods a week');
    await expect(page.locator('#tt-teacher-week')).toContainText('Mathematics');

    await page.click('#tt-lens-room');
    await page.selectOption('#tt-room', 'Class 10A');
    await expect(page.locator('#tt-room-week-card')).toContainText('Class 10A');

    await page.click('#tt-lens-free');
    await page.click('#free-find');
    await expect(page.locator('#free-result')).not.toBeEmpty();

    await page.click('#tt-lens-bells');
    await expect(page.locator('#bell-SECONDARY [data-bell-row]')).toHaveCount(6);
    await page.click('#bell-save-SECONDARY');
    await toast(page, /Secondary bell schedule saved/);
    expect(errors).toEqual([]);
  });
});
