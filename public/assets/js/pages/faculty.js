/** Faculty dashboard: attendance, marks entry, assignments, timetable. */
import { get, post, upload, del, ApiError } from '../api.js';
import { h, card, stat, dataTable, formModal, toast, badge, fmt, icon, emptyState, confirmDialog, options, errorBox, toFormData } from '../ui.js';
import { closedBanner, upcomingBreaksCard } from '../calendar-widgets.js';
import { renderCalendar } from './calendar.js';
import { bootLayout } from '../layout.js';
import { soleSubject, timetableViews, birthdayCard, birthdaysWidget, noticesWidget, loadEngagement, todaysClasses } from '../widgets.js';

const STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'];

async function renderOverview(root, ctx) {
  const [data, eng, closed, breaks] = await Promise.all([get('faculty/classes'), loadEngagement(ctx.modules), closedBanner(), upcomingBreaksCard()]);
  const totalStudents = data.classes.reduce((s, c) => s + c.student_count, 0);
  const one = soleSubject(data.classes);   // a one-subject teacher doesn't need the subject repeated everywhere
  root.append(
    closed,
    eng.birthdays?.is_my_birthday ? birthdayCard(ctx.me.user.name) : null,
    h('div', { class: 'grid grid-cols-2 gap-4 lg:grid-cols-4' },
      stat('My classes', data.classes.length, { iconName: 'building', tone: 'brand' }),
      stat('Students', totalStudents, { iconName: 'users', tone: 'sky' }),
      stat('Low attendance', data.low_attendance.length, { iconName: 'alert', tone: data.low_attendance.length ? 'red' : 'green' }),
      stat('Weekly periods', data.timetable.length, { iconName: 'clock', tone: 'violet' })),
    h('div', { class: 'grid gap-6 lg:grid-cols-3' },
      h('div', { class: 'space-y-6 lg:col-span-2' },
        card({
          title: 'My classes', subtitle: data.academic_year ? `Academic year ${data.academic_year.name}` : '', id: 'my-classes',
          body: data.classes.length ? h('div', { class: 'grid gap-3 sm:grid-cols-2' }, data.classes.map((c) => h('div', { class: 'rounded-2xl bg-white p-4 ring-1 ring-slate-100' },
            h('div', { class: 'text-sm font-semibold text-slate-900' }, one ? c.name : `${c.name} · ${c.subject_name}`),
            h('div', { class: 'text-xs text-slate-500' }, `${c.student_count} students · ${c.department_name}`),
            h('div', { class: 'mt-3 flex gap-2' },
              h('a', { href: `#/attendance?class=${c.id}`, class: 'btn-soft' }, 'Attendance'),
              h('a', { href: '#/marks', class: 'btn-secondary' }, 'Marks'))))) : emptyState('No classes assigned to you this year.', 'building'),
        }),
        card({
          id: 'low-attendance', title: 'Low-attendance students', subtitle: 'Below 75% in your classes', bodyClass: '',
          body: dataTable({ rows: data.low_attendance, empty: 'No students below 75%.', emptyIcon: 'check', columns: [
            { label: 'Student', key: 'name' }, { label: 'Class', key: 'class_label' }, { label: 'Attendance', render: (r) => badge(fmt.pct(r.percentage), 'red') }] }),
        })),
      h('div', { class: 'space-y-6' },
        todaysClasses(data.timetable, { hideSubject: one }),
        breaks,
        eng.birthdays ? birthdaysWidget(eng.birthdays) : null,
        eng.notices ? noticesWidget(eng.notices) : null)),
  );
}

