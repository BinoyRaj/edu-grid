// @ts-check
/** §2.4 Bulk CSV import: students + parents, must_change_password, all-or-nothing validation. */
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { USERS, IDS, uniq, apiAs } = require('../support/helpers');

const template = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'sample-students.csv'), 'utf8');

test.describe('Bulk CSV import', () => {
  let admin; let deptId;
  test.beforeAll(async () => {
    admin = await apiAs(USERS.adminA);
    deptId = (await admin.get('/api/admin/departments.php')).body.data.items[0].id;
  });
  test.afterAll(async () => { await admin.dispose(); });

  test('valid student+parent CSV creates linked users that must change password', async () => {
    const run = uniq();
    const csv = template.replaceAll('{{RUN}}', run);
    const r = await admin.multipart('/api/admin/import-csv.php', {
      type: 'students', department_id: deptId,
      file: { name: 'students.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data.students_created).toBe(3);
    expect(r.body.data.parents_created).toBe(2); // Amit Sen is shared by two siblings

    const riya = (await admin.get('/api/admin/users.php', { role: 'STUDENT', q: `riya.sen.${run}` })).body.data.items[0];
    expect(riya.must_change_password).toBe(true);
    expect(riya.student_profile.enrollment_number).toBe(`CSV-${run}-001`);
    expect(riya.student_profile.parent_name).toBe('Amit Sen');

    const amit = (await admin.get('/api/admin/users.php', { role: 'PARENT', q: `amit.sen.${run}` })).body.data.items[0];
    expect(amit.must_change_password).toBe(true);
    expect(amit.parent_profile.children.map((c) => c.name).sort()).toEqual(['Kabir Sen', 'Riya Sen']);
  });

  test('invalid rows reject the whole file with row-level errors (nothing created)', async () => {
    const run = uniq();
    const csv = [
      'student_name,email,enrollment_number,parent_email,parent_name,phone',
      `Good Row,good.${run}@edugrid.test,BAD-${run}-1,,,`,
      `,missing.name.${run}@edugrid.test,BAD-${run}-2,,,`,
      `Bad Email,not-an-email,BAD-${run}-3,,,`,
      `Dup Enrollment,dup.${run}@edugrid.test,BAD-${run}-1,,,`,
    ].join('\n');
    const r = await admin.post('/api/admin/import-csv.php', { type: 'students', department_id: deptId, csv_text: csv });
    expect(r.status).toBe(400);
    expect(Object.keys(r.body.error.details).length).toBeGreaterThanOrEqual(3);
    expect((await admin.get('/api/admin/users.php', { q: `good.${run}` })).body.data.items).toHaveLength(0);
  });

  test('re-importing an existing student email is rejected', async () => {
    const csv = `student_name,email,enrollment_number,parent_email,parent_name,phone\nAarav Again,${USERS.studentA},DUP-${uniq()},,,\n`;
    const r = await admin.post('/api/admin/import-csv.php', { type: 'students', department_id: deptId, csv_text: csv });
    expect([400, 409]).toContain(r.status);
  });

  test('missing required headers → 400', async () => {
    const r = await admin.post('/api/admin/import-csv.php', { type: 'students', department_id: deptId, csv_text: 'name,mail\nA,b@c.d\n' });
    expect(r.status).toBe(400);
  });

  test('timetable CSV imports slots for an active-year class', async () => {
    const cls = { id: IDS.mathClassA }; // a fixed class — "the first class in the list" changes as the school grows
    const csv = `class_id,day_of_week,start_time,end_time,room\n${cls.id},SATURDAY,11:00,11:45,E2E-1\n`;
    const r = await admin.post('/api/admin/import-csv.php', { type: 'timetable', csv_text: csv });
    expect(r.status).toBe(201);
    expect(r.body.data.created).toBe(1);
    const bad = await admin.post('/api/admin/import-csv.php', { type: 'timetable', csv_text: `class_id,day_of_week,start_time,end_time,room\n${cls.id},FUNDAY,11:00,10:00,X\n` });
    expect(bad.status).toBe(400);
  });
});
