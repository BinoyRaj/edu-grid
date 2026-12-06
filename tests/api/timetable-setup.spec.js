// @ts-check
/** Bell schedules, subject templates, bulk section setup, timetable clash checks, copy, free teachers, setup checks, CSV. */
const { test, expect } = require('@playwright/test');
const { USERS, apiAs } = require('../support/helpers');

test.describe.configure({ mode: 'serial' });

test.describe('Timetable setup & bulk tools', () => {
  let admin, adminB;
  let g10, s10a, menon, rahul, created = [];
  const sec = async (q) => (await admin.get('/api/admin/sections.php', { q })).body.data.items[0];

  test.beforeAll(async () => {
    [admin, adminB] = await Promise.all([USERS.adminA, USERS.adminB].map((u) => apiAs(u)));
    g10 = (await admin.get('/api/admin/departments.php', { kind: 'GRADE' })).body.data.items.find((g) => g.code === 'STD10');
    s10a = await sec('10-A');
    menon = s10a.class_teacher_id;
    const fac = (await admin.get('/api/admin/users.php', { role: 'FACULTY', limit: 100 })).body.data.items;
    rahul = fac.find((u) => u.email === 'faculty.a@edugrid.test').faculty_profile.id;
  });
  test.afterAll(async () => {
    // Remove everything these tests created so later specs see the seed as it was.
    for (const id of created) {
      const d = (await admin.get('/api/admin/sections.php', { id })).body?.data;
      for (const c of d?.classes || []) await admin.del('/api/admin/classes.php', { id: c.id });
      await admin.del('/api/admin/sections.php', { id });
    }
    await admin.post('/api/admin/timetable-setup.php', { stage: 'PRIMARY', periods: [] });
    await admin.post('/api/admin/timetable-setup.php', { settings: { max_teacher_periods: 30, include_saturday: false } });
    await Promise.all([admin, adminB].map((c) => c.dispose()));
  });

  test('bell schedule: seeded stages, derived fallback, validation, replace', async () => {
    const d = (await admin.get('/api/admin/timetable-setup.php')).body.data;
    const secondary = d.stages.find((s) => s.stage === 'SECONDARY');
    expect(secondary).toMatchObject({ derived: false, label: 'Secondary' });
    expect(secondary.periods.map((p) => p.start_time)).toEqual(['08:30', '09:20', '10:30', '11:20', '13:00', '13:50']);
    expect(d.stages.find((s) => s.stage === 'PRE_PRIMARY')).toMatchObject({ derived: true, periods: [] });
    expect(d.settings).toEqual({ max_teacher_periods: 30, include_saturday: false });

    const overlap = await admin.post('/api/admin/timetable-setup.php', { stage: 'PRIMARY', periods: [{ start_time: '08:30', end_time: '09:15' }, { start_time: '09:00', end_time: '09:40' }] });
    expect(overlap.status).toBe(400);
    expect(Object.values(overlap.body.error.details).join()).toMatch(/starts before period 1 ends/);
    const ok = await admin.post('/api/admin/timetable-setup.php', { stage: 'PRIMARY', periods: [{ start_time: '08:30', end_time: '09:15' }, { start_time: '09:15', end_time: '10:00', label: 'Maths hour' }] });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ derived: false, periods: [{ period_no: 1 }, { period_no: 2, label: 'Maths hour' }] });

    const set = await admin.post('/api/admin/timetable-setup.php', { settings: { max_teacher_periods: 24, include_saturday: true } });
    expect(set.body.data.settings).toEqual({ max_teacher_periods: 24, include_saturday: true });
    expect((await adminB.get('/api/admin/timetable-setup.php')).body.data.settings.max_teacher_periods).toBe(30); // per school
  });

  test('subject templates: list, add, duplicate, update', async () => {
    const items = (await admin.get('/api/admin/grade-subjects.php', { department_id: g10.id })).body.data.items;
    expect(items.map((i) => i.subject_code).sort()).toEqual(['CHEM', 'CS', 'ECON', 'ENG', 'MATH', 'PHY']);
    const math = items.find((i) => i.subject_code === 'MATH');
    expect((await admin.post('/api/admin/grade-subjects.php', { department_id: g10.id, subject_id: math.subject_id, periods_per_week: 4 })).status).toBe(409);
    expect((await admin.patch('/api/admin/grade-subjects.php', { id: math.id, periods_per_week: 4 })).body.data.periods_per_week).toBe(4);
    await admin.patch('/api/admin/grade-subjects.php', { id: math.id, periods_per_week: 3 });
    expect((await adminB.get('/api/admin/grade-subjects.php', { department_id: g10.id })).status).toBe(404);
  });

  test('add several sections at once, with template subjects; all-or-nothing validation', async () => {
    const dupRoom = await admin.post('/api/admin/sections.php', { action: 'generate', department_id: g10.id, sections: [
      { name: 'F', class_teacher_id: rahul, home_room: 'Room 10F' }, { name: 'G', class_teacher_id: rahul, home_room: 'room 10f' }] });
    expect(dupRoom.status).toBe(400);
    expect((await admin.get('/api/admin/sections.php', { department_id: g10.id })).body.data.items).toHaveLength(3); // nothing created

    const r = await admin.post('/api/admin/sections.php', { action: 'generate', department_id: g10.id, sections: [
      { name: 'F', class_teacher_id: rahul, home_room: 'Room 10F' }, { name: 'G', class_teacher_id: rahul, home_room: 'Room 10G' }] });
    expect(r.status).toBe(201);
    created.push(...r.body.data.sections.map((x) => x.id));
    expect(r.body.data.sections.map((x) => x.label)).toEqual(['10-F', '10-G']);
    expect(r.body.data.classes).toBe(12);
    expect(r.body.data.warnings.join()).toMatch(/also class teacher of/);   // Rahul is class teacher of both
    const f = (await admin.get('/api/admin/sections.php', { id: r.body.data.sections[0].id })).body.data;
    expect(f.section.issues).toEqual(expect.arrayContaining(['SUBJECT_WITHOUT_TEACHER', 'SUBJECT_NOT_SCHEDULED']));
    expect((await admin.post('/api/admin/sections.php', { action: 'apply_template', id: f.section.id })).body.data.created).toBe(0);
  });

  test('copy a timetable into another section; clashes are skipped', async () => {
    const f = await sec('10-F');
    const r = await admin.post('/api/admin/schedules.php', { action: 'copy', from_section_id: s10a.id, to_section_id: f.id });
    expect(r.status).toBe(200);
    expect(r.body.data.copied).toBe(s10a.slot_count);       // 10-F's classes have no teachers yet → nothing clashes
    const slots = (await admin.get('/api/admin/schedules.php', { section_id: f.id })).body.data.items;
    expect(new Set(slots.map((x) => x.room))).toEqual(new Set(['Room 10F']));
    const again = await admin.post('/api/admin/schedules.php', { action: 'copy', from_section_id: s10a.id, to_section_id: f.id });
    expect(again.body.data.copied).toBe(0);                  // every period is now taken in 10-F
    expect(again.body.data.skipped[0]).toMatch(/already (has|used by)/);
  });

  test('slot clash checks: teacher, room, section; move and edit a slot', async () => {
    const g = await sec('10-G');
    const gd = (await admin.get('/api/admin/sections.php', { id: g.id })).body.data;
    const maths = gd.classes.find((c) => c.subject_code === 'MATH');
    const chem = gd.classes.find((c) => c.subject_code === 'CHEM');
    // 10-A has Maths in Class 10A on Monday 08:30.
    const room = await admin.post('/api/admin/schedules.php', { class_id: maths.id, day_of_week: 'MONDAY', start_time: '08:30', end_time: '09:20', room: 'Class 10A' });
    expect(room.status).toBe(409);
    expect(room.body.error.message).toMatch(/Class 10A is already used by/);
    const ok = await admin.post('/api/admin/schedules.php', { class_id: maths.id, day_of_week: 'MONDAY', start_time: '08:30', end_time: '09:20' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.schedule.room).toBe('Room 10G');       // defaults to the home room
    const same = await admin.post('/api/admin/schedules.php', { class_id: chem.id, day_of_week: 'MONDAY', start_time: '08:30', end_time: '09:20' });
    expect(same.status).toBe(409);
    expect(same.body.error.message).toMatch(/already has Mathematics/);
    // Give 10-G Maths to Dr. Menon → clashes with his 10-A Maths at that slot.
    const busy = await admin.patch('/api/admin/classes.php', { id: maths.id, faculty_id: menon });
    expect(busy.status).toBe(409);
    expect(busy.body.error.message).toMatch(/Teacher is already teaching/);
    // Move the slot to Monday 09:20 (Menon free there? 10-A has Chemistry) and switch it to Chemistry.
    const moved = await admin.patch('/api/admin/schedules.php', { id: ok.body.data.schedule.id, start_time: '09:20', end_time: '10:10', class_id: chem.id });
    expect(moved.status).toBe(200);
    expect(moved.body.data.schedule).toMatchObject({ start_time: '09:20', class_id: chem.id, room: 'Room 10G' });
    const other = (await admin.get('/api/admin/sections.php', { q: '10-B' })).body.data.items[0];
    const otherClass = (await admin.get('/api/admin/sections.php', { id: other.id })).body.data.classes[0];
    expect((await admin.patch('/api/admin/schedules.php', { id: ok.body.data.schedule.id, class_id: otherClass.id })).status).toBe(400); // same section only
    expect((await admin.del('/api/admin/schedules.php', { id: ok.body.data.schedule.id })).status).toBe(200);
  });

  test('bulk-assign a teacher: clashing classes are skipped and reported', async () => {
    const f = (await admin.get('/api/admin/sections.php', { id: (await sec('10-F')).id })).body.data;
    const g = (await admin.get('/api/admin/sections.php', { id: (await sec('10-G')).id })).body.data;
    const fMath = f.classes.find((c) => c.subject_code === 'MATH');   // same slots as 10-A Maths (copied) → Menon busy
    const gMath = g.classes.find((c) => c.subject_code === 'MATH');   // no slots → fine
    const r = await admin.patch('/api/admin/classes.php', { class_ids: [fMath.id, gMath.id], faculty_id: menon });
    expect(r.status).toBe(200);
    expect(r.body.data.updated).toEqual([gMath.id]);
    expect(r.body.data.skipped[0]).toMatchObject({ class_id: fMath.id });
    expect(r.body.data.skipped[0].reason).toMatch(/Teacher is already teaching/);
  });

  test('free teachers for a period: busy teachers excluded, subject specialists first', async () => {
    const mathId = (await admin.get('/api/admin/subjects.php')).body.data.items.find((s) => s.code === 'MATH').id;
    const r = (await admin.get('/api/admin/schedules.php', { free_teachers: 1, day_of_week: 'MONDAY', start_time: '08:30', end_time: '09:20', subject_id: mathId })).body.data;
    expect(r.items.map((t) => t.faculty_id)).not.toContain(menon);   // teaching 10-A
    expect(r.items.length).toBeGreaterThan(0);
    expect(r.items[0]).toHaveProperty('weekly_periods');
    const sat = (await admin.get('/api/admin/schedules.php', { free_teachers: 1, day_of_week: 'SATURDAY', start_time: '08:30', end_time: '09:20', subject_id: mathId })).body.data;
    expect(sat.items[0]).toMatchObject({ teaches_subject: true });    // Menon/Rahul teach Maths and are free on Saturday
    expect((await admin.get('/api/admin/schedules.php', { free_teachers: 1, day_of_week: 'FUNDAY' })).status).toBe(400);
  });

  test('timetable lenses: by teacher, by room, list of rooms', async () => {
    const byTeacher = (await admin.get('/api/admin/schedules.php', { faculty_id: menon })).body.data.items;
    expect(new Set(byTeacher.map((x) => x.subject_name))).toEqual(new Set(['Mathematics']));
    const rooms = (await admin.get('/api/admin/schedules.php', { rooms: 1 })).body.data.items;
    expect(rooms.find((r) => r.room === 'Class 10A')).toMatchObject({ is_home_room: true });
    expect(rooms.find((r) => r.room === 'Room 10F').periods).toBe(s10a.slot_count);
  });

  test('setup checks list problems with links, worst first', async () => {
    const d = (await admin.get('/api/admin/sections.php', { health: 1 })).body.data;
    expect(d.total).toBe(d.issues.length);
    const types = d.issues.map((i) => i.type);
    expect(types).toEqual(expect.arrayContaining(['UNORGANISED_CLASSES', 'SUBJECT_WITHOUT_TEACHER', 'SUBJECT_NOT_SCHEDULED']));
    const noTeacher = d.issues.find((i) => i.type === 'SUBJECT_WITHOUT_TEACHER' && /10-F/.test(i.title));
    expect(noTeacher.link).toMatchObject({ tab: 'subjects' });
    const sev = d.issues.map((i) => i.severity);
    expect(sev).toEqual([...sev].sort((a, b) => ['high', 'medium', 'low'].indexOf(a) - ['high', 'medium', 'low'].indexOf(b)));
    expect((await adminB.get('/api/admin/sections.php', { health: 1 })).body.data.issues.some((i) => /10-/.test(i.title))).toBe(false);
  });

  test('CSV: import sections (with template subjects) and a timetable by grade / section / period', async () => {
    const csv = 'grade_code,section,class_teacher_email,home_room,capacity\nSTD10,H,faculty.a@edugrid.test,Room 10H,32\n';
    const r = await admin.post('/api/admin/import-csv.php', { type: 'sections', csv_text: csv });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ created: 1, skipped: 0, classes_created: 6 });
    const h = await sec('10-H');
    created.push(h.id);
    expect(h).toMatchObject({ capacity: 32, home_room: 'Room 10H' });
    expect((await admin.post('/api/admin/import-csv.php', { type: 'sections', csv_text: csv })).body.data).toMatchObject({ created: 0, skipped: 1 });
    const noStream = await admin.post('/api/admin/import-csv.php', { type: 'sections', csv_text: 'grade_code,section,class_teacher_email,home_room\nSTD11,K,faculty.a@edugrid.test,Room 11K\n' });
    expect(noStream.status).toBe(400);
    expect(Object.values(noStream.body.error.details).join()).toMatch(/stream_code is required/);

    const tt = 'grade_code,section,subject_code,day_of_week,period\nSTD10,H,ENG,SATURDAY,1\nSTD10,H,CS,SATURDAY,2\n';
    const t = await admin.post('/api/admin/import-csv.php', { type: 'timetable', csv_text: tt });
    expect(t.status).toBe(201);
    expect(t.body.data.created).toBe(2);
    const slots = (await admin.get('/api/admin/schedules.php', { section_id: h.id })).body.data.items;
    expect(slots.map((x) => `${x.day_of_week} ${x.start_time} ${x.room}`).sort()).toEqual(['SATURDAY 08:30 Room 10H', 'SATURDAY 09:20 Room 10H']);
    const clash = await admin.post('/api/admin/import-csv.php', { type: 'timetable', csv_text: 'grade_code,section,subject_code,day_of_week,period\nSTD10,H,MATH,SATURDAY,1\n' });
    expect(clash.status).toBe(400);
    expect(Object.values(clash.body.error.details).join()).toMatch(/already has English/);
    expect((await admin.post('/api/admin/import-csv.php', { type: 'timetable', csv_text: 'grade_code,section,subject_code,day_of_week,period\nSTD10,H,MATH,SATURDAY,9\n' })).status).toBe(400);
  });
});
