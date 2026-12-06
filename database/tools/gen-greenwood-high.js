/**
 * Generates database/seed_greenwood_high.sql from docs/greenwood_high_school_test_dataset.md.
 *
 *   node database/tools/gen-greenwood-high.js
 *
 * Loads the "Greenwood High School" (SCH-001) dataset INTO School A (Greenwood International School)
 * of the STG/E2E seed — they are one school: 90 more students in 9 divisions, 5 more teachers, the
 * full timetable, homework, one week of attendance, the mid-term results and the term-end exam
 * schedule. Reuses School A's institution, academic year, admin, SCI/HUM departments and the
 * Mathematics/Physics subjects. Loaded by `php database/install.php --seed=stg` (after seed_stg.sql).
 *
 * LOGIN ACCESS: only LOGIN_STUDENTS (one per standard → 3/3) get a working password. Every
 * other student exists as data but has a locked password hash and can never sign in.
 * NEVER import the generated file into PRODUCTION.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { load, DIVISIONS, SUBJECTS } = require('./gwh-dataset');

// ── Configuration ──────────────────────────────────────────────────────────────
// One student per standard (10th / 11th / 12th) may log in. Chosen to cover distinct scenarios:
//   STU-10A-05 Devansh Singh – 60% attendance (low-attendance alert) + late homework
//   STU-11B-05 Pranay Mishra – absent (AB) in the Physics mid-term
//   STU-12A-02 Tara Menon    – school topper (96.3%)
const LOGIN_STUDENTS = ['STU-10A-05', 'STU-11B-05', 'STU-12A-02'];
const PASSWORD_HASH = '$2y$12$VG3JEYmNAoByeUQVb6mcxO.6S0oWZ.YExDOV89ZU/4Vx7M0pYlA8u'; // TestPass@123
const LOCKED_HASH = '!login-disabled'; // not a valid bcrypt hash → password_verify() is always false
const DOMAIN = 'greenwoodschool.edu';
const INST = '11111111-1111-4111-8111-111111111111'; // School A — Greenwood International School (seed_stg.sql)
const EXISTING_YEAR = 'a5000000-0000-4000-8000-000000000001';
const EXISTING_DEPT = { SCI: 'a6000000-0000-4000-8000-000000000001', HUM: 'a6000000-0000-4000-8000-000000000002' };
const EXISTING_SUBJECT = { MATH: 'a7000000-0000-4000-8000-000000000001', PHY: 'a7000000-0000-4000-8000-000000000002' };
// Divisions where the doc gives only totals: which roll numbers fall below 75% (deliberately the
// students the doc already flags as failing/absent in the mid-term, so the data tells one story).
const BELOW_ROLLS = { '10C': [7], '11B': [5], '12B': [7] };
// Homeroom attendance is recorded on the standard lead's subject section (doc §1 "Standard Lead").
const HOMEROOM_SUBJECT = { 10: 'MATH', 11: 'PHY', 12: 'CHEM' };
// Class teacher of every division of a standard = that standard's lead (doc §1 "Homeroom / Coordinator Role").
const STANDARD_LEAD = { 10: 'TCH-01', 11: 'TCH-02', 12: 'TCH-03' };
// Senior-secondary divisions all follow the Science stream (PCM + CS + English/Economics), defined in seed_stg.sql.
const SCIENCE_STREAM = 'a9100000-0000-4000-8000-000000000001';

const d = load();
const uid = (key) => {
  const h = crypto.createHash('sha1').update(`gwh:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const out = [];
const insert = (table, cols, rows, chunk = 100) => {
  for (let i = 0; i < rows.length; i += chunk) {
    out.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES\n${rows.slice(i, i + chunk).map((r) => `(${r.map(q).join(', ')})`).join(',\n')};\n`);
  }
};
const fail = (msg) => { throw new Error(`Dataset check failed: ${msg}`); };

// ── Ids ────────────────────────────────────────────────────────────────────────
const ids = {
  year: EXISTING_YEAR,
  dept: { ...EXISTING_DEPT, '10': uid('dept:STD10'), '11': uid('dept:STD11'), '12': uid('dept:STD12') },
  subject: Object.fromEntries(SUBJECTS.map((c) => [c, EXISTING_SUBJECT[c] || uid(`subject:${c}`)])),
  teacherUser: Object.fromEntries(d.teachers.map((t) => [t.id, uid(`user:${t.id}`)])),
  teacherProfile: Object.fromEntries(d.teachers.map((t) => [t.id, uid(`faculty:${t.id}`)])),
  studentUser: Object.fromEntries(d.students.map((s) => [s.id, uid(`user:${s.id}`)])),
  studentProfile: Object.fromEntries(d.students.map((s) => [s.id, uid(`student:${s.id}`)])),
  section: (div, code) => uid(`section:${div}:${code}`),
};
const stdOf = (div) => div.slice(0, 2);
const email = (s) => `${s.id.toLowerCase()}@${DOMAIN}`;

// ── Sanity checks on the dataset itself ───────────────────────────────────────
for (const s of LOGIN_STUDENTS) if (!d.students.find((x) => x.id === s)) fail(`LOGIN_STUDENTS ${s} not in roster`);
if (new Set(LOGIN_STUDENTS.map((s) => s.slice(4, 6))).size !== 3) fail('LOGIN_STUDENTS must cover the three standards');
{ // no teacher clash, load ≤ max
  const seen = new Map(); const load_ = {};
  for (const t of d.timetable) {
    const teacher = d.teacherOf[t.subject];
    if (!teacher) fail(`no teacher for ${t.subject}`);
    const k = `${t.day}|${t.period}|${teacher}`;
    if (seen.has(k)) fail(`teacher clash ${k}`);
    seen.set(k, 1); load_[teacher] = (load_[teacher] || 0) + 1;
  }
  for (const t of d.teachers) if ((load_[t.id] || 0) > t.maxLoad) fail(`${t.id} over max load`);
}

out.push(`-- ════════════════════════════════════════════════════════════════════
-- GENERATED by database/tools/gen-greenwood-high.js from docs/greenwood_high_school_test_dataset.md
-- DO NOT EDIT BY HAND — edit the dataset and re-run:  node database/tools/gen-greenwood-high.js
--
-- "Greenwood High School" (SCH-001) dataset, loaded INTO School A (Greenwood International School).
-- 90 students / 9 divisions / 5 teachers added to the existing school; its admin is admin.a@edugrid.test.
-- Logins: 5 teachers + 3 students only (${LOGIN_STUDENTS.join(', ')}); password TestPass@123.
-- The other 87 students are data-only (locked password hash).
-- NEVER import this file into PRODUCTION.
-- ════════════════════════════════════════════════════════════════════
`);

// ── Departments & subjects (institution, academic year, SCI/HUM and Mathematics/Physics already exist in School A) ──
insert('departments', ['id', 'institution_id', 'name', 'code', 'kind', 'stage', 'sort_order'], [
  [ids.dept['10'], INST, '10th Standard', 'STD10', 'GRADE', 'SECONDARY', 12],
  [ids.dept['11'], INST, '11th Standard', 'STD11', 'GRADE', 'SENIOR_SECONDARY', 13],
  [ids.dept['12'], INST, '12th Standard', 'STD12', 'GRADE', 'SENIOR_SECONDARY', 14],
]);
const subjDept = (code) => (code === 'ENG' || code === 'ECON' ? ids.dept.HUM : ids.dept.SCI);
const credits = { MATH: 4, PHY: 4, CHEM: 4, CS: 4, ENG: 2, ECON: 2 };
insert('subjects', ['id', 'institution_id', 'department_id', 'name', 'code', 'credits'],
  d.subjects.filter((s) => !EXISTING_SUBJECT[s.code]).map((s) => [ids.subject[s.code], INST, subjDept(s.code), s.name, s.code, credits[s.code]]));

// ── Users & profiles ───────────────────────────────────────────────────────────
const userRows = [];
for (const t of d.teachers) userRows.push([ids.teacherUser[t.id], INST, t.email, PASSWORD_HASH, t.name, 'FACULTY', 0]);
for (const s of d.students) userRows.push([ids.studentUser[s.id], INST, email(s), LOGIN_STUDENTS.includes(s.id) ? PASSWORD_HASH : LOCKED_HASH, s.name, 'STUDENT', 0]);
insert('users', ['id', 'institution_id', 'email', 'password_hash', 'name', 'role', 'must_change_password'], userRows);

insert('faculty_profiles', ['id', 'user_id', 'department_id', 'employee_id'],
  d.teachers.map((t) => [ids.teacherProfile[t.id], ids.teacherUser[t.id], t.subjects.every((c) => c === 'ENG' || c === 'ECON') ? ids.dept.HUM : ids.dept.SCI, `GHS-${t.id}`]));
insert('student_profiles', ['id', 'user_id', 'department_id', 'enrollment_number', 'batch'],
  d.students.map((s) => [ids.studentProfile[s.id], ids.studentUser[s.id], ids.dept[s.standard], s.id, s.division]));

// ── Sections (one per division: class teacher + fixed home room + stream for 11th/12th) ─────────
for (const [std, t] of Object.entries(STANDARD_LEAD)) if (!ids.teacherProfile[t]) fail(`standard lead ${t} for ${std} not in teachers`);
const divisionId = (div) => uid(`division:${div}`);
insert('sections', ['id', 'institution_id', 'academic_year_id', 'department_id', 'name', 'stream_id', 'class_teacher_id', 'home_room', 'capacity'],
  DIVISIONS.map((div) => [divisionId(div), INST, ids.year, ids.dept[stdOf(div)], div.slice(2), stdOf(div) === '10' ? null : SCIENCE_STREAM,
    ids.teacherProfile[STANDARD_LEAD[stdOf(div)]], `Class ${div}`, 40]));

// ── Bell schedule (the six faculty-led periods, same for Secondary & Senior Secondary) ──
const bell = [...new Map(d.timetable.map((t) => [`${t.start}|${t.end}`, [t.start, t.end]])).values()].sort((x, y) => x[0].localeCompare(y[0]));
insert('bell_periods', ['id', 'institution_id', 'stage', 'period_no', 'label', 'start_time', 'end_time'],
  ['SECONDARY', 'SENIOR_SECONDARY'].flatMap((stage) => bell.map(([st, en], i) => [uid(`bell:${stage}:${i + 1}`), INST, stage, i + 1, null, st, en])));

// ── Subject templates: the doc's weekly minimum per subject (doc §1: core 3–4, ENG/ECON 1–2) ──
const PERIODS_PER_WEEK = { MATH: 3, PHY: 3, CHEM: 3, CS: 3, ENG: 1, ECON: 1 };
insert('grade_subjects', ['id', 'institution_id', 'department_id', 'stream_id', 'subject_id', 'periods_per_week'],
  ['10', '11', '12'].flatMap((std) => SUBJECTS.map((code) => [uid(`template:${std}:${code}`), INST, ids.dept[std], std === '10' ? null : SCIENCE_STREAM, ids.subject[code], PERIODS_PER_WEEK[code]])));

// ── Class sections (division × subject) & enrollments ─────────────────────────
const secRows = []; const enrollRows = [];
for (const div of DIVISIONS) {
  for (const code of SUBJECTS) {
    secRows.push([ids.section(div, code), INST, ids.year, ids.dept[stdOf(div)], ids.subject[code], ids.teacherProfile[d.teacherOf[code]], div, divisionId(div)]);
  }
  for (const s of d.students.filter((x) => x.division === div)) {
    for (const code of SUBJECTS) enrollRows.push([uid(`enroll:${s.id}:${code}`), ids.studentProfile[s.id], ids.section(div, code)]);
  }
}
insert('class_sections', ['id', 'institution_id', 'academic_year_id', 'department_id', 'subject_id', 'faculty_id', 'name', 'section_id'], secRows);
insert('enrollments', ['id', 'student_id', 'class_id'], enrollRows);

// ── Timetable (faculty-led periods only; Lab/Lib/Study/PE are not class sections) ──
insert('schedules', ['id', 'class_id', 'day_of_week', 'start_time', 'end_time', 'room'],
  d.timetable.map((t) => [uid(`sched:${t.division}:${t.day}:${t.period}`), ids.section(t.division, t.subject), t.day, t.start, t.end, `Class ${t.division}`]));

// ── Attendance (week of 30 Nov – 4 Dec 2026) on each division's homeroom section ──
const attRows = []; const tally = {};
const pushAtt = (stuId, div, days) => {
  const sec = ids.section(div, HOMEROOM_SUBJECT[stdOf(div)]);
  days.forEach((status, i) => {
    attRows.push([uid(`att:${stuId}:${i}`), ids.studentProfile[stuId], sec, d.attendanceDates[i], status]);
    tally[div] ??= { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    tally[div][status]++;
  });
};
function generateDivision(div, sum) {
  const st = {};
  for (let r = 1; r <= 10; r++) st[r] = Array(5).fill('PRESENT');
  const used = new Set();
  const below = BELOW_ROLLS[div] || [];
  if (below.length !== sum.below) fail(`${div}: BELOW_ROLLS has ${below.length}, doc says ${sum.below}`);
  let a = sum.absent;
  for (const r of below) { st[r][r % 5] = 'ABSENT'; st[r][(r + 1) % 5] = 'ABSENT'; used.add(r); a -= 2; }
  // (roll 2 goes last so 12A-02, the school topper with a login, keeps a clean record)
  for (const r of [4, 6, 8, 10, 1, 3, 5, 9, 7, 2]) { if (a <= 0) break; if (used.has(r)) continue; st[r][r % 5] = 'ABSENT'; used.add(r); a--; }
  if (a !== 0) fail(`${div}: could not place all absences`);
  if (sum.excused > 0) {
    const r = [4, 8, 10, 6, 2, 1, 3, 5, 7, 9].find((x) => !used.has(x));
    for (let i = 0; i < sum.excused; i++) st[r][2 + i] = 'EXCUSED';
    used.add(r);
  }
  let l = sum.late;
  for (const r of [3, 7, 1, 9, 5, 2, 4, 6, 8, 10]) { if (l <= 0) break; if (used.has(r)) continue; st[r][r % 5] = 'LATE'; used.add(r); l--; }
  if (l !== 0) fail(`${div}: could not place all late marks`);
  return st;
}
for (const div of DIVISIONS) {
  const sum = d.summary[div];
  if (div === '10A') {
    for (const row of d.detail10A) pushAtt(row.id, '10A', row.days);
  } else {
    const st = generateDivision(div, sum);
    for (const s of d.students.filter((x) => x.division === div)) pushAtt(s.id, div, st[Number(s.roll)]);
  }
  const t = tally[div];
  if (t.PRESENT !== sum.present || t.LATE !== sum.late || t.EXCUSED !== sum.excused || t.ABSENT !== sum.absent) fail(`${div}: attendance totals ${JSON.stringify(t)} ≠ doc ${JSON.stringify(sum)}`);
}
{ // below-75% count per division (same formula as the app: (P+L)/(P+L+A), excused ignored)
  const per = {};
  for (const [, stu, sec, , status] of attRows) { per[stu] ??= { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 }; per[stu][status]++; }
  for (const div of DIVISIONS) {
    const n = d.students.filter((x) => x.division === div).filter((s) => {
      const c = per[ids.studentProfile[s.id]]; const base = c.PRESENT + c.LATE + c.ABSENT;
      return base > 0 && ((c.PRESENT + c.LATE) / base) * 100 < 75;
    }).length;
    if (n !== d.summary[div].below) fail(`${div}: ${n} students below 75% ≠ doc ${d.summary[div].below}`);
  }
}
insert('attendance', ['id', 'student_id', 'class_id', 'date', 'status'], attRows);

// ── Exams: mid-term (Oct 2026, results seeded) + term-end (14–19 Dec 2026, no marks yet) ──
const examRows = []; const markRows = [];
const midDate = { MATH: '2026-10-12', PHY: '2026-10-13', CHEM: '2026-10-14', CS: '2026-10-15', ENG: '2026-10-16', ECON: '2026-10-17' };
for (const div of DIVISIONS) {
  for (const code of SUBJECTS) {
    const mid = uid(`exam:mt:${div}:${code}`);
    examRows.push([mid, ids.section(div, code), 'Mid-Term Examination', midDate[code], 100]);
    const te = d.termExams.find((e) => e.subject === code);
    examRows.push([uid(`exam:te:${div}:${code}`), ids.section(div, code), 'Term-End Examination', te.date, 100]);
    for (const s of d.students.filter((x) => x.division === div)) {
      const m = d.midterm[s.id];
      if (!m) fail(`no mid-term row for ${s.id}`);
      if (m.marks[code] === null) continue; // AB (absent) → no marks row, so it never counts as 0 or in the average
      markRows.push([uid(`mark:${s.id}:${code}`), mid, ids.studentProfile[s.id], m.marks[code]]);
    }
  }
}
for (const [id, m] of Object.entries(d.midterm)) {
  const total = Object.values(m.marks).reduce((a, b) => a + (b || 0), 0);
  if (total !== m.total) fail(`${id}: marks sum ${total} ≠ doc total ${m.total}`);
}
insert('exams', ['id', 'class_id', 'name', 'exam_date', 'max_marks'], examRows);
insert('marks', ['id', 'exam_id', 'student_id', 'marks_obtained'], markRows);

// ── Homework ───────────────────────────────────────────────────────────────────
insert('assignments', ['id', 'class_id', 'title', 'description', 'due_date', 'file_url'],
  d.homework.map((h) => {
    if (d.teacherOf[h.subject] !== h.teacher) fail(`${h.id}: teacher ${h.teacher} does not teach ${h.subject}`);
    return [uid(`hw:${h.id}`), ids.section(h.division, h.subject), h.title, `${h.id} · Assigned ${h.assigned} · Max marks ${h.maxMarks}`, `${h.due} 23:59:00`, null];
  }));

const file = path.resolve(__dirname, '..', 'seed_greenwood_high.sql');
fs.writeFileSync(file, out.join('\n'));
console.log(`Wrote ${path.relative(process.cwd(), file)}: ${userRows.length} users, ${secRows.length} subject classes, ${DIVISIONS.length} sections, ${enrollRows.length} enrollments, ${d.timetable.length} schedule slots, ${attRows.length} attendance rows, ${examRows.length} exams, ${markRows.length} marks, ${d.homework.length} assignments`);