async function renderAttendance(root) {
  const data = await get('faculty/classes');
  if (!data.classes.length) { root.append(card({ body: emptyState('No classes assigned to you this year.', 'building') })); return; }
  const preselect = new URLSearchParams(window.location.hash.split('?')[1] || '').get('class');
  const classSel = h('select', { id: 'att-class', class: 'input' }, data.classes.map((c) => h('option', { value: c.id, selected: c.id === preselect }, soleSubject(data.classes) ? c.name : `${c.name} · ${c.subject_name}`)));
  const dateInput = h('input', { type: 'date', id: 'att-date', class: 'input', value: fmt.today(), max: fmt.today() });
  const rosterEl = h('div', { id: 'att-roster' });
  const saveBtn = h('button', { type: 'button', class: 'btn-primary', id: 'att-save' }, icon('check'), 'Save attendance');
  const allPresent = h('button', { type: 'button', class: 'btn-secondary', id: 'att-all-present' }, 'Mark all present');
  let roster = [];
  const state = new Map();

  const renderRoster = () => {
    if (!roster.length) { rosterEl.replaceChildren(emptyState('No students enrolled in this class.', 'users')); return; }
    rosterEl.replaceChildren(h('ul', { class: 'divide-y divide-slate-100' }, roster.map((s) => {
      const btns = STATUSES.map((st) => h('button', {
        type: 'button', class: 'status-btn', 'data-student': s.student_id, 'data-status': st, 'aria-pressed': String(state.get(s.student_id) === st),
        'aria-label': `${fmt.title(st)}: ${s.name}`,
        onclick: () => { state.set(s.student_id, st); renderRoster(); },
      }, st[0]));
      return h('li', { class: 'flex flex-wrap items-center justify-between gap-3 py-3', 'data-student-row': s.student_id },
        h('div', { class: 'min-w-0' },
          h('div', { class: 'font-medium text-slate-900' }, s.name),
          h('div', { class: 'text-xs text-slate-500' }, s.enrollment_number, ' · ', h('span', { class: s.is_low ? 'font-semibold text-rose-600' : '' }, `Attendance ${fmt.pct(s.attendance_percentage)}`))),
        h('div', { class: 'flex gap-1.5', role: 'group', 'aria-label': `Status for ${s.name}` }, btns));
    })));
  };

  const load = async () => {
    rosterEl.replaceChildren(h('div', { class: 'skeleton h-24' }));
    try {
      const r = await get('faculty/attendance', { class_id: classSel.value, date: dateInput.value });
      roster = r.students;
      state.clear();
      roster.forEach((s) => s.status && state.set(s.student_id, s.status));
      renderRoster();
    } catch (e) { rosterEl.replaceChildren(errorBox(e)); }
  };
  classSel.addEventListener('change', load);
  dateInput.addEventListener('change', load);
  allPresent.addEventListener('click', () => { roster.forEach((s) => state.set(s.student_id, 'PRESENT')); renderRoster(); });
  saveBtn.addEventListener('click', async () => {
    const records = roster.filter((s) => state.has(s.student_id)).map((s) => ({ student_id: s.student_id, status: state.get(s.student_id) }));
    if (!records.length) { toast('Mark at least one student', 'error'); return; }
    saveBtn.disabled = true;
    try { await post('faculty/attendance', { class_id: classSel.value, date: dateInput.value, records }); toast('Attendance saved'); await load(); } catch (e) { toast(e.message, 'error'); } finally { saveBtn.disabled = false; }
  });

  root.append(card({
    id: 'attendance-card', title: 'Daily attendance', subtitle: 'P = Present · A = Absent · L = Late · E = Excused',
    body: h('div', { class: 'space-y-4' },
      h('div', { class: 'grid gap-3 sm:grid-cols-2' }, h('div', {}, h('label', { class: 'label', for: 'att-class' }, 'Class'), classSel), h('div', {}, h('label', { class: 'label', for: 'att-date' }, 'Date'), dateInput)),
      rosterEl,
      h('div', { class: 'flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end' }, allPresent, saveBtn)),
  }));
  await load();
}

