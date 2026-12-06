// @ts-check
/**
 * Greenwood High School (SCH-001) dataset — docs/greenwood_high_school_test_dataset.md — loaded INTO
 * School A (Greenwood International School): one school, so it also still holds the 2 original sample
 * students / 2 teachers / 2 classes.
 * Every expectation is derived from that document (parsed by database/tools/gwh-dataset.js), so the
 * seed, the app and the doc cannot drift apart. Covers the doc's §9 QA cases that the app supports;
 * the ones it cannot (submission workflow jobs, invigilation) are listed as test.fixme.
 */
const { test, expect } = require('@playwright/test');
const { apiAs, PASSWORD, USERS } = require('../support/helpers');
const { GWH, LOGIN_STUDENTS, studentEmail, data } = require('../support/gwh');

const SUBJECT_BY_NAME = Object.fromEntries(data.subjects.map((s) => [s.name, s.code]));
const DIVISIONS = [...new Set(data.students.map((s) => s.division))];
const ymd = (v) => String(v).slice(0, 10);
/** Dataset divisions are named 10A…12C; School A's original sample class is "Grade 10 - A". */
const isDatasetClass = (name) => /^\d\d[A-C]$/.test(name);

test.describe.configure({ mode: 'serial' });

test.describe('Greenwood High School dataset', () => {
  /** @type {Awaited<ReturnType<typeof apiAs>>} */ let admin;
  /** @type {Record<string, Awaited<ReturnType<typeof apiAs>>>} */ const teacher = {};
  /** per teacher: classes + timetable from /api/faculty/classes.php */ const fclasses = {};

  test.beforeAll(async () => {
    admin = await apiAs(GWH.admin);
    for (const [id, email] of Object.entries(GWH.teachers)) {
      teacher[id] = await apiAs(email);
      fclasses[id] = (await teacher[id].get('/api/faculty/classes.php')).body.data;
    }
  });
  test.afterAll(async () => {
    await admin?.dispose();
    for (const t of Object.values(teacher)) await t.dispose();
  });

  test.describe('profile & access', () => {
    test('one merged school: 90 dataset + 2 original students, 5 + 2 teachers, 54 + 2 class sections', async () => {
      const r = await admin.get('/api/admin/dashboard.php');
      expect(r.status).toBe(200);
      expect(r.body.data.institution.name).toBe('Greenwood International School');
      // ≥ because other specs create throw-away students/classes in School A; the dataset's own 90 are checked exactly below
      const c = r.body.data.counts;
      expect(c.students).toBeGreaterThanOrEqual(92);
      expect(c.faculty).toBeGreaterThanOrEqual(7);
      expect(c.classes).toBeGreaterThanOrEqual(56);
      // dataset students are identifiable by their greenwoodschool.edu addresses
      const ds = await admin.get('/api/admin/users.php', { role: 'STUDENT', q: 'greenwoodschool.edu', limit: 100 });
      expect(ds.body.data.items).toHaveLength(90);
      expect(r.body.data.academic_year.name).toBe('2026-2027');
    });

    test('login access is limited to 3 students — one per standard (3/3)', async ({ request }) => {
      expect(new Set(LOGIN_STUDENTS.map((s) => s.slice(4, 6))).size).toBe(3);
      for (const id of LOGIN_STUDENTS) {
        const r = await request.post('/api/auth/login.php', { data: { email: studentEmail(id), password: PASSWORD } });
        expect(r.status(), id).toBe(200);
        expect((await r.json()).data.redirect).toBe('/dashboard/student.html');
      }
      // every other student exists as data but cannot sign in (locked credential)
      for (const id of ['STU-10A-01', 'STU-10C-10', 'STU-11A-01', 'STU-12C-10']) {
        const r = await request.post('/api/auth/login.php', { data: { email: studentEmail(id), password: PASSWORD } });
        expect(r.status(), id).toBe(401);
      }
    });

    test('staff logins work (admin + 5 teachers) and each teacher sees only their own sections', async () => {
      for (const t of data.teachers) {
        const mine = fclasses[t.id].classes;
        expect(mine.length, t.id).toBe(t.subjects.length * 9); // MATH/PHY/CHEM/CS → 9 sections; TCH-05 → ENG+ECON = 18
        expect(new Set(mine.map((c) => c.subject_code))).toEqual(new Set(t.subjects));
        for (const c of mine) expect(c.student_count).toBe(10);
      }
    });

    test('tenant isolation: Riverside (School B) cannot see any Greenwood data, in either direction', async () => {
      const adminB = await apiAs(USERS.adminB);
      expect((await adminB.get('/api/admin/users.php', { q: 'greenwoodschool.edu' })).body.data.items).toHaveLength(0);
      expect((await adminB.get('/api/admin/users.php', { q: 'Aarav' })).body.data.items).toHaveLength(0);
      const classesB = (await adminB.get('/api/admin/classes.php')).body.data.items;
      expect(classesB.filter((c) => isDatasetClass(c.name))).toHaveLength(0);
      // …and the merged Greenwood school sees its original sample students alongside the dataset
      expect((await admin.get('/api/admin/users.php', { q: 'student.a@edugrid.test' })).body.data.items).toHaveLength(1);
      expect((await admin.get('/api/admin/users.php', { q: 'riverside' })).body.data.items).toHaveLength(0);
      await adminB.dispose();
    });
  });

  test.describe('timetable (zero teacher clashes)', () => {
    test('150 faculty-led slots, 30 per teacher, no teacher double-booked', async () => {
      const r = await admin.get('/api/admin/schedules.php');
      expect(r.status).toBe(200);
      const items = r.body.data.items.filter((s) => isDatasetClass(s.class_name));
      expect(items).toHaveLength(data.timetable.length);
      const seen = new Set();
      for (const s of items) {
        const key = `${s.faculty_name}|${s.day_of_week}|${s.start_time}`;
        expect(seen.has(key), `clash ${key}`).toBe(false);
        seen.add(key);
      }
      for (const t of data.teachers) expect(fclasses[t.id].timetable, t.id).toHaveLength(30);
    });

    test('multi-subject faculty filter: TCH-05 teaches both ENG and ECON without duplicating load (QA 2)', async () => {
      const f = fclasses['TCH-05'];
      const bySubject = f.classes.reduce((m, c) => ({ ...m, [c.subject_code]: (m[c.subject_code] || 0) + 1 }), {});
      expect(bySubject).toEqual({ ENG: 9, ECON: 9 });
      expect(f.timetable).toHaveLength(30); // 18 sections, but load counted once per period
      expect(new Set(f.timetable.map((s) => `${s.day_of_week}|${s.start_time}`)).size).toBe(30);
    });

    test('double-booking guard: TCH-01 cannot also teach 10B on Mon P1 → 409 CONFLICT (QA 1)', async () => {
      const math10B = fclasses['TCH-01'].classes.find((c) => c.name === '10B').id;
      const exact = await admin.post('/api/admin/schedules.php', { class_id: math10B, day_of_week: 'MONDAY', start_time: '08:30', end_time: '09:20', room: 'Class 10B' });
      expect(exact.status).toBe(409);
      expect(exact.body.error.code).toBe('CONFLICT');
      // a partial overlap with TCH-01's 10A lesson (08:30–09:20) is also rejected
      const overlap = await admin.post('/api/admin/schedules.php', { class_id: math10B, day_of_week: 'MONDAY', start_time: '09:00', end_time: '09:30' });
      expect(overlap.status).toBe(409);
      // a free slot (Saturday) is accepted and can be removed again
      const ok = await admin.post('/api/admin/schedules.php', { class_id: math10B, day_of_week: 'SATURDAY', start_time: '08:30', end_time: '09:20' });
      expect(ok.status).toBe(201);
      expect((await admin.del('/api/admin/schedules.php', { id: ok.body.data.schedule.id })).status).toBe(200);
    });
  });

  test.describe('attendance (week of 30 Nov – 4 Dec 2026)', () => {
    const HOMEROOM = { 10: 'TCH-01', 11: 'TCH-02', 12: 'TCH-03' };
    /** roster[date][division] = [{enrollment_number,status,attendance_percentage,is_low}] */
    const roster = {};

    test('daily rosters reproduce the school-wide weekly summary (P / L / E / A per division)', async () => {
      const tally = {};
      for (const div of DIVISIONS) {
        const tid = HOMEROOM[div.slice(0, 2)];
        const cls = fclasses[tid].classes.find((c) => c.name === div);
        tally[div] = { PRESENT: 0, LATE: 0, EXCUSED: 0, ABSENT: 0 };
        for (const date of data.attendanceDates) {
          const r = await teacher[tid].get('/api/faculty/attendance.php', { class_id: cls.id, date });
          expect(r.status).toBe(200);
          (roster[date] ??= {})[div] = r.body.data.students;
          for (const s of r.body.data.students) tally[div][s.status]++;
        }
        const sum = data.summary[div];
        expect(tally[div], div).toEqual({ PRESENT: sum.present, LATE: sum.late, EXCUSED: sum.excused, ABSENT: sum.absent });
      }
    });

    test('10A detail log matches the doc student-by-student', async () => {
      for (const row of data.detail10A) {
        const got = data.attendanceDates.map((date) => roster[date]['10A'].find((s) => s.enrollment_number === row.id).status);
        expect(got, row.id).toEqual(row.days);
      }
    });

    test('threshold: STU-10A-05 (60%) and STU-10A-09 (20%) flagged; excused STU-10A-04 is not (QA 3)', async () => {
      const lowAll = (await admin.get('/api/admin/dashboard.php')).body.data.low_attendance;
      expect(lowAll.map((s) => s.enrollment_number)).toContain('GW-2026-002'); // original sample student (Diya Reddy) is still flagged
      const low = lowAll.filter((s) => s.enrollment_number.startsWith('STU-'));
      const byId = Object.fromEntries(low.map((s) => [s.enrollment_number, s.percentage]));
      expect(byId['STU-10A-05']).toBe(60);
      expect(byId['STU-10A-09']).toBe(20);
      expect(byId['STU-10A-04']).toBeUndefined();
      // school-wide: exactly the doc's 5 students below 75%, split per division as in the summary table
      expect(low).toHaveLength(5);
      const perDiv = low.reduce((m, s) => ({ ...m, [s.enrollment_number.slice(4, 7)]: (m[s.enrollment_number.slice(4, 7)] || 0) + 1 }), {});
      const expected = Object.fromEntries(Object.entries(data.summary).filter(([, s]) => s.below).map(([d, s]) => [d, s.below]));
      expect(perDiv).toEqual(expected);
      // faculty roster view agrees (10A homeroom)
      const r10A = roster['2026-12-04']['10A'];
      expect(r10A.find((s) => s.enrollment_number === 'STU-10A-04')).toMatchObject({ attendance_percentage: 100, is_low: false });
      expect(r10A.find((s) => s.enrollment_number === 'STU-10A-05')).toMatchObject({ attendance_percentage: 60, is_low: true });
    });
  });

  test.describe('mid-term results (EXM-MT-2026)', () => {
    /** marks[studentId][subjectCode] = number | null (AB) */ const marks = {};

    test('all 540 mark cells match the doc; AB is stored as "no mark", never 0 (QA 6)', async () => {
      for (const t of data.teachers) {
        const list = (await teacher[t.id].get('/api/faculty/marks.php')).body.data.items.filter((e) => e.name === 'Mid-Term Examination');
        expect(list, t.id).toHaveLength(t.subjects.length * 9);
        for (const ex of list) {
          const detail = (await teacher[t.id].get('/api/faculty/marks.php', { exam_id: ex.id })).body.data;
          expect(detail.exam.max_marks).toBe(100);
          for (const s of detail.students) (marks[s.enrollment_number] ??= {})[SUBJECT_BY_NAME[ex.subject_name]] = s.marks_obtained;
        }
      }
      expect(Object.keys(marks)).toHaveLength(90);
      for (const [id, rec] of Object.entries(data.midterm)) expect(marks[id], id).toEqual(rec.marks);
      expect(marks['STU-11B-05'].PHY).toBeNull();
      expect(marks['STU-11B-05'].MATH).toBe(61);
    });

    test('AB is excluded from the class average denominator (11B Physics = mean of 9 marks)', async () => {
      const exams = (await admin.get('/api/admin/exams.php')).body.data.items.filter((e) => e.name === 'Mid-Term Examination' && isDatasetClass(e.class_name));
      expect(exams).toHaveLength(54);
      const phy11B = exams.find((e) => e.class_name === '11B' && e.subject_name === 'Physics');
      expect(phy11B.marks_entered).toBe(9);
      const vals = data.students.filter((s) => s.division === '11B').map((s) => data.midterm[s.id].marks.PHY).filter((v) => v !== null);
      expect(phy11B.average_marks).toBeCloseTo(vals.reduce((a, b) => a + b, 0) / vals.length, 2);
      // every other mid-term exam has all 10 marks
      expect(exams.filter((e) => e.marks_entered !== 10)).toHaveLength(1);
    });

    test('compartment / retest queue = exactly 4 students (QA 7)', async () => {
      const notPass = data.students.filter((s) => Object.values(marks[s.id]).some((v) => v === null || v < 40)).map((s) => s.id).sort();
      expect(notPass).toEqual(['STU-10A-09', 'STU-10C-07', 'STU-11B-05', 'STU-12B-07']);
    });

    test('totals / percentages match the doc and toppers are 12A-02, 11A-02, 10A-02 (QA 8)', async () => {
      const rank = data.students.map((s) => {
        const total = Object.values(marks[s.id]).reduce((a, v) => a + (v ?? 0), 0);
        return { id: s.id, standard: s.standard, total, pct: Math.round((total / 6) * 10) / 10 };
      });
      for (const r of rank) {
        expect(r.total, r.id).toBe(data.midterm[r.id].total);
        expect(r.pct, r.id).toBeCloseTo(data.midterm[r.id].pct, 1);
      }
      const top = (std) => rank.filter((r) => !std || r.standard === std).sort((a, b) => b.total - a.total)[0];
      expect(top()).toMatchObject({ id: 'STU-12A-02', pct: 96.3 });
      expect(top('11')).toMatchObject({ id: 'STU-11A-02', pct: 93.5 });
      expect(top('10')).toMatchObject({ id: 'STU-10A-02', pct: 92.8 });
    });
  });

  test.describe('term-end exams & homework', () => {
    test('54 term-end papers: one per subject per division on the doc dates (14–19 Dec), max 100', async () => {
      const exams = (await admin.get('/api/admin/exams.php')).body.data.items.filter((e) => e.name === 'Term-End Examination');
      expect(exams).toHaveLength(54);
      for (const e of exams) {
        const expected = data.termExams.find((x) => x.subject === SUBJECT_BY_NAME[e.subject_name]);
        expect(ymd(e.exam_date), `${e.class_name} ${e.subject_name}`).toBe(expected.date);
        expect(e.max_marks).toBe(100);
        expect(e.marks_entered).toBe(0);
      }
      expect(new Set(exams.map((e) => ymd(e.exam_date)))).toEqual(new Set(data.termExams.map((x) => x.date)));
    });

    test('9 homework assignments exist with the doc titles, classes, subjects and due dates', async () => {
      const all = [];
      for (const t of data.teachers) all.push(...(await teacher[t.id].get('/api/faculty/assignments.php')).body.data.items.map((a) => ({ ...a, teacher: t.id })));
      expect(all).toHaveLength(data.homework.length);
      for (const hw of data.homework) {
        const a = all.find((x) => x.description.startsWith(hw.id));
        expect(a, hw.id).toBeTruthy();
        expect(a).toMatchObject({ title: hw.title, class_name: hw.division, teacher: hw.teacher });
        expect(SUBJECT_BY_NAME[a.subject_name]).toBe(hw.subject);
        expect(ymd(a.due_date)).toBe(hw.due);
        expect(a.description).toContain(`Max marks ${hw.maxMarks}`);
      }
      // TCH-05 posts both an English (11B) and an Economics (11C) assignment
      expect(all.filter((a) => a.teacher === 'TCH-05').map((a) => a.class_name).sort()).toEqual(['11B', '11C']);
    });
  });

  test.describe('the 3 student logins', () => {
    for (const id of LOGIN_STUDENTS) {
      test(`${id}: sees only their own division, results and attendance`, async () => {
        const stu = await apiAs(studentEmail(id));
        try {
          const ov = (await stu.get('/api/student/overview.php')).body.data;
          const doc = data.midterm[id];
          const division = data.students.find((s) => s.id === id).division;
          expect(ov.classes).toHaveLength(6);
          expect(new Set(ov.classes.map((c) => c.name))).toEqual(new Set([division]));
          const mid = ov.results.filter((r) => r.exam_name === 'Mid-Term Examination');
          expect(mid.reduce((a, r) => a + r.marks_obtained, 0)).toBe(doc.total);
          expect(mid).toHaveLength(Object.values(doc.marks).filter((v) => v !== null).length);
          expect(ov.assignments.every((a) => a.class_name === division)).toBe(true);
          // students must not reach admin / faculty / other-student data
          expect((await stu.get('/api/admin/dashboard.php')).status).toBe(403);
          expect((await stu.get('/api/faculty/classes.php')).status).toBe(403);
        } finally { await stu.dispose(); }
      });
    }

    test('STU-10A-05 Devansh: 60% attendance triggers the low-attendance alert and sees HW-101', async () => {
      const stu = await apiAs(studentEmail('STU-10A-05'));
      const ov = (await stu.get('/api/student/overview.php')).body.data;
      expect(ov.attendance).toMatchObject({ percentage: 60, is_low: true, low_attendance_alert: true, present: 3, absent: 2 });
      expect(ov.assignments.map((a) => a.title)).toContain('Quadratic Equations Worksheet');
      await stu.dispose();
    });

    test('STU-11B-05 Pranay: absent (AB) in Physics — no Physics mark row, other subjects intact', async () => {
      const stu = await apiAs(studentEmail('STU-11B-05'));
      const ov = (await stu.get('/api/student/overview.php')).body.data;
      const mid = ov.results.filter((r) => r.exam_name === 'Mid-Term Examination');
      expect(mid.map((r) => r.subject_name)).not.toContain('Physics');
      expect(mid).toHaveLength(5);
      expect(ov.attendance.is_low).toBe(true);
      await stu.dispose();
    });

    test('STU-12A-02 Tara: school topper, perfect attendance, all six mid-term marks', async () => {
      const stu = await apiAs(studentEmail('STU-12A-02'));
      const ov = (await stu.get('/api/student/overview.php')).body.data;
      expect(ov.results.filter((r) => r.exam_name === 'Mid-Term Examination')).toHaveLength(6);
      expect(ov.attendance).toMatchObject({ percentage: 100, is_low: false });
      await stu.dispose();
    });
  });

  // ── Doc §9 cases the app cannot run yet (no submission table / scheduled jobs / invigilation module) ──
  test.fixme('QA 4: daily homework check marks STU-10A-09 on HW-101 Overdue and applies the late penalty to STU-10A-05 — needs assignment submissions (not in schema) + a scheduler', async () => {});
  test.fixme('QA 5: assigning TCH-02 to HALL-03 on 2026-12-14 (already HALL-01) → 409 — invigilation / exam-hall allocation is not built', async () => {});
});
