/** Greenwood High School (SCH-001) test dataset — loaded INTO School A (Greenwood International School). Shared by its API + E2E specs. */
const { load } = require('../../database/tools/gwh-dataset');

const DOMAIN = 'greenwoodschool.edu';
const data = load(); // parsed from docs/greenwood_high_school_test_dataset.md (single source of truth)

/** Only these 3 students (one per standard) have login access — keep in sync with database/tools/gen-greenwood-high.js. */
const LOGIN_STUDENTS = ['STU-10A-05', 'STU-11B-05', 'STU-12A-02'];
const studentEmail = (id) => `${id.toLowerCase()}@${DOMAIN}`;

const GWH = {
  admin: 'admin.a@edugrid.test', // School A's existing admin manages the merged school
  teachers: Object.fromEntries(data.teachers.map((t) => [t.id, t.email])), // TCH-01 → r.menon@…
  loginStudents: LOGIN_STUDENTS.map(studentEmail),
};

module.exports = { GWH, LOGIN_STUDENTS, studentEmail, data, DOMAIN };
