/**
 * Parser for docs/greenwood_high_school_test_dataset.md — the single source of truth for the
 * "Greenwood High School" (SCH-001) test dataset. Used by database/tools/gen-greenwood-high.js
 * (seed generator) and by tests/api/greenwood-high.spec.js (assertions).
 *
 * Pure Node (no dependencies). Everything is derived from the markdown tables.
 */
const fs = require('fs');
const path = require('path');

const DOC = path.resolve(__dirname, '..', '..', 'docs', 'greenwood_high_school_test_dataset.md');

const DIVISIONS = ['10A', '10B', '10C', '11A', '11B', '11C', '12A', '12B', '12C'];
const SUBJECTS = ['MATH', 'PHY', 'CHEM', 'CS', 'ENG', 'ECON'];
const strip = (s) => s.replace(/`/g, '').replace(/\*/g, '').trim();

/** Split the markdown into [{ heading, rows: string[][] }] — one entry per table. */
function tables(md) {
  const out = [];
  let heading = '';
  let cur = null;
  for (const line of md.split(/\r?\n/)) {
    if (/^#{1,6}\s/.test(line)) { heading = line.replace(/^#+\s*/, '').trim(); cur = null; continue; }
    if (/^\|/.test(line)) {
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // separator
      if (!cur) { cur = { heading, rows: [] }; out.push(cur); }
      cur.rows.push(cells);
    } else if (line.trim() === '') { cur = null; }
  }
  return out;
}

function load(file = DOC) {
  const md = fs.readFileSync(file, 'utf8');
  const all = tables(md);
  const byHeading = (re) => all.filter((t) => re.test(t.heading));

  // ── §1 Teachers & subjects ──
  const tTeachers = byHeading(/^Teachers/)[0].rows.slice(1);
  const teachers = tTeachers.map((r) => ({
    id: strip(r[0]), name: strip(r[1]), email: strip(r[2]),
    subjects: strip(r[3]).split(',').map((s) => s.trim()), role: strip(r[4]), maxLoad: Number(r[5]),
  }));
  const tSubjects = byHeading(/^Subjects/)[0].rows.slice(1);
  const subjects = tSubjects.map((r) => ({ id: strip(r[0]), code: strip(r[1]), name: strip(r[2]), teacher: strip(r[4]) }));
  const teacherOf = Object.fromEntries(subjects.map((s) => [s.code, s.teacher]));

  // ── §2 Roster ──
  const students = [];
  for (const t of byHeading(/Standard \(/)) {
    const header = t.rows[0];
    for (const row of t.rows.slice(1)) {
      for (let c = 1; c < row.length; c++) {
        const m = /`(STU-(\d+)([A-C])-(\d+))`\s+(.+)$/.exec(row[c]);
        if (!m) throw new Error(`Bad roster cell: ${row[c]}`);
        const division = `${m[2]}${m[3]}`;
        if (!header[c].startsWith(division)) throw new Error(`Roster column mismatch ${header[c]} vs ${division}`);
        students.push({ id: m[1], standard: m[2], division, roll: m[4], name: m[5].trim() });
      }
    }
  }

  // ── §3 Timetable ──
  const periods = { P1: ['08:30', '09:20'], P2: ['09:20', '10:10'], P3: ['10:30', '11:20'], P4: ['11:20', '12:10'], P5: ['13:00', '13:50'], P6: ['13:50', '14:40'] };
  const DAY = { Mon: 'MONDAY', Tue: 'TUESDAY', Wed: 'WEDNESDAY', Thu: 'THURSDAY', Fri: 'FRIDAY' };
  const tt = byHeading(/Master Weekly Timetable/)[0].rows;
  const ttHead = tt[0].map(strip);
  const timetable = []; // faculty-led slots only
  for (const row of tt.slice(1)) {
    const day = DAY[strip(row[0])];
    const period = strip(row[1]);
    for (let c = 2; c < row.length; c++) {
      const m = /^(\w+)\s+\((T\d)\)$/.exec(strip(row[c]));
      if (!m) continue; // Lab / Lib / Study / PE
      timetable.push({ division: ttHead[c], day, period, start: periods[period][0], end: periods[period][1], subject: m[1], teacherLegend: m[2] });
    }
  }

  // ── §4 Homework ──
  const homework = byHeading(/Homework & Assignments/)[0].rows.slice(1).map((r) => ({
    id: strip(r[0]), division: strip(r[1]), subject: strip(r[2]), teacher: strip(r[3]), title: strip(r[4]).replace(/\s+/g, ' '),
    assigned: strip(r[5]), due: strip(r[6]), maxMarks: Number(r[7]), breakdown: strip(r[8]),
  }));

  // ── §5 Attendance ──
  const CODE = { P: 'PRESENT', A: 'ABSENT', L: 'LATE', E: 'EXCUSED' };
  const detail10A = byHeading(/Detailed Daily Log Sample/)[0].rows.slice(1).map((r) => ({
    id: strip(r[0]), days: r.slice(2, 7).map((c) => CODE[strip(c)]),
  }));
  const attendanceDates = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
  const summary = {};
  for (const r of byHeading(/School-Wide Weekly Attendance Summary/)[0].rows.slice(1)) {
    const d = strip(r[0]);
    if (!DIVISIONS.includes(d)) continue;
    summary[d] = { students: Number(r[1]), present: Number(r[3]), late: Number(r[4]), excused: Number(r[5]), absent: Number(r[6]), avg: parseFloat(r[7]), below: Number(r[8]) };
  }

  // ── §7 Term-end exams ──
  const termExams = byHeading(/Term-End Exam Schedule/)[0].rows.slice(1).map((r) => ({ id: strip(r[0]), date: strip(r[1]), subject: strip(r[3]) }));

  // ── §8 Mid-term marks ──
  const midterm = {}; // studentId -> { MATH: 92 | null (AB) ... , _total, _pct, _status }
  for (const t of byHeading(/^(10th|11th|12th) Standard — Class/)) {
    const head = t.rows[0].map(strip);
    for (const r of t.rows.slice(1)) {
      const rec = { name: strip(r[1]), marks: {} };
      for (const code of SUBJECTS) {
        const v = strip(r[head.indexOf(code)]);
        rec.marks[code] = v === 'AB' ? null : Number(v);
      }
      rec.total = Number(strip(r[head.findIndex((h) => h.startsWith('Total'))]));
      rec.pct = parseFloat(r[head.indexOf('%')]);
      rec.grade = strip(r[head.indexOf('Grade')]);
      rec.status = strip(r[head.indexOf('Status')]);
      midterm[strip(r[0])] = rec;
    }
  }

  return { teachers, subjects, teacherOf, students, timetable, periods, homework, detail10A, attendanceDates, summary, termExams, midterm };
}

module.exports = { load, DOC, DIVISIONS, SUBJECTS };
