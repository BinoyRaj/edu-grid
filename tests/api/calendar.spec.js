// @ts-check
/** Academic calendar: events CRUD, merged feed per role, tenant isolation, attendance closure guard. */
const { test, expect } = require('@playwright/test');
const { USERS, IDS, apiAs } = require('../support/helpers');

test.describe.configure({ mode: 'serial' });

test.describe('Academic calendar', () => {
  let admin, adminB, faculty, student, parent;
  const made = [];
  test.beforeAll(async () => {
    [admin, adminB, faculty, student, parent] = await Promise.all([USERS.adminA, USERS.adminB, USERS.facultyA, USERS.studentA, USERS.parentA].map((u) => apiAs(u)));
  });
  test.afterAll(async () => {
    for (const id of made) await admin.del('/api/admin/calendar.php', { id }).catch(() => {});
    await Promise.all([admin, adminB, faculty, student, parent].map((c) => c.dispose()));
  });

  const feed = async (c, q = {}) => (await c.get('/api/common/calendar.php', q)).body.data;

  test('seeded school calendar is visible to every role incl. parent', async () => {
    for (const c of [admin, faculty, student, parent]) {
      const d = await feed(c);
      expect(d.events.map((e) => e.title)).toEqual(expect.arrayContaining(['Diwali break', 'Mid-Term Examinations', 'Grade 12 Farewell']));
    }
  });

  test('working week: Sundays and alternate Saturdays are off, other weekdays are not', async () => {
    const d = await feed(admin, { from: '2026-06-01', to: '2026-06-30' });
    const off = Object.fromEntries(d.off_days.map((o) => [o.date, o.reason]));
    expect(off['2026-06-07']).toBe('Sunday');
    expect(off['2026-06-06']).toBe('Saturday off');   // anchor
    expect(off['2026-06-13']).toBeUndefined();         // alternate Saturday works
    expect(off['2026-06-20']).toBe('Saturday off');
    expect(off['2026-06-10']).toBeUndefined();         // Wednesday
  });

  test('holidays and vacations are off; a special working day overrides the weekend', async () => {
    const d = await feed(admin, { from: '2026-11-01', to: '2026-11-30' });
    const off = Object.fromEntries(d.off_days.map((o) => [o.date, o.reason]));
    expect(off['2026-11-10']).toBe('Diwali break');
    expect(off['2026-11-14']).toBeUndefined();         // Saturday, but a make-up working day
  });

  test('birthdays and role-scoped exams appear in the feed', async () => {
    const a = await feed(admin);
    expect(a.birthdays.length).toBeGreaterThan(0);
    expect(a.birthdays[0]).toEqual(expect.objectContaining({ name: expect.any(String), role: expect.any(String) }));
    const s = await feed(student);
    const p = await feed(parent);
    expect(s.exams.length).toBeLessThanOrEqual(a.exams.length);
    expect(p.exams.length).toBeLessThanOrEqual(a.exams.length);
  });

  test('only admins write; validation and CRUD', async () => {
    const body = { title: 'Founders Day', type: 'EVENT', start_date: '2026-09-02', end_date: '2026-09-02' };
    expect((await faculty.post('/api/admin/calendar.php', body)).status).toBe(403);
    expect((await admin.post('/api/admin/calendar.php', { ...body, end_date: '2026-09-01' })).status).toBe(400);
    expect((await admin.post('/api/admin/calendar.php', { ...body, start_date: '2030-01-01', end_date: '2030-01-01' })).status).toBe(400);
    expect((await admin.post('/api/admin/calendar.php', { ...body, type: 'PARTY' })).status).toBe(400);
    const c = await admin.post('/api/admin/calendar.php', body);
    expect(c.status).toBe(201);
    made.push(c.body.data.id);
    expect((await admin.post('/api/admin/calendar.php', body)).status).toBe(409);
    expect((await admin.patch(`/api/admin/calendar.php?id=${c.body.data.id}`, { ...body, title: 'Founders Day 2' })).status).toBe(200);
    expect((await admin.get('/api/admin/calendar.php')).body.data.items.some((e) => e.title === 'Founders Day 2')).toBe(true);
  });

  test('tenant isolation: School B sees none of School A and cannot touch its events', async () => {
    const d = await feed(adminB);
    expect(d.events.map((e) => e.title)).not.toContain('Diwali break');
    const id = made[0];
    expect((await adminB.del('/api/admin/calendar.php', { id })).status).toBe(404);
  });

  test('attendance is blocked on a holiday unless classes are held', async () => {
    const day = '2026-08-15';   // seeded holiday (Independence Day), already in the past so the future-date rule doesn't interfere
    const rec = { class_id: IDS.mathClassA, date: day, records: [{ student_id: IDS.studentA, status: 'PRESENT' }] };
    const blocked = await faculty.post('/api/faculty/attendance.php', rec);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('SCHOOL_CLOSED');
    const sp = await admin.post('/api/admin/calendar.php', { title: 'Extra class day', type: 'SPECIAL_WORKING_DAY', start_date: day, end_date: day });
    made.push(sp.body.data.id);
    const ok = await faculty.post('/api/faculty/attendance.php', rec);
    expect(ok.status).toBe(200);
  });

  test('calendar settings round-trip', async () => {
    const r = await admin.post('/api/admin/calendar.php?settings=1', { saturday_rule: 'ALTERNATE', first_off_saturday: '2026-06-06', block_attendance_when_closed: false });
    expect(r.status).toBe(200);
    expect((await admin.post('/api/admin/calendar.php?settings=1', { saturday_rule: 'ALTERNATE', first_off_saturday: '2026-06-08' })).status).toBe(400);
  });

  test('creating an exam on a closed day returns a soft warning (still created)', async () => {
    const r = await admin.post('/api/admin/exams.php', { class_id: IDS.mathClassA, name: 'Cal warn test', exam_date: '2026-12-25', max_marks: 10 });
    expect(r.status).toBe(201);
    expect(r.body.data.warnings.join(' ')).toMatch(/not a school day/i);
    const ok = await admin.post('/api/admin/exams.php', { class_id: IDS.mathClassA, name: 'Cal ok test', exam_date: '2027-01-12', max_marks: 10 });
    expect(ok.body.data.warnings).toEqual([]);
    for (const x of [r, ok]) await admin.del('/api/admin/exams.php', { id: x.body.data.exam.id });
  });

  test('posting an event can also publish a notice', async () => {
    const r = await admin.post('/api/admin/calendar.php', { title: 'Cal notice test', type: 'EVENT', start_date: '2027-01-20', end_date: '2027-01-20', post_notice: true });
    expect(r.status).toBe(201);
    made.push(r.body.data.id);
    expect(r.body.data.notice_posted).toBe(true);
    const n = (await student.get('/api/common/notices.php')).body.data.items;
    expect(n.some((x) => x.title === 'Cal notice test')).toBe(true);
  });

  test('CSV import: valid rows, idempotent re-import, bad rows abort everything', async () => {
    const csv = 'title,type,start_date,end_date,department_code,description,classes_held\nCsv Fair,EVENT,2027-01-15,2027-01-15,,Fair,\nCsv Grade Trip,EVENT,2027-01-18,2027-01-18,STD10,,\n';
    const r = await admin.post('/api/admin/import-csv.php', { type: 'calendar', csv_text: csv });
    expect(r.status).toBe(201);
    expect(r.body.data.created).toBe(2);
    const again = await admin.post('/api/admin/import-csv.php', { type: 'calendar', csv_text: csv });
    expect(again.body.data).toEqual(expect.objectContaining({ created: 0, skipped: 2 }));
    const bad = await admin.post('/api/admin/import-csv.php', { type: 'calendar', csv_text: 'title,type,start_date,end_date\nOK,EVENT,2027-01-19,2027-01-19\nBad,PARTY,2027-01-19,2027-01-19\n' });
    expect(bad.status).toBe(400);
    const items = (await admin.get('/api/admin/calendar.php')).body.data.items;
    expect(items.some((e) => e.title === 'OK')).toBe(false);
    for (const e of items.filter((e) => ['Csv Fair', 'Csv Grade Trip'].includes(e.title))) await admin.del('/api/admin/calendar.php', { id: e.id });
    expect((await faculty.post('/api/admin/import-csv.php', { type: 'calendar', csv_text: csv })).status).toBe(403);
  });

  test('.ics export downloads for any role and only contains its own institution', async () => {
    const r = await parent.get('/api/common/calendar.php', { format: 'ics' });
    expect(r.status).toBe(200);
    expect(r.res.headers()['content-type']).toContain('text/calendar');
    const txt = await r.res.text();
    expect(txt).toContain('BEGIN:VCALENDAR');
    expect(txt).toContain('SUMMARY:Diwali break');
    expect(txt).toContain('DTSTART;VALUE=DATE:20261108');
    const b = await (await adminB.get('/api/common/calendar.php', { format: 'ics' })).res.text();
    expect(b).not.toContain('Diwali break');
  });
});
