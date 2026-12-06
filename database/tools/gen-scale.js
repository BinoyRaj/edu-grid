/**
 * Generates database/seed_scale.sql — a full-size demo school for checking how Classes & Timetable
 * behave at scale. Loaded by `php database/install.php --fresh --seed=scale` (STG seed + this file).
 *
 *   node database/tools/gen-scale.js
 *
 * School C "Sunrise Scale Academy" (separate institution; admin.c@edugrid.test / TestPass@123):
 *   14 grades (LKG–12) × 13 sections (A–M) = 182 sections, each with a class teacher and a home room.
 *   LKG/UKG run a half day (4 periods, until 11:30); Grades 1–12 run 8 periods.
 *   Grades 11–12: sections A–E Science, F–I Commerce, J–M Humanities.
 *   Timetables are generated per section and teachers are assigned greedily so no teacher is ever
 *   double-booked and nobody exceeds MAX_LOAD periods a week.
 *   A handful of gaps are left ON PURPOSE (see DELIBERATE_GAPS) so setup checks have something to show.
 * Only the admin can log in; teachers/students have a locked password hash. NEVER load into PRODUCTION.
 * The output is generated (and git-ignored) — re-run this script instead of editing it.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const INST = '33333333-3333-4333-8333-333333333333';
const YEAR = 'c5000000-0000-4000-8000-000000000001';
const PASSWORD_HASH = '$2y$12$VG3JEYmNAoByeUQVb6mcxO.6S0oWZ.YExDOV89ZU/4Vx7M0pYlA8u'; // TestPass@123
const LOCKED_HASH = '!login-disabled';
const STUDENTS_PER_SECTION = 20;
const MAX_LOAD = 30;
const LETTERS = 'ABCDEFGHIJKLM'.split('');
const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];
const KG_PERIODS = [['08:30', '09:10'], ['09:10', '09:50'], ['10:10', '10:50'], ['10:50', '11:30']];
const FULL_PERIODS = [['08:30', '09:15'], ['09:15', '10:00'], ['10:00', '10:45'], ['11:00', '11:45'],
  ['11:45', '12:30'], ['13:10', '13:55'], ['13:55', '14:40'], ['14:40', '15:25']];
// Deliberate setup gaps (so the overview's issue counts are non-zero): [section label, subject code].
const DELIBERATE_GAPS = { noTeacher: [['7-M', 'SKT'], ['9-L', 'IT']], unscheduled: [['4-K', 'ART']] };

const uid = (key) => {
  const h = crypto.createHash('sha1').update(`scale:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const out = [];
const insert = (table, cols, rows, chunk = 200) => {
  for (let i = 0; i < rows.length; i += chunk) {
    out.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES\n${rows.slice(i, i + chunk).map((r) => `(${r.map(q).join(', ')})`).join(',\n')};\n`);
  }
};

// ── Grades ──
const GRADES = [['LKG', 'LKG'], ['UKG', 'UKG'], ...Array.from({ length: 12 }, (_, i) => [`Grade ${i + 1}`, `G${i + 1}`])]
  .map(([name, code], i) => {
    const rank = i + 1;
    const stage = rank <= 2 ? 'PRE_PRIMARY' : rank <= 7 ? 'PRIMARY' : rank <= 10 ? 'MIDDLE' : rank <= 12 ? 'SECONDARY' : 'SENIOR_SECONDARY';
    return { id: uid(`grade:${code}`), name, code, rank, stage, short: rank === 1 ? 'LKG' : rank === 2 ? 'UKG' : String(rank - 2) };
  });

// ── Subject departments & subjects ──
const DEPTS = { LANG: 'Languages', MATH: 'Mathematics', SCI: 'Sciences', SOC: 'Social Sciences', COMM: 'Commerce', ARTS: 'Arts & Physical Education', COMP: 'Computing', EY: 'Early Years' };
const SUBJ = { // code: [name, dept]
  ENG: ['English', 'LANG'], HIN: ['Hindi', 'LANG'], SKT: ['Sanskrit', 'LANG'], MAT: ['Mathematics', 'MATH'], NUM: ['Numeracy', 'EY'],
  EVS: ['Environmental Studies', 'SCI'], SCI: ['Science', 'SCI'], PHY: ['Physics', 'SCI'], CHE: ['Chemistry', 'SCI'], BIO: ['Biology', 'SCI'],
  SST: ['Social Science', 'SOC'], HIS: ['History', 'SOC'], POL: ['Political Science', 'SOC'], GEO: ['Geography', 'SOC'], ECO: ['Economics', 'SOC'],
  ACC: ['Accountancy', 'COMM'], BST: ['Business Studies', 'COMM'], CMP: ['Computer Studies', 'COMP'], IT: ['Information Technology', 'COMP'],
  ART: ['Art & Craft', 'ARTS'], PE: ['Physical Education', 'ARTS'], RHY: ['Rhymes & Play', 'EY'],
};
// Weekly periods per subject — sums to 20 (KG) or 40 (Grades 1–12).
const PLAN = (g, stream) => {
  if (g.stage === 'PRE_PRIMARY') return { ENG: 5, NUM: 5, EVS: 4, RHY: 3, ART: 3 };
  if (g.rank <= 4) return { ENG: 8, HIN: 6, MAT: 8, EVS: 6, CMP: 3, ART: 4, PE: 5 };
  if (g.stage === 'PRIMARY') return { ENG: 7, HIN: 6, MAT: 8, SCI: 6, SST: 5, CMP: 3, ART: 2, PE: 3 };
  if (g.stage === 'MIDDLE') return { ENG: 6, HIN: 5, SKT: 3, MAT: 8, SCI: 7, SST: 6, CMP: 3, PE: 2 };
  if (g.stage === 'SECONDARY') return { ENG: 6, HIN: 5, MAT: 8, SCI: 8, SST: 7, IT: 3, PE: 3 };
  if (stream === 'SCI') return { ENG: 6, PHY: 8, CHE: 8, MAT: 8, BIO: 6, PE: 4 };
  if (stream === 'COM') return { ENG: 6, ACC: 8, BST: 8, ECO: 8, MAT: 6, PE: 4 };
  return { ENG: 6, HIS: 8, POL: 8, GEO: 7, ECO: 7, PE: 4 };
};
const STREAMS = { SCI: 'Science', COM: 'Commerce', HUM: 'Humanities' };
const streamOf = (g, letter) => (g.stage !== 'SENIOR_SECONDARY' ? null : 'ABCDE'.includes(letter) ? 'SCI' : 'FGHI'.includes(letter) ? 'COM' : 'HUM');

// ── Names (fictional) ──
const FIRST = ['Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan', 'Ananya', 'Diya', 'Saanvi', 'Aadhya', 'Myra', 'Anika', 'Navya', 'Kiara', 'Pari', 'Riya', 'Kabir', 'Rohan', 'Meera', 'Tara', 'Neel', 'Zoya', 'Ira', 'Dev', 'Arnav', 'Siya'];
const LAST = ['Sharma', 'Verma', 'Iyer', 'Nair', 'Reddy', 'Patel', 'Gupta', 'Menon', 'Das', 'Rao', 'Kulkarni', 'Joshi', 'Singh', 'Khan', 'Fernandes', 'Bose', 'Pillai', 'Chopra', 'Mehta', 'Desai'];
const name = (i) => `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;

// ── Build sections, their timetables and teacher assignments ──
const rooms = { PRE_PRIMARY: 'K', PRIMARY: 'P', MIDDLE: 'M', SECONDARY: 'S', SENIOR_SECONDARY: 'H' };
const roomSeq = {};
const sections = []; const classes = []; const slots = [];
const teachers = []; // { id, subject, busy:Set("DAY|start"), load, n }
const teacherFor = (subject, needs) => {
  let t = teachers.find((x) => x.subject === subject && x.load + needs.length <= MAX_LOAD && needs.every((k) => !x.busy.has(k)));
  if (!t) { t = { subject, busy: new Set(), load: 0, n: teachers.length + 1 }; t.id = uid(`teacher:${t.n}`); teachers.push(t); }
  needs.forEach((k) => t.busy.add(k)); t.load += needs.length;
  return t;
};
const isGap = (list, label, code) => list.some(([l, c]) => l === label && c === code);

GRADES.forEach((g, gi) => {
  const periods = g.stage === 'PRE_PRIMARY' ? KG_PERIODS : FULL_PERIODS;
  LETTERS.forEach((letter, li) => {
    const stream = streamOf(g, letter);
    const label = `${g.short}-${letter}`;
    roomSeq[g.stage] = (roomSeq[g.stage] || 100) + 1;
    const sec = { id: uid(`section:${label}`), grade: g, letter, label, stream, room: `${rooms[g.stage]}-${roomSeq[g.stage]}` };
    sections.push(sec);
    // Spread the subject periods over the week, rotated per section so parallel sections differ.
    const bag = Object.entries(PLAN(g, stream)).flatMap(([code, n]) => Array(n).fill(code));
    const cells = DAYS.flatMap((day) => periods.map((p) => ({ day, p })));
    const shift = (li * 7 + gi * 3) % bag.length;
    const order = bag.map((_, i) => bag[(i * 7 + shift) % bag.length]); // stride 7 interleaves subjects across days
    const bySubject = {};
    cells.forEach((cell, i) => { (bySubject[order[i]] ??= []).push(cell); });
    for (const [code, cs] of Object.entries(bySubject)) {
      const classId = uid(`class:${label}:${code}`);
      const needs = cs.map((c) => `${c.day}|${c.p[0]}`);
      const teacher = isGap(DELIBERATE_GAPS.noTeacher, label, code) ? null : teacherFor(code, needs);
      classes.push({ id: classId, sec, code, teacher });
      if (!isGap(DELIBERATE_GAPS.unscheduled, label, code)) {
        cs.forEach((c) => slots.push([uid(`slot:${label}:${c.day}:${c.p[0]}`), classId, c.day, c.p[0], c.p[1], sec.room]));
      }
    }
    // Class teacher: the teacher with the most periods in this section who isn't class teacher elsewhere.
    const ranked = classes.filter((c) => c.sec === sec && c.teacher).sort((a, b) => b.teacher.load - a.teacher.load);
    const ct = ranked.find((c) => !c.teacher.classTeacherOf) || ranked[0];
    ct.teacher.classTeacherOf = label;
    sec.classTeacher = ct.teacher.id;
  });
});

// ── Emit SQL ──
out.push(`-- ════════════════════════════════════════════════════════════════════
-- GENERATED by database/tools/gen-scale.js — DO NOT EDIT; re-run the script.
-- School C "Sunrise Scale Academy": ${GRADES.length} grades, ${sections.length} sections, ${classes.length} subject classes,
-- ${slots.length} timetable slots, ${teachers.length} teachers, ${sections.length * STUDENTS_PER_SECTION} students.
-- Login: admin.c@edugrid.test / TestPass@123 (everyone else is data-only). NEVER load into PRODUCTION.
-- ════════════════════════════════════════════════════════════════════
`);
insert('institutions', ['id', 'name', 'subdomain', 'plan_tier', 'is_assignments_enabled', 'is_fees_enabled', 'is_library_enabled', 'is_transport_enabled', 'is_hostel_enabled', 'is_notices_enabled'],
  [[INST, 'Sunrise Scale Academy', 'sunrise', 'ENTERPRISE', 1, 0, 0, 0, 0, 1]]);
insert('academic_years', ['id', 'institution_id', 'name', 'start_date', 'end_date', 'is_active'], [[YEAR, INST, '2026-2027', '2026-06-01', '2027-03-31', 1]]);
insert('departments', ['id', 'institution_id', 'name', 'code', 'kind', 'stage', 'sort_order'], [
  ...Object.entries(DEPTS).map(([code, n]) => [uid(`dept:${code}`), INST, n, code, 'DEPARTMENT', null, 0]),
  ...GRADES.map((g) => [g.id, INST, g.name, g.code, 'GRADE', g.stage, g.rank]),
]);
insert('subjects', ['id', 'institution_id', 'department_id', 'name', 'code', 'credits'],
  Object.entries(SUBJ).map(([code, [n, d]]) => [uid(`subject:${code}`), INST, uid(`dept:${d}`), n, code, 3]));
insert('streams', ['id', 'institution_id', 'name', 'code'], Object.entries(STREAMS).map(([code, n]) => [uid(`stream:${code}`), INST, n, code]));
insert('bell_periods', ['id', 'institution_id', 'stage', 'period_no', 'label', 'start_time', 'end_time'],
  ['PRE_PRIMARY', 'PRIMARY', 'MIDDLE', 'SECONDARY', 'SENIOR_SECONDARY'].flatMap((stage) => (stage === 'PRE_PRIMARY' ? KG_PERIODS : FULL_PERIODS)
    .map(([st, en], i) => [uid(`bell:${stage}:${i + 1}`), INST, stage, i + 1, null, st, en])));
insert('timetable_settings', ['institution_id', 'max_teacher_periods', 'include_saturday'], [[INST, MAX_LOAD, 0]]);
insert('grade_subjects', ['id', 'institution_id', 'department_id', 'stream_id', 'subject_id', 'periods_per_week'],
  GRADES.flatMap((g) => (g.stage === 'SENIOR_SECONDARY' ? Object.keys(STREAMS) : [null]).flatMap((st) => Object.entries(PLAN(g, st))
    .map(([code, n]) => [uid(`template:${g.code}:${st}:${code}`), INST, g.id, st ? uid(`stream:${st}`) : null, uid(`subject:${code}`), n]))));

const users = [[uid('user:admin'), INST, 'admin.c@edugrid.test', PASSWORD_HASH, 'Farah Siddiqui', 'ADMIN', 0]];
teachers.forEach((t) => users.push([uid(`tuser:${t.n}`), INST, `teacher${String(t.n).padStart(3, '0')}@sunrise.edugrid.test`, LOCKED_HASH, name(t.n * 7 + 3), 'FACULTY', 0]));
const students = [];
sections.forEach((sec, si) => {
  for (let r = 1; r <= STUDENTS_PER_SECTION; r++) {
    const n = si * STUDENTS_PER_SECTION + r;
    students.push({ id: uid(`student:${n}`), user: uid(`suser:${n}`), n, sec });
    users.push([uid(`suser:${n}`), INST, `stu${String(n).padStart(5, '0')}@sunrise.edugrid.test`, LOCKED_HASH, name(n), 'STUDENT', 0]);
  }
});
insert('users', ['id', 'institution_id', 'email', 'password_hash', 'name', 'role', 'must_change_password'], users);
insert('faculty_profiles', ['id', 'user_id', 'department_id', 'employee_id'],
  teachers.map((t) => [t.id, uid(`tuser:${t.n}`), uid(`dept:${SUBJ[t.subject][1]}`), `SSA-T${String(t.n).padStart(3, '0')}`]));
insert('student_profiles', ['id', 'user_id', 'department_id', 'enrollment_number', 'batch'],
  students.map((s) => [s.id, s.user, s.sec.grade.id, `SSA-${String(s.n).padStart(5, '0')}`, s.sec.label]));
insert('sections', ['id', 'institution_id', 'academic_year_id', 'department_id', 'name', 'stream_id', 'class_teacher_id', 'home_room', 'capacity'],
  sections.map((s) => [s.id, INST, YEAR, s.grade.id, s.letter, s.stream ? uid(`stream:${s.stream}`) : null, s.classTeacher, s.room, 40]));
insert('class_sections', ['id', 'institution_id', 'academic_year_id', 'department_id', 'subject_id', 'faculty_id', 'name', 'section_id'],
  classes.map((c) => [c.id, INST, YEAR, c.sec.grade.id, uid(`subject:${c.code}`), c.teacher ? c.teacher.id : null, c.sec.label, c.sec.id]));
insert('enrollments', ['id', 'student_id', 'class_id'],
  students.flatMap((s) => classes.filter((c) => c.sec === s.sec).map((c) => [uid(`enroll:${s.n}:${c.code}`), s.id, c.id])), 500);
insert('schedules', ['id', 'class_id', 'day_of_week', 'start_time', 'end_time', 'room'], slots, 500);

// Self-checks: no teacher double-booked, loads within limit.
const seen = new Set();
for (const c of classes) {
  if (!c.teacher) continue;
  for (const s of slots.filter((x) => x[1] === c.id)) {
    const k = `${c.teacher.id}|${s[2]}|${s[3]}`;
    if (seen.has(k)) throw new Error(`teacher clash ${k}`);
    seen.add(k);
  }
}
if (teachers.some((t) => t.load > MAX_LOAD)) throw new Error('teacher over max load');

const file = path.resolve(__dirname, '..', 'seed_scale.sql');
fs.writeFileSync(file, out.join('\n'));
console.log(`Wrote ${path.relative(process.cwd(), file)} (${(fs.statSync(file).size / 1048576).toFixed(1)} MB): ${sections.length} sections, ${classes.length} subject classes, ${slots.length} slots, ${teachers.length} teachers, ${students.length} students`);