async function renderMarks(root) {
  const exams = (await get('faculty/marks')).items;
  if (!exams.length) { root.append(card({ body: emptyState('No exams for your classes yet. Exams are created by the institution admin.', 'clipboard') })); return; }
  const examSel = h('select', { id: 'marks-exam', class: 'input' }, exams.map((e) => h('option', { value: e.id }, `${e.name} · ${soleSubject(exams) ? e.class_name : `${e.subject_name} (${e.class_name})`} — ${fmt.date(e.exam_date)}${e.year_is_active ? '' : ' [archived]'}`)));
  const body = h('div', { id: 'marks-roster' });
  const errorEl = h('div', { id: 'marks-error', class: 'alert-error', role: 'alert', hidden: true });
  const saveBtn = h('button', { type: 'button', class: 'btn-primary', id: 'marks-save' }, icon('check'), 'Save marks');
  let current = null;

  const load = async () => {
    errorEl.hidden = true;
    body.replaceChildren(h('div', { class: 'skeleton h-24' }));
    current = await get('faculty/marks', { exam_id: examSel.value });
    saveBtn.disabled = current.exam.read_only;
    body.replaceChildren(
      h('p', { class: 'mb-3 text-sm text-slate-500' }, `Maximum marks: `, h('strong', { id: 'marks-max' }, String(current.exam.max_marks)), current.exam.read_only ? ' · Archived year (read-only)' : ''),
      current.students.length ? h('ul', { class: 'divide-y divide-slate-100' }, current.students.map((s) => {
        const input = h('input', {
          type: 'number', class: 'input w-28 text-right', min: 0, max: current.exam.max_marks, step: '0.5', inputmode: 'decimal',
          'data-student-id': s.student_id, 'aria-label': `Marks for ${s.name}`, disabled: current.exam.read_only,
          value: s.marks_obtained === null ? '' : fmt.num(s.marks_obtained),
        });
        const pct = h('span', { class: 'w-14 text-right text-xs text-slate-500' }, s.marks_obtained === null ? '' : fmt.pct(Math.round((s.marks_obtained / current.exam.max_marks) * 1000) / 10));
        input.addEventListener('input', () => {
          const v = Number(input.value);
          const bad = input.value !== '' && (Number.isNaN(v) || v < 0 || v > current.exam.max_marks);
          input.setAttribute('aria-invalid', String(bad));
          pct.textContent = input.value === '' || bad ? '' : fmt.pct(Math.round((v / current.exam.max_marks) * 1000) / 10);
        });
        return h('li', { class: 'flex items-center justify-between gap-3 py-2.5' },
          h('div', { class: 'min-w-0' }, h('div', { class: 'font-medium text-slate-900' }, s.name), h('div', { class: 'text-xs text-slate-500' }, s.enrollment_number)),
          h('div', { class: 'flex items-center gap-3' }, pct, input, h('span', { class: 'text-sm text-slate-400' }, `/ ${current.exam.max_marks}`)));
      })) : emptyState('No students enrolled.', 'users'));
  };

  saveBtn.addEventListener('click', async () => {
    errorEl.hidden = true;
    const marks = [...body.querySelectorAll('input[data-student-id]')].filter((i) => i.value !== '').map((i) => ({ student_id: i.dataset.studentId, marks_obtained: Number(i.value) }));
    if (!marks.length) { toast('Enter at least one mark', 'error'); return; }
    // The server re-validates 0 ≤ marks ≤ max_marks and rejects the whole batch otherwise.
    saveBtn.disabled = true;
    try {
      await post('faculty/marks', { exam_id: examSel.value, marks });
      toast('Marks saved successfully');
      await load();
    } catch (e) {
      errorEl.textContent = e instanceof ApiError ? e.message : 'Could not save marks';
      errorEl.hidden = false;
      for (const [k] of Object.entries(e.details || {})) {
        const idx = Number(k.split('.')[1]);
        const inp = body.querySelector(`input[data-student-id="${CSS.escape(marks[idx]?.student_id || '')}"]`);
        inp?.setAttribute('aria-invalid', 'true');
      }
    } finally { saveBtn.disabled = current?.exam.read_only; }
  });
  examSel.addEventListener('change', load);

  root.append(card({
    id: 'marks-card', title: 'Exam marks entry', subtitle: 'Marks must be between 0 and the exam maximum',
    body: h('div', { class: 'space-y-4' }, h('div', {}, h('label', { class: 'label', for: 'marks-exam' }, 'Exam'), examSel), errorEl, body,
      h('div', { class: 'flex justify-end border-t border-slate-100 pt-4' }, saveBtn)),
  }));
  await load();
}

