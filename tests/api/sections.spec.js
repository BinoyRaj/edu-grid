// @ts-check
/** Grades, streams & sections (Classes & Timetable reorganisation, Phase A). */
const { test, expect } = require('@playwright/test');
const { USERS, IDS, apiAs } = require('../support/helpers');

test.describe.configure({ mode: 'serial' });

test.describe('Grades, streams & sections', () => {
  let admin, adminB, faculty;
  let grades, teachers, streams;
  const cleanup = { sections: [], classes: [], depts: [], streams: [] };

  test.beforeAll(async () => {
    [admin, adminB, faculty] = await Promise.all([USERS.adminA, USERS.adminB, USERS.facultyA].map((u) => apiAs(u)));
    grades = (await admin.get('/api/admin/departments.php', { kind: 'GRADE' })).body.data.items;
    teachers = (await admin.get('/api/admin/users.php', { role: 'FACULTY', limit: 100 })).body.data.items.filter((u) => u.faculty_profile);
    streams = (await admin.get('/api/admin/streams.php')).body.data.items;
  });
  test.afterAll(async () => {
    for (const id of cleanup.classes) await admin.del('/api/admin/classes.php', { id }).catch(() => {});
    for (const id of cleanup.sections) await admin.del('/api/admin/sections.php', { id }).catch(() => {});
    for (const id of cleanup.streams) await admin.del('/api/admin/streams.php', { id }).catch(() => {});
    for (const id of cleanup.depts) await admin.del('/api/admin/departments.php', { id }).catch(() => {});
    await Promise.all([admin, adminB, faculty].map((c) => c.dispose()));
  });

  const grade = (code) => grades.find((g) => g.code === code);
  const teacher = (email) => teachers.find((u) => u.email === email).faculty_profile.id;

  test('grades come first, in school order, with stage and short label', async () => {
    const all = (await admin.get('/api/admin/departments.php')).body.data.items;
    expect(all.slice(0, 3).map((g) => g.code)).toEqual(['STD10', 'STD11', 'STD12']);
    expect(all.slice(0, 3).map((g) => g.short)).toEqual(['10', '11', '12']);
    expect(grade('STD11').stage).toBe('SENIOR_SECONDARY');
    expect(all.find((d) => d.code === 'SCI').kind).toBe('DEPARTMENT');
    expect(grade('STD10').section_count).toBe(3);
  });

  test('a new grade gets its stage and order from its name', async () => {
    const r = await admin.post('/api/admin/departments.php', { name: 'UKG', code: `UKG${Date.now() % 1e5}`, kind: 'GRADE' });
    expect(r.status).toBe(201);
    cleanup.depts.push(r.body.data.department.id);
    expect(r.body.data.department).toMatchObject({ kind: 'GRADE', stage: 'PRE_PRIMARY', sort_order: 2 });
    const bad = await admin.post('/api/admin/departments.php', { name: 'Robotics Club', code: `RC${Date.now() % 1e5}`, kind: 'GRADE' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.sort_order).toBeTruthy();
  });

  test('summary groups grades by stage with counts, issues and unorganised classes', async () => {
    const d = (await admin.get('/api/admin/sections.php', { summary: 1 })).body.data;
    expect(d.stages.map((s) => s.stage)).toEqual(expect.arrayContaining(['SECONDARY', 'SENIOR_SECONDARY']));
    const g10 = d.stages.find((s) => s.stage === 'SECONDARY').grades.find((g) => g.code === 'STD10');
    expect(g10).toMatchObject({ short: '10', section_count: 3, student_count: 30, class_count: 18 });
    const g11 = d.stages.find((s) => s.stage === 'SENIOR_SECONDARY').grades.find((g) => g.code === 'STD11');
    expect(g11.streams).toEqual(['Science']);
    expect(d.totals.sections).toBe(9);
    expect(d.unorganised_classes).toBe(2); // the legacy 'Grade 10 - A' Maths & Physics classes
  });

  test('list: label, class teacher, home room, counts; filters by grade and search', async () => {
    const all = (await admin.get('/api/admin/sections.php')).body.data.items;
    expect(all.map((s) => s.label)).toEqual(['10-A', '10-B', '10-C', '11-A', '11-B', '11-C', '12-A', '12-B', '12-C']);
    const a = all[0];
    expect(a).toMatchObject({ class_teacher_name: 'Dr. Rajesh Menon', home_room: 'Class 10A', class_count: 6, student_count: 10, issues: [] });
    expect(all.find((s) => s.label === '11-B')).toMatchObject({ stream_name: 'Science' });
    const g12 = (await admin.get('/api/admin/sections.php', { department_id: grade('STD12').id })).body.data.items;
    expect(g12.map((s) => s.label)).toEqual(['12-A', '12-B', '12-C']);
    expect((await admin.get('/api/admin/sections.php', { q: '11b' })).body.data.items.map((s) => s.label)).toEqual(['11-B']);
    expect((await admin.get('/api/admin/sections.php', { q: 'krishnan' })).body.data.items.map((s) => s.label)).toEqual(['11-A', '11-B', '11-C']);
  });

  test('detail: subject classes and the section roster', async () => {
    const id = (await admin.get('/api/admin/sections.php', { q: '10-A' })).body.data.items[0].id;
    const d = (await admin.get('/api/admin/sections.php', { id })).body.data;
    expect(d.section.label).toBe('10-A');
    expect(d.classes.map((c) => c.subject_code).sort()).toEqual(['CHEM', 'CS', 'ECON', 'ENG', 'MATH', 'PHY']);
    expect(d.students).toHaveLength(10);
    expect(d.students.map((s) => s.enrollment_number)).toContain('STU-10A-05');
  });

  test('create: validation, unique name & home room, stream rules, class-teacher warning', async () => {
    const g10 = grade('STD10').id; const g11 = grade('STD11').id;
    const base = { department_id: g10, class_teacher_id: teacher('faculty.a@edugrid.test'), home_room: `Room T${Date.now() % 1e5}` };

    const missing = await admin.post('/api/admin/sections.php', { department_id: g10, name: 'D' });
    expect(missing.status).toBe(400);
    expect(Object.keys(missing.body.error.details)).toEqual(expect.arrayContaining(['class_teacher_id', 'home_room']));

    const notGrade = await admin.post('/api/admin/sections.php', { ...base, name: 'D', department_id: (await admin.get('/api/admin/departments.php', { kind: 'DEPARTMENT' })).body.data.items[0].id });
    expect(notGrade.status).toBe(400);

    expect((await admin.post('/api/admin/sections.php', { ...base, name: 'A' })).status).toBe(409);               // 10-A exists
    const room = await admin.post('/api/admin/sections.php', { ...base, name: 'D', home_room: 'class 10b' });     // case-insensitive
    expect(room.status).toBe(409);
    expect(room.body.error.code).toBe('ROOM_TAKEN');

    expect((await admin.post('/api/admin/sections.php', { ...base, name: 'D', stream_id: streams[0].id })).status).toBe(400); // no streams below 11
    const noStream = await admin.post('/api/admin/sections.php', { ...base, name: 'D', department_id: g11 });
    expect(noStream.status).toBe(400);
    expect(noStream.body.error.details.stream_id).toMatch(/stream/i);

    // Dr. Menon is already class teacher of 10-A/B/C → allowed, with a warning.
    const menon = (await admin.get('/api/admin/sections.php', { q: '10-A' })).body.data.items[0].class_teacher_id;
    const ok = await admin.post('/api/admin/sections.php', { ...base, name: 'd', class_teacher_id: menon, capacity: 35 }); // lower-case → 'D'
    expect(ok.status).toBe(201);
    cleanup.sections.push(ok.body.data.section.id);
    expect(ok.body.data.section).toMatchObject({ label: '10-D', name: 'D', capacity: 35, class_count: 0 });
    expect(ok.body.data.warnings[0]).toMatch(/also class teacher of 10th Standard · A/);
    expect(ok.body.data.section.class_teacher_name).toBe('Dr. Rajesh Menon');

    const commerce = streams.find((s) => s.code === 'COM');
    const senior = await admin.post('/api/admin/sections.php', { ...base, name: 'D', department_id: g11, stream_id: commerce.id, home_room: `Room U${Date.now() % 1e5}` });
    expect(senior.status).toBe(201);
    cleanup.sections.push(senior.body.data.section.id);
    expect(senior.body.data.section).toMatchObject({ label: '11-D', stream_name: 'Commerce' });
  });

  test('subject classes inside a section: name from the section, no duplicate subject, move between sections', async () => {
    const sec = (await admin.get('/api/admin/sections.php', { q: '10-D' })).body.data.items[0];
    const subjects = (await admin.get('/api/admin/subjects.php')).body.data.items;
    const maths = subjects.find((s) => s.code === 'MATH');
    const c = await admin.post('/api/admin/classes.php', { section_id: sec.id, subject_id: maths.id, faculty_id: teacher('faculty.a@edugrid.test') });
    expect(c.status).toBe(201);
    cleanup.classes.push(c.body.data.class.id);
    expect(c.body.data.class).toMatchObject({ name: '10-D', section_label: '10-D', grade_name: '10th Standard', subject_code: 'MATH' });
    const dup = await admin.post('/api/admin/classes.php', { section_id: sec.id, subject_id: maths.id });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_SUBJECT');

    // Filter by section, and "not in a section".
    expect((await admin.get('/api/admin/classes.php', { section_id: sec.id })).body.data.items.map((x) => x.id)).toEqual([c.body.data.class.id]);
    const loose = (await admin.get('/api/admin/classes.php', { section_id: 'none' })).body.data.items;
    expect(loose.map((x) => x.id).sort()).toEqual([IDS.mathClassA, IDS.physicsClassA].sort());

    // Moving the legacy Maths class into 10-D clashes (10-D has Maths); Physics moves fine, then back out.
    expect((await admin.patch('/api/admin/classes.php', { id: IDS.mathClassA, section_id: sec.id })).status).toBe(409);
    const moved = await admin.patch('/api/admin/classes.php', { id: IDS.physicsClassA, section_id: sec.id });
    expect(moved.status).toBe(200);
    expect(moved.body.data.class.section_label).toBe('10-D');
    expect((await admin.patch('/api/admin/classes.php', { id: IDS.physicsClassA, section_id: null })).body.data.class.section_id).toBeNull();

    // A section with classes can't be deleted.
    const del = await admin.del('/api/admin/sections.php', { id: sec.id });
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('SECTION_IN_USE');
  });

  test('update: rename, home room clash, stream only for seniors', async () => {
    const sec = (await admin.get('/api/admin/sections.php', { q: '10-D' })).body.data.items[0];
    expect((await admin.patch('/api/admin/sections.php', { id: sec.id, home_room: 'Class 12C' })).status).toBe(409);
    expect((await admin.patch('/api/admin/sections.php', { id: sec.id, name: 'B' })).status).toBe(409);
    const r = await admin.patch('/api/admin/sections.php', { id: sec.id, name: 'E', capacity: 30 });
    expect(r.status).toBe(200);
    expect(r.body.data.section).toMatchObject({ label: '10-E', capacity: 30 });
    expect((await admin.patch('/api/admin/sections.php', { id: sec.id, stream_id: streams[0].id })).status).toBe(400);
  });

  test('timetable filters: by section, grade, teacher and room', async () => {
    const s10a = (await admin.get('/api/admin/sections.php', { q: '10-A' })).body.data.items[0];
    const bySection = (await admin.get('/api/admin/schedules.php', { section_id: s10a.id })).body.data.items;
    expect(bySection.length).toBe(s10a.slot_count);
    expect(new Set(bySection.map((x) => x.section_id))).toEqual(new Set([s10a.id]));
    const byGrade = (await admin.get('/api/admin/schedules.php', { department_id: grade('STD10').id })).body.data.items;
    expect(byGrade.length).toBeGreaterThan(bySection.length);
    const byRoom = (await admin.get('/api/admin/schedules.php', { room: 'class 10a' })).body.data.items;
    expect(byRoom.length).toBe(bySection.length);
    const menon = s10a.class_teacher_id;
    const byTeacher = (await admin.get('/api/admin/schedules.php', { faculty_id: menon })).body.data.items;
    expect(byTeacher.length).toBeGreaterThan(0);
    expect(new Set(byTeacher.map((x) => x.subject_name))).toEqual(new Set(['Mathematics']));
  });

  test('streams: create, in-use protection', async () => {
    const r = await admin.post('/api/admin/streams.php', { name: 'Vocational', code: `VOC${Date.now() % 1e5}` });
    expect(r.status).toBe(201);
    cleanup.streams.push(r.body.data.stream.id);
    const sci = streams.find((s) => s.code === 'SCI');
    expect(sci.section_count).toBe(6);
    const del = await admin.del('/api/admin/streams.php', { id: sci.id });
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('STREAM_IN_USE');
  });

  test('tenant isolation and admin-only access', async () => {
    const mine = (await adminB.get('/api/admin/sections.php')).body.data.items;
    expect(mine.map((s) => s.label)).toEqual(['5-B']);
    expect(mine[0]).toMatchObject({ class_teacher_name: 'Priya Das', home_room: 'Room 5B', class_count: 1 });
    const aSection = (await admin.get('/api/admin/sections.php', { q: '10-A' })).body.data.items[0].id;
    expect((await adminB.get('/api/admin/sections.php', { id: aSection })).status).toBe(404);
    expect((await adminB.patch('/api/admin/sections.php', { id: aSection, name: 'Z' })).status).toBe(404);
    expect((await adminB.del('/api/admin/sections.php', { id: aSection })).status).toBe(404);
    expect((await adminB.post('/api/admin/classes.php', { section_id: aSection, subject_id: 'x' })).status).toBe(400);
    expect((await adminB.get('/api/admin/streams.php')).body.data.items).toEqual([]);
    expect((await faculty.get('/api/admin/sections.php')).status).toBe(403);
  });
});
