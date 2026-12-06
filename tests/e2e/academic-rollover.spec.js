// @ts-check
/**
 * §2.4 Academic Year Rollover (runs last — it changes the active year):
 * create 2027-2028 & activate → 2026-2027 archived → clone classes → bulk-promote Student A
 * → Student A is in the new class and the 2026-2027 marks are intact (and read-only).
 */
const { test, expect } = require('@playwright/test');
const { USERS, IDS, DASHBOARDS, uiLogin, apiAs } = require('../support/helpers');

const NEW_YEAR = '2027-2028';

test.describe.serial('Academic year rollover', () => {
  let admin;
  test.beforeAll(async () => { admin = await apiAs(USERS.adminA); });
  test.afterAll(async () => {
    // Restore the seeded active year so the database stays usable for other runs.
    await admin.patch('/api/admin/academic-years.php', { id: IDS.yearA, action: 'activate' });
    await admin.dispose();
  });

  test('create & activate 2027-2028 → 2026-2027 becomes inactive', async ({ page }) => {
    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.click('#nav-academic-years');
    await expect(page.locator('#years-table')).toBeVisible();

    const existing = page.locator(`#years-table tr[data-year="${NEW_YEAR}"]`);
    if (await existing.count()) {
      // Re-run against a persistent STG DB: the year already exists, just activate it.
      const btn = existing.locator('[data-action="activate"]');
      if (await btn.count()) { await btn.click(); await page.click('#confirm-ok'); }
    } else {
      await page.click('#ay-new-btn');
      await page.fill('#f-name', NEW_YEAR);
      await page.fill('#f-start_date', '2027-06-01');
      await page.fill('#f-end_date', '2028-03-31');
      await expect(page.locator('#f-activate')).toBeChecked();
      await page.click('#year-form-submit');
    }

    await expect(page.locator(`#years-table tr[data-year="${NEW_YEAR}"] [data-status="active"]`)).toBeVisible();
    await expect(page.locator('#years-table tr[data-year="2026-2027"] [data-status="inactive"]')).toBeVisible();

    const years = (await admin.get('/api/admin/academic-years.php')).body.data.items;
    expect(years.find((y) => y.name === '2026-2027').is_active).toBe(false);
    expect(years.find((y) => y.name === NEW_YEAR).is_active).toBe(true);
    expect(years.filter((y) => y.is_active)).toHaveLength(1);
  });

  test('clone classes from 2026-2027 and bulk-promote Student A', async ({ page }) => {
    const years = (await admin.get('/api/admin/academic-years.php')).body.data.items;
    const newYear = years.find((y) => y.name === NEW_YEAR);

    await uiLogin(page, USERS.adminA, DASHBOARDS.adminA);
    await page.click('#nav-academic-years');
    await expect(page.locator('#rollover-wizard')).toBeVisible();
    await page.selectOption('#clone-source', IDS.yearA);
    await page.selectOption('#clone-target', newYear.id);
    await page.click('#clone-btn');
    await expect(page.locator('.toast, [role="status"]').filter({ hasText: /cloned/i }).first()).toBeVisible();

    const all = (await admin.get('/api/admin/classes.php', { academic_year_id: 'all' })).body.data.items;
    const newMath = all.find((c) => c.academic_year_id === newYear.id && c.name === 'Grade 10 - A' && /Math/i.test(c.subject_name));
    expect(newMath, 'math class cloned into the new year').toBeTruthy();
    expect(all.filter((c) => c.academic_year_id === newYear.id).length).toBeGreaterThanOrEqual(2);
    // Sections come along (class teacher, home room, stream) and cloned classes stay in them.
    const secs = (await admin.get('/api/admin/sections.php', { academic_year_id: newYear.id })).body.data.items;
    expect(secs.map((x) => x.label)).toEqual(expect.arrayContaining(['10-A', '11-B', '12-C']));
    expect(secs.find((x) => x.label === '11-B')).toMatchObject({ stream_name: 'Science', home_room: 'Class 11B', class_count: 6 });

    await expect(page.locator(`#promote-to option[value="${newMath.id}"]`)).toHaveCount(1);
    await page.selectOption('#promote-from', IDS.mathClassA);
    await expect(page.locator(`#promote-students input[name="promote-student"][value="${IDS.studentA}"]`)).toBeVisible();
    await page.selectOption('#promote-to', newMath.id);
    await page.check(`#promote-students input[name="promote-student"][value="${IDS.studentA}"]`);
    await page.click('#promote-btn');
    await expect(page.locator('.toast, [role="status"]').filter({ hasText: /promoted/i }).first()).toBeVisible();

    const enrolled = (await admin.get('/api/admin/enrollments.php', { class_id: newMath.id })).body.data.items;
    expect(enrolled.map((s) => s.student_id)).toContain(IDS.studentA);
    // Old enrollment is kept as history.
    const old = (await admin.get('/api/admin/enrollments.php', { class_id: IDS.mathClassA })).body.data.items;
    expect(old.map((s) => s.student_id)).toContain(IDS.studentA);
  });

  test('2026-2027 marks remain intact and visible; the archived year is read-only', async () => {
    const student = await apiAs(USERS.studentA);
    const d = (await student.get('/api/student/overview.php')).body.data;
    expect(d.academic_year.name).toBe(NEW_YEAR);
    const unit = d.results.find((r) => r.exam_id === IDS.unitTestExam);
    expect(unit.marks_obtained).toBe(42);
    expect(unit.academic_year_name).toBe('2026-2027');
    expect(unit.year_is_active).toBe(false);
    await student.dispose();

    // Unit Test 1 belongs to the Physics class taught by faculty2.a.
    const faculty = await apiAs(USERS.faculty2A);
    const write = await faculty.post('/api/faculty/marks.php', { exam_id: IDS.unitTestExam, marks: [{ student_id: IDS.studentA, marks_obtained: 10 }] });
    expect(write.status).toBe(403);
    expect(write.body.error.code).toBe('YEAR_READ_ONLY');
    const roster = await faculty.get('/api/faculty/marks.php', { exam_id: IDS.unitTestExam });
    expect(roster.body.data.exam.read_only).toBe(true);
    expect(roster.body.data.students.find((s) => s.student_id === IDS.studentA).marks_obtained).toBe(42);
    await faculty.dispose();
  });

  test('copy the academic calendar into the new year (shifted by a year, idempotent)', async () => {
    const years = (await admin.get('/api/admin/academic-years.php')).body.data.items;
    const newYear = years.find((y) => y.name === NEW_YEAR);
    const r = await admin.patch('/api/admin/academic-years.php', { id: newYear.id, action: 'copy_calendar', source_year_id: IDS.yearA });
    expect(r.status).toBe(200);
    expect(r.body.data.copied).toBeGreaterThan(5);
    const items = (await admin.get('/api/admin/calendar.php', { academic_year_id: newYear.id })).body.data.items;
    const diwali = items.find((e) => e.title === 'Diwali break');
    expect(diwali.start_date).toBe('2027-11-08');
    expect(items.every((e) => e.start_date >= '2027-06-01' && e.end_date <= '2028-03-31')).toBe(true);
    const again = await admin.patch('/api/admin/academic-years.php', { id: newYear.id, action: 'copy_calendar', source_year_id: IDS.yearA });
    expect(again.body.data.copied).toBe(0);
  });
});