async function renderAssignments(root, ctx) {
  const [list, classes] = await Promise.all([get('faculty/assignments'), get('faculty/classes')]);
  const post_ = () => formModal({
    title: 'Post assignment', id: 'assignment-form', submitText: 'Post', successMessage: 'Assignment posted',
    fields: [
      { name: 'class_id', label: 'Class', type: 'select', required: true, full: true, placeholder: 'Choose…', options: options(classes.classes, 'id', (c) => (soleSubject(classes.classes) ? c.name : `${c.name} · ${c.subject_name}`)) },
      { name: 'title', label: 'Title', required: true, full: true },
      { name: 'description', label: 'Instructions', type: 'textarea', full: true },
      { name: 'due_date', label: 'Due', type: 'datetime-local', required: true },
      { name: 'file', label: 'Attachment (PDF/image, ≤5 MB)', type: 'file', accept: '.pdf,image/png,image/jpeg,image/webp' },
    ],
    onSubmit: async (v) => { await upload('faculty/assignments', toFormData(v)); ctx.rerender(); },
  });
  root.append(card({
    id: 'assignments-card', title: 'Assignments', bodyClass: '',
    actions: h('button', { type: 'button', class: 'btn-primary', id: 'assignment-add-btn', onclick: post_, disabled: !classes.classes.length }, icon('plus'), 'Post assignment'),
    body: dataTable({ rows: list.items, empty: 'No assignments posted yet.', emptyIcon: 'clipboard', columns: [
      { label: 'Title', render: (a) => h('div', {}, h('div', { class: 'font-medium text-slate-900' }, a.title), h('div', { class: 'text-xs text-slate-500' }, soleSubject(list.items) ? a.class_name : `${a.subject_name} · ${a.class_name}`)) },
      { label: 'Due', render: (a) => fmt.datetime(a.due_date) },
      { label: 'File', render: (a) => (a.file_url ? h('a', { href: a.file_url, target: '_blank', rel: 'noopener', class: 'font-medium text-brand-600 hover:underline' }, 'View') : '—') },
      { label: '', render: (a) => h('button', { type: 'button', class: 'btn-icon btn-ghost text-rose-600', 'aria-label': 'Delete assignment', onclick: async () => {
        if (!(await confirmDialog(`Delete "${a.title}"?`))) return;
        await del('faculty/assignments', { id: a.id }); toast('Assignment deleted'); ctx.rerender();
      } }, icon('trash')) }] }),
  }));
}

async function renderTimetable(root) {
  const data = await get('faculty/classes');
  root.append(card({ title: 'My weekly timetable', body: timetableViews(data.timetable, { hideSubject: soleSubject(data.classes) }) }));
}

bootLayout({
  roles: ['FACULTY'],
  sections: [
    { id: 'overview', label: 'Overview', icon: 'home', title: 'Dashboard', render: renderOverview },
    { id: 'calendar', label: 'Academic Calendar', icon: 'calendar', title: 'Academic Calendar', render: renderCalendar },
    { id: 'attendance', label: 'Attendance', icon: 'check', render: renderAttendance },
    { id: 'marks', label: 'Marks Entry', icon: 'chart', render: renderMarks },
    { id: 'assignments', label: 'Assignments', icon: 'clipboard', module: 'assignments', render: renderAssignments },
    { id: 'timetable', label: 'Timetable', icon: 'calendar', render: renderTimetable },
  ],
}).catch((e) => document.getElementById('app').replaceChildren(errorBox(e)));
