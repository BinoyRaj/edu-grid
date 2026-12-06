/** Institution Admin dashboard. */
import { get, post, patch, del, upload } from '../api.js';
import {
  h, card, stat, dataTable, formModal, openModal, toast, badge, fmt, icon, confirmDialog, options,
  segmented, lockedState, buildForm, ROLE_LABELS, errorBox, rerenderInto,
} from '../ui.js';
import { closedBanner, upcomingBreaksCard } from '../calendar-widgets.js';
import { renderCalendar } from './calendar.js';
import { bootLayout, tierAtLeast } from '../layout.js';
import { birthdaysWidget, noticesWidget, loadEngagement, timetableGrid } from '../widgets.js';
import { donut } from '../viz.js';
import { renderLibrary } from '../modules/library.js';
import { renderFees } from '../modules/fees.js';
import { renderTransport } from '../modules/transport.js';
import { renderHostel } from '../modules/hostel.js';

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

/* ═══════════════════ Overview ═══════════════════ */
async function renderOverview(root, ctx) {
  const [dash, eng, closed, breaks] = await Promise.all([get('admin/dashboard'), loadEngagement(ctx.modules), closedBanner(), upcomingBreaksCard()]);
  const year = dash.academic_year;
  root.append(
    closed,
    year ? null : h('div', { class: 'alert-warn' }, 'No active academic year. Create one under ', h('a', { href: '#/academic-years', class: 'font-semibold underline' }, 'Academic Years'), ' to get started.'),
    h('div', { class: 'grid grid-cols-2 gap-4 lg:grid-cols-4' },
      stat('Students', dash.counts.students, { iconName: 'grad', tone: 'brand', id: 'stat-students' }),
      stat('Faculty', dash.counts.faculty, { iconName: 'user', tone: 'violet', id: 'stat-faculty' }),
      stat('Parents', dash.counts.parents, { iconName: 'users', tone: 'sky' }),
      stat('Classes', dash.counts.classes, { iconName: 'building', tone: 'green', hint: year ? `Academic year ${year.name}` : 'No active year' })),
    h('div', { class: 'grid gap-6 lg:grid-cols-3' },
      h('div', { class: 'space-y-6 lg:col-span-2' },
        card({
          id: 'low-attendance', title: 'Low attendance', subtitle: 'Students below 75% this academic year', bodyClass: '',
          body: tierAtLeast(ctx.inst, 'GROWTH')
            ? dataTable({ rows: dash.low_attendance, empty: 'Everyone is above 75% — great!', emptyIcon: 'check',
              columns: [{ label: 'Student', key: 'name' }, { label: 'Enrollment', key: 'enrollment_number' }, { label: 'Attendance', render: (r) => badge(fmt.pct(r.percentage), 'red') }] })
            : h('div', { class: 'card-body' }, h('p', { class: 'text-sm text-slate-500' }, 'Low-attendance alerts are available on the Growth plan and above.')),
        }),
        card({
          id: 'upcoming-exams', title: 'Upcoming exams', bodyClass: '',
          body: dataTable({ rows: dash.upcoming_exams, empty: 'No upcoming exams scheduled.', emptyIcon: 'calendar',
            columns: [{ label: 'Exam', key: 'name' }, { label: 'Subject', render: (r) => `${r.subject_name} · ${r.class_name}` },
              { label: 'Date', render: (r) => fmt.date(r.exam_date) }, { label: 'Countdown', render: (r) => badge(fmt.countdown(r.days_left), 'violet') }] }),
        })),
      h('div', { class: 'space-y-6' },
        card({ id: 'people-mix', title: 'People', subtitle: 'Who is on the platform',
          body: donut([
            { label: 'Students', value: dash.counts.students, color: '#4f46e5' }, { label: 'Faculty', value: dash.counts.faculty, color: '#8b5cf6' },
            { label: 'Parents', value: dash.counts.parents, color: '#0ea5e9' },
          ], { centerLabel: 'People by role' }) }),
        breaks,
        eng.birthdays ? birthdaysWidget(eng.birthdays) : null,
        eng.notices ? noticesWidget(eng.notices) : null)),
  );
}

/* ═══════════════════ Academic years & Rollover ═══════════════════ */
async function renderYears(root, ctx) {
  const [years, allClasses] = await Promise.all([get('admin/academic-years'), get('admin/classes', { academic_year_id: 'all' })]);
  const active = years.items.find((y) => y.is_active);
  const rerender = () => ctx.rerender();

  const newYear = () => formModal({
    title: 'New academic year', id: 'year-form', submitText: 'Create year', successMessage: 'Academic year created',
    fields: [
      { name: 'name', label: 'Name', required: true, placeholder: '2027-2028', full: true },
      { name: 'start_date', label: 'Start date', type: 'date', required: true },
      { name: 'end_date', label: 'End date', type: 'date', required: true },
      { name: 'activate', label: 'Make this the active academic year', type: 'checkbox', value: true, hint: 'The current year becomes read-only history; past report cards stay visible.' },
    ],
    onSubmit: async (v) => { await post('admin/academic-years', v); rerender(); },
  });

  const activate = async (y) => {
    if (!(await confirmDialog(`Activate ${y.name}? ${active ? `${active.name} will become read-only history.` : ''}`, { title: 'Activate academic year', confirmText: 'Activate', danger: false }))) return;
    await patch('admin/academic-years', { id: y.id, action: 'activate' });
    toast(`${y.name} is now active`);
    rerender();
  };

  root.append(card({
    title: 'Academic years', subtitle: 'Only one year is active at a time', id: 'years-card', bodyClass: '',
    actions: h('button', { type: 'button', class: 'btn-primary', id: 'ay-new-btn', onclick: newYear }, icon('plus'), 'New academic year'),
    body: dataTable({
      id: 'years-table', rows: years.items, empty: 'No academic years yet.', emptyIcon: 'calendar',
      rowAttrs: (y) => ({ 'data-year': y.name }),
      columns: [
        { label: 'Year', render: (y) => h('span', { class: 'font-semibold text-slate-900' }, y.name) },
        { label: 'Dates', render: (y) => `${fmt.date(y.start_date)} – ${fmt.date(y.end_date)}` },
        { label: 'Classes', key: 'class_count' },
        { label: 'Status', render: (y) => (y.is_active ? badge('Active', 'green', { 'data-status': 'active' }) : badge('Archived', 'slate', { 'data-status': 'inactive' })) },
        { label: '', render: (y) => (y.is_active ? '' : h('button', { type: 'button', class: 'btn-soft', 'data-action': 'activate', onclick: () => activate(y) }, 'Activate')) },
      ],
    }),
  }));

  // ── Rollover wizard ──
  if (!tierAtLeast(ctx.inst, 'GROWTH')) {
    root.append(lockedState('The Academic Year Rollover Wizard (clone classes & bulk promotion) is available on the Growth plan and above.'));
    return;
  }
  const yearOpts = years.items.map((y) => h('option', { value: y.id }, `${y.name}${y.is_active ? ' (active)' : ''}`));
  const prev = years.items.find((y) => !y.is_active);
  const cloneSource = h('select', { id: 'clone-source', class: 'input' }, yearOpts.map((o) => o.cloneNode(true)));
  const cloneTarget = h('select', { id: 'clone-target', class: 'input' }, yearOpts.map((o) => o.cloneNode(true)));
  if (prev) cloneSource.value = prev.id;
  if (active) cloneTarget.value = active.id;
  const cloneBtn = h('button', { type: 'button', class: 'btn-primary', id: 'clone-btn' }, icon('layers'), 'Clone classes');
  cloneBtn.addEventListener('click', async () => {
    if (cloneSource.value === cloneTarget.value) { toast('Choose two different years', 'error'); return; }
    cloneBtn.disabled = true;
    try {
      const r = await patch('admin/academic-years', { id: cloneTarget.value, action: 'clone_classes', source_year_id: cloneSource.value });
      toast(`${r.cloned} class section(s) cloned`);
      rerender();
    } catch (e) { toast(e.message, 'error'); } finally { cloneBtn.disabled = false; }
  });

  const copyCalBtn = h('button', { type: 'button', class: 'btn-secondary', id: 'copy-calendar-btn' }, icon('calendar'), 'Copy calendar');
  copyCalBtn.addEventListener('click', async () => {
    if (cloneSource.value === cloneTarget.value) { toast('Choose two different years', 'error'); return; }
    copyCalBtn.disabled = true;
    try {
      const r = await patch('admin/academic-years', { id: cloneTarget.value, action: 'copy_calendar', source_year_id: cloneSource.value });
      toast(`${r.copied} calendar event(s) copied — review the dates`);
    } catch (e) { toast(e.message, 'error'); } finally { copyCalBtn.disabled = false; }
  });

  const classLabel = (c) => `${c.name} · ${c.subject_name} (${c.academic_year_name})`;
  const fromSel = h('select', { id: 'promote-from', class: 'input' }, h('option', { value: '' }, 'Choose source class…'),
    allClasses.items.map((c) => h('option', { value: c.id }, classLabel(c))));
  const toSel = h('select', { id: 'promote-to', class: 'input' }, h('option', { value: '' }, 'Choose target class (active year)…'),
    allClasses.items.filter((c) => c.year_is_active).map((c) => h('option', { value: c.id }, classLabel(c))));
  const studentsBox = h('div', { id: 'promote-students', class: 'min-h-[60px] space-y-1 rounded-xl p-1 ring-1 ring-inset ring-slate-200' }, h('p', { class: 'p-3 text-sm text-slate-500' }, 'Choose a source class to list its students.'));
  const selectAll = h('input', { type: 'checkbox', id: 'promote-select-all', class: 'checkbox' });
  selectAll.addEventListener('change', () => studentsBox.querySelectorAll('input[name="promote-student"]').forEach((i) => { i.checked = selectAll.checked; }));
  fromSel.addEventListener('change', async () => {
    studentsBox.replaceChildren(h('p', { class: 'p-3 text-sm text-slate-500' }, 'Loading…'));
    if (!fromSel.value) return;
    const r = await get('admin/enrollments', { class_id: fromSel.value });
    studentsBox.replaceChildren(...(r.items.length ? r.items.map((s) => h('label', { class: 'flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-slate-50' },
      h('input', { type: 'checkbox', class: 'checkbox', name: 'promote-student', value: s.student_id }),
      h('span', { class: 'text-sm' }, `${s.name} (${s.enrollment_number})`))) : [h('p', { class: 'p-3 text-sm text-slate-500' }, 'No students enrolled in this class.')]));
  });
  const promoteBtn = h('button', { type: 'button', class: 'btn-primary', id: 'promote-btn' }, icon('repeat'), 'Promote selected');
  promoteBtn.addEventListener('click', async () => {
    const ids = [...studentsBox.querySelectorAll('input[name="promote-student"]:checked')].map((i) => i.value);
    if (!fromSel.value || !toSel.value) { toast('Choose both source and target classes', 'error'); return; }
    if (!ids.length) { toast('Select at least one student', 'error'); return; }
    promoteBtn.disabled = true;
    try {
      const r = await patch('admin/academic-years', { action: 'promote', from_class_id: fromSel.value, to_class_id: toSel.value, student_ids: ids });
      toast(`${r.promoted} student(s) promoted`);
      rerender();
    } catch (e) { toast(e.message, 'error'); } finally { promoteBtn.disabled = false; }
  });

  root.append(card({
    id: 'rollover-wizard', title: 'Year Rollover Wizard', subtitle: 'Clone the class structure into the new year, then bulk-promote students. Past attendance & marks stay archived.',
    body: h('div', { class: 'grid gap-6 lg:grid-cols-2' },
      h('div', { class: 'space-y-3 rounded-2xl bg-slate-50/70 p-4' },
        h('h3', { class: 'flex items-center gap-2 text-sm font-semibold text-slate-900' }, h('span', { class: 'grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-xs text-white' }, '1'), 'Clone class structure'),
        h('div', {}, h('label', { class: 'label', for: 'clone-source' }, 'From year'), cloneSource),
        h('div', {}, h('label', { class: 'label', for: 'clone-target' }, 'Into year'), cloneTarget),
        cloneBtn, copyCalBtn),
      h('div', { class: 'space-y-3 rounded-2xl bg-slate-50/70 p-4' },
        h('h3', { class: 'flex items-center gap-2 text-sm font-semibold text-slate-900' }, h('span', { class: 'grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-xs text-white' }, '2'), 'Bulk promote students'),
        h('div', {}, h('label', { class: 'label', for: 'promote-from' }, 'From class'), fromSel),
        h('div', {}, h('label', { class: 'label', for: 'promote-to' }, 'To class'), toSel),
        h('label', { class: 'flex min-h-[44px] items-center gap-3 text-sm font-medium', for: 'promote-select-all' }, selectAll, 'Select all students'),
        studentsBox, promoteBtn)),
  }));
}

/* ═══════════════════ Departments & Subjects ═══════════════════ */
async function renderStructure(root, ctx) {
  const [depts, subjects] = await Promise.all([get('admin/departments'), get('admin/subjects')]);
  const addDept = () => formModal({
    title: 'Add department', id: 'dept-form', successMessage: 'Department added',
    fields: [{ name: 'name', label: 'Name', required: true }, { name: 'code', label: 'Code', required: true, placeholder: 'SCI' }],
    onSubmit: async (v) => { await post('admin/departments', v); ctx.rerender(); },
  });
  const addSubject = () => formModal({
    title: 'Add subject', id: 'subject-form', successMessage: 'Subject added',
    fields: [
      { name: 'department_id', label: 'Department', type: 'select', required: true, full: true, placeholder: 'Choose…', options: options(depts.items) },
      { name: 'name', label: 'Name', required: true }, { name: 'code', label: 'Code', required: true },
      { name: 'credits', label: 'Credits', type: 'number', min: 0, value: 3 },
    ],
    onSubmit: async (v) => { await post('admin/subjects', v); ctx.rerender(); },
  });
  const delBtn = (path, row, label) => h('button', { type: 'button', class: 'btn-icon btn-ghost text-rose-600', 'aria-label': `Delete ${label}`, onclick: async () => {
    if (!(await confirmDialog(`Delete ${label}? This only works when nothing uses it.`))) return;
    try { await del(path, { id: row.id }); toast('Deleted'); ctx.rerender(); } catch (e) { toast(e.message, 'error'); }
  } }, icon('trash'));

  root.append(h('div', { class: 'grid gap-6 xl:grid-cols-2' },
    card({
      title: 'Departments', id: 'departments-card', bodyClass: '',
      actions: h('button', { type: 'button', class: 'btn-primary', id: 'dept-add-btn', onclick: addDept }, icon('plus'), 'Add'),
      body: dataTable({ rows: depts.items, empty: 'No departments yet.', columns: [
        { label: 'Department', render: (d) => h('span', { class: 'font-medium' }, d.name) }, { label: 'Code', key: 'code' },
        { label: 'Subjects', key: 'subject_count' }, { label: 'Students', key: 'student_count' }, { label: 'Faculty', key: 'faculty_count' },
        { label: '', render: (d) => delBtn('admin/departments', d, d.name) }] }),
    }),
    card({
      title: 'Subjects', id: 'subjects-card', bodyClass: '',
      actions: h('button', { type: 'button', class: 'btn-primary', id: 'subject-add-btn', onclick: addSubject, disabled: !depts.items.length }, icon('plus'), 'Add'),
      body: dataTable({ rows: subjects.items, empty: 'No subjects yet.', columns: [
        { label: 'Subject', render: (s) => h('span', { class: 'font-medium' }, s.name) }, { label: 'Code', key: 'code' },
        { label: 'Department', key: 'department_name' }, { label: 'Credits', key: 'credits' },
        { label: '', render: (s) => delBtn('admin/subjects', s, s.name) }] }),
    })));
}

/* ═══════════════════ Classes, enrollment & timetable ═══════════════════ */
async function renderClasses(root, ctx, yearId = '', host = root) {
  const [years, classes, depts, subjects, faculty] = await Promise.all([
    get('admin/academic-years'), get('admin/classes', { academic_year_id: yearId }), get('admin/departments'), get('admin/subjects'),
    get('admin/users', { role: 'FACULTY', limit: 100 }),
  ]);
  const facultyOpts = faculty.items.filter((f) => f.faculty_profile).map((f) => ({ value: f.faculty_profile.id, label: f.name }));
  const yearSel = h('select', { id: 'classes-year', class: 'input w-auto' }, years.items.map((y) => h('option', { value: y.id, selected: y.id === (classes.academic_year_id || '') }, `${y.name}${y.is_active ? ' (active)' : ''}`)));
  const refresh = () => rerenderInto(host, (fresh) => renderClasses(fresh, ctx, yearSel.value, host));
  yearSel.addEventListener('change', refresh);

  const addClass = () => formModal({
    title: 'Add class section', id: 'class-form', successMessage: 'Class created',
    description: 'A class section is one subject taught to one group of students in the active year.',
    fields: [
      { name: 'name', label: 'Section name', required: true, placeholder: 'Grade 10 - A', full: true },
      { name: 'department_id', label: 'Department', type: 'select', required: true, placeholder: 'Choose…', options: options(depts.items) },
      { name: 'subject_id', label: 'Subject', type: 'select', required: true, placeholder: 'Choose…', options: options(subjects.items, 'id', (s) => `${s.name} (${s.code})`) },
      { name: 'faculty_id', label: 'Faculty', type: 'select', placeholder: 'Unassigned', full: true, options: facultyOpts },
    ],
    onSubmit: async (v) => { await post('admin/classes', { ...v, academic_year_id: yearSel.value || undefined }); await refresh(); },
  });

  const editClass = (c) => formModal({
    title: `Edit ${c.name} · ${c.subject_name}`, id: 'class-edit-form', successMessage: 'Class updated',
    fields: [
      { name: 'name', label: 'Section name', required: true, value: c.name, full: true },
      { name: 'faculty_id', label: 'Faculty', type: 'select', placeholder: 'Unassigned', full: true, value: c.faculty_id || '', options: facultyOpts },
    ],
    onSubmit: async (v) => { await patch('admin/classes', { id: c.id, name: v.name, faculty_id: v.faculty_id || null }); await refresh(); },
  });

  const manageStudents = async (c) => {
    const [enrolled, all] = await Promise.all([get('admin/enrollments', { class_id: c.id }), get('admin/users', { role: 'STUDENT', limit: 100 })]);
    const enrolledIds = new Set(enrolled.items.map((s) => s.student_id));
    const candidates = all.items.filter((u) => u.student_profile && !enrolledIds.has(u.student_profile.id));
    let m;
    const list = dataTable({ rows: enrolled.items, empty: 'No students enrolled yet.', columns: [
      { label: 'Student', key: 'name' }, { label: 'Enrollment', key: 'enrollment_number' },
      { label: '', render: (s) => (c.year_is_active ? h('button', { type: 'button', class: 'btn-ghost text-rose-600', onclick: async () => {
        await del('admin/enrollments', { class_id: c.id, student_id: s.student_id }); toast('Removed'); m.close(); manageStudents(c);
      } }, 'Remove') : '') }] });
    const { form } = buildForm([{ name: 'student_ids', label: 'Add students', type: 'checklist', options: candidates.map((u) => ({ value: u.student_profile.id, label: `${u.name} (${u.student_profile.enrollment_number})` })) }], {
      id: 'enroll-form', submitText: 'Enroll selected', layout: 'grid gap-4',
      onSubmit: async (v) => { if (!v.student_ids.length) return; await post('admin/enrollments', { class_id: c.id, student_ids: v.student_ids }); toast('Students enrolled'); m.close(); await refresh(); },
    });
    m = openModal({ title: `${c.name} · ${c.subject_name}`, description: `${c.academic_year_name} · ${enrolled.items.length} student(s)`, wide: true,
      content: h('div', { class: 'space-y-6' }, list, c.year_is_active ? form : h('p', { class: 'alert-info' }, 'Past academic years are read-only.')) });
  };

  const manageTimetable = async (c) => {
    const slots = await get('admin/schedules', { class_id: c.id });
    let m;
    const { form } = buildForm([
      { name: 'day_of_week', label: 'Day', type: 'select', required: true, options: DAYS.map((d) => ({ value: d, label: fmt.title(d) })) },
      { name: 'room', label: 'Room' },
      { name: 'start_time', label: 'Start', type: 'time', required: true },
      { name: 'end_time', label: 'End', type: 'time', required: true },
    ], { id: 'slot-form', submitText: 'Add slot', onSubmit: async (v) => { await post('admin/schedules', { class_id: c.id, ...v }); toast('Slot added'); m.close(); manageTimetable(c); } });
    m = openModal({ title: `Timetable · ${c.name} · ${c.subject_name}`, wide: true, content: h('div', { class: 'space-y-6' },
      dataTable({ rows: slots.items, empty: 'No slots yet.', columns: [
        { label: 'Day', render: (s) => fmt.title(s.day_of_week) }, { label: 'Time', render: (s) => `${s.start_time} – ${s.end_time}` }, { label: 'Room', key: 'room' },
        { label: '', render: (s) => h('button', { type: 'button', class: 'btn-ghost text-rose-600', onclick: async () => { await del('admin/schedules', { id: s.id }); m.close(); manageTimetable(c); } }, 'Remove') }] }),
      form) });
  };

  const timetable = await get('admin/schedules');
  root.append(
    card({
      title: 'Class sections', id: 'classes-card', bodyClass: '',
      actions: [yearSel, h('button', { type: 'button', class: 'btn-primary', id: 'class-add-btn', onclick: addClass, disabled: !depts.items.length || !subjects.items.length }, icon('plus'), 'Add class')],
      body: dataTable({
        id: 'classes-table', rows: classes.items, empty: 'No classes for this academic year.', emptyIcon: 'building',
        rowAttrs: (c) => ({ 'data-class-id': c.id }),
        columns: [
          { label: 'Class', render: (c) => h('div', {}, h('div', { class: 'font-medium text-slate-900' }, c.name), h('div', { class: 'text-xs text-slate-500' }, c.academic_year_name)) },
          { label: 'Subject', render: (c) => `${c.subject_name} (${c.subject_code})` },
          { label: 'Faculty', render: (c) => c.faculty_name || badge('Unassigned', 'amber') },
          { label: 'Students', key: 'student_count' },
          { label: '', render: (c) => h('div', { class: 'flex flex-wrap justify-end gap-2' },
            h('button', { type: 'button', class: 'btn-soft', onclick: () => manageStudents(c) }, 'Students'),
            h('button', { type: 'button', class: 'btn-secondary', onclick: () => manageTimetable(c) }, 'Timetable'),
            c.year_is_active ? h('button', { type: 'button', class: 'btn-ghost', onclick: () => editClass(c) }, 'Edit') : null) },
        ],
      }),
    }),
    card({ title: 'Weekly timetable (active year)', id: 'admin-timetable', body: timetableGrid(timetable.items, { id: 'admin-timetable-grid' }) }),
  );
}

/* ═══════════════════ People ═══════════════════ */
const PEOPLE_TABS = [
  { value: 'STUDENT', label: 'Students', id: 'people-tab-students' },
  { value: 'FACULTY', label: 'Faculty', id: 'people-tab-faculty' },
  { value: 'PARENT', label: 'Parents', id: 'people-tab-parents' },
  { value: 'ADMIN,LIBRARIAN,ACCOUNTANT,TRANSPORT_ADMIN,HOSTEL_WARDEN', label: 'Staff', id: 'people-tab-staff' },
];

async function renderPeople(root, ctx) {
  const state = { role: 'STUDENT', q: '', page: 1 };
  const depts = (await get('admin/departments')).items;
  const listEl = h('div');
  const search = h('input', { type: 'search', id: 'people-search', class: 'input sm:w-72', placeholder: 'Search name, email, ID…' });
  let timer;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.q = search.value.trim(); state.page = 1; load(); }, 250); });

  async function load() {
    listEl.replaceChildren(h('div', { class: 'card-body' }, h('div', { class: 'skeleton h-24' })));
    const data = await get('admin/users', { role: state.role, q: state.q, page: state.page, limit: 25 });
    const isStudent = state.role === 'STUDENT';
    const isFaculty = state.role === 'FACULTY';
    const isParent = state.role === 'PARENT';
    const cols = [
      { label: 'Name', render: (u) => h('div', { class: 'flex items-center gap-3' },
        h('div', { class: 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700' }, fmt.initials(u.name)),
        h('div', { class: 'min-w-0' }, h('div', { class: 'font-medium text-slate-900' }, u.name), h('div', { class: 'truncate text-xs text-slate-500' }, u.email))) },
    ];
    if (isStudent) cols.push({ label: 'Enrollment', render: (u) => u.student_profile?.enrollment_number }, { label: 'Department', key: 'department_name' }, { label: 'Parent', render: (u) => u.student_profile?.parent_name });
    if (isFaculty) cols.push({ label: 'Employee ID', render: (u) => u.faculty_profile?.employee_id }, { label: 'Department', key: 'department_name' });
    if (isParent) cols.push({ label: 'Phone', render: (u) => u.parent_profile?.phone_number }, { label: 'Children', render: (u) => (u.parent_profile?.children || []).map((c) => c.name).join(', ') });
    if (!isStudent && !isFaculty && !isParent) cols.push({ label: 'Role', render: (u) => badge(ROLE_LABELS[u.role], 'violet') });
    cols.push(
      { label: 'Status', render: (u) => (u.must_change_password ? badge('Pending first login', 'amber') : badge('Active', 'green')) },
      { label: '', render: (u) => h('div', { class: 'flex justify-end gap-1' },
        isParent ? h('button', { type: 'button', class: 'btn-ghost', onclick: () => linkChildren(u) }, 'Link child') : null,
        h('button', { type: 'button', class: 'btn-ghost', onclick: () => resetPassword(u) }, 'Reset password'),
        u.id === ctx.me.user.id ? null : h('button', { type: 'button', class: 'btn-icon btn-ghost text-rose-600', 'aria-label': `Delete ${u.name}`, onclick: async () => {
          if (!(await confirmDialog(`Delete ${u.name}? Their records will be removed permanently.`))) return;
          try { await del('admin/users', { id: u.id }); toast('User deleted'); load(); } catch (e) { toast(e.message, 'error'); }
        } }, icon('trash'))) });
    const pages = Math.max(1, Math.ceil(data.total / data.limit));
    listEl.replaceChildren(
      dataTable({ id: 'people-table', rows: data.items, columns: cols, empty: 'No people found.', emptyIcon: 'users', rowAttrs: (u) => ({ 'data-email': u.email }) }),
      h('div', { class: 'flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:px-6' },
        h('span', {}, `${data.total} total`),
        h('div', { class: 'flex gap-2' },
          h('button', { type: 'button', class: 'btn-secondary', disabled: state.page <= 1, onclick: () => { state.page--; load(); } }, 'Previous'),
          h('span', { class: 'self-center' }, `${state.page} / ${pages}`),
          h('button', { type: 'button', class: 'btn-secondary', disabled: state.page >= pages, onclick: () => { state.page++; load(); } }, 'Next'))));
  }

  const resetPassword = (u) => formModal({
    title: `Reset password · ${u.name}`, id: 'reset-form', submitText: 'Reset', successMessage: 'Password reset — user must change it at next login',
    fields: [{ name: 'reset_password', label: 'Temporary password', type: 'text', required: true, full: true, hint: 'Min 8 characters. The user will be asked to set a new one.' }],
    onSubmit: async (v) => { await patch('admin/users', { id: u.id, reset_password: v.reset_password }); load(); },
  });

  const linkChildren = async (u) => {
    const students = (await get('admin/users', { role: 'STUDENT', limit: 100 })).items.filter((s) => s.student_profile);
    formModal({
      title: `Link children · ${u.name}`, id: 'link-form', submitText: 'Link', successMessage: 'Children linked',
      fields: [{ name: 'student_ids', label: 'Students', type: 'checklist', required: true, full: true, value: (u.parent_profile?.children || []).map((c) => c.id),
        options: students.map((s) => ({ value: s.student_profile.id, label: `${s.name} (${s.student_profile.enrollment_number})` })) }],
      onSubmit: async (v) => { await patch('admin/users', { id: u.id, student_ids: v.student_ids }); load(); },
    });
  };

  const addPerson = async () => {
    const role = state.role.includes(',') ? 'LIBRARIAN' : state.role;
    const base = [
      { name: 'name', label: 'Full name', required: true },
      { name: 'email', label: 'Email', type: 'email', required: true },
      { name: 'password', label: 'Temporary password', hint: 'Optional — defaults to the school default. Must be changed on first login.' },
    ];
    let extra = [];
    if (role === 'STUDENT') {
      const parents = (await get('admin/users', { role: 'PARENT', limit: 100 })).items;
      extra = [
        { name: 'department_id', label: 'Department', type: 'select', required: true, placeholder: 'Choose…', options: options(depts) },
        { name: 'enrollment_number', label: 'Enrollment number', required: true },
        { name: 'date_of_birth', label: 'Date of birth', type: 'date' },
        { name: 'gender', label: 'Gender', type: 'select', placeholder: '—', options: [{ value: 'MALE', label: 'Male' }, { value: 'FEMALE', label: 'Female' }, { value: 'OTHER', label: 'Other' }] },
        { name: 'batch', label: 'Batch' },
        { name: 'parent_id', label: 'Parent', type: 'select', placeholder: '— none —', options: parents.filter((p) => p.parent_profile).map((p) => ({ value: p.parent_profile.id, label: `${p.name} (${p.email})` })) },
      ];
    } else if (role === 'FACULTY') {
      extra = [
        { name: 'department_id', label: 'Department', type: 'select', required: true, placeholder: 'Choose…', options: options(depts) },
        { name: 'employee_id', label: 'Employee ID', required: true },
        { name: 'date_of_birth', label: 'Date of birth', type: 'date' },
        { name: 'phone_number', label: 'Phone', type: 'tel' },
      ];
    } else if (role === 'PARENT') {
      extra = [{ name: 'phone_number', label: 'Phone', type: 'tel' }];
    } else {
      const staffRoles = ['ADMIN', ...(tierAtLeast(ctx.inst, 'ENTERPRISE') ? ['LIBRARIAN', 'ACCOUNTANT', 'TRANSPORT_ADMIN', 'HOSTEL_WARDEN'] : [])];
      extra = [{ name: 'role', label: 'Role', type: 'select', required: true, options: staffRoles.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
        hint: tierAtLeast(ctx.inst, 'ENTERPRISE') ? '' : 'Specialist staff logins require the Enterprise plan.' }];
    }
    formModal({
      title: `Add ${role === 'STUDENT' ? 'student' : role === 'FACULTY' ? 'faculty member' : role === 'PARENT' ? 'parent' : 'staff member'}`,
      id: 'person-form', submitText: 'Create account', successMessage: 'Account created', fields: [...base, ...extra],
      onSubmit: async (v) => {
        const body = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== ''));
        if (!body.role) body.role = role;
        await post('admin/users', body);
        load();
      },
    });
  };

  root.append(card({
    id: 'people-card', bodyClass: '',
    title: 'People', subtitle: 'Students, faculty, parents and staff of your institution',
    actions: [search, h('button', { type: 'button', class: 'btn-primary', id: 'people-add-btn', onclick: addPerson }, icon('plus'), 'Add person')],
    body: h('div', {},
      h('div', { class: 'px-4 pt-4 sm:px-6' }, segmented(PEOPLE_TABS, state.role, (r) => { state.role = r; state.page = 1; load(); }, { id: 'people-tabs' })),
      listEl),
  }));
  await load();
}

/* ═══════════════════ Exams ═══════════════════ */
async function renderExams(root, ctx) {
  const [exams, classes] = await Promise.all([get('admin/exams'), get('admin/classes')]);
  const addExam = () => formModal({
    title: 'Create exam', id: 'exam-form', submitText: 'Create exam', successMessage: 'Exam created',
    fields: [
      { name: 'class_id', label: 'Class', type: 'select', required: true, full: true, placeholder: 'Choose…', options: options(classes.items, 'id', (c) => `${c.name} · ${c.subject_name}`) },
      { name: 'name', label: 'Exam name', required: true, full: true, placeholder: 'Unit Test 2' },
      { name: 'exam_date', label: 'Date', type: 'date', required: true },
      { name: 'max_marks', label: 'Max marks', type: 'number', min: 1, required: true, value: 100 },
    ],
    onSubmit: async (v) => { const r = await post('admin/exams', v); (r.warnings || []).forEach((w) => toast(w, 'info')); ctx.rerender(); },
  });
  root.append(card({
    title: 'Exams', subtitle: 'Active academic year — faculty enter marks for their own classes', id: 'exams-card', bodyClass: '',
    actions: h('button', { type: 'button', class: 'btn-primary', id: 'exam-add-btn', onclick: addExam, disabled: !classes.items.length }, icon('plus'), 'Create exam'),
    body: dataTable({
      id: 'exams-table', rows: exams.items, empty: 'No exams yet.', emptyIcon: 'clipboard',
      columns: [
        { label: 'Exam', render: (e) => h('span', { class: 'font-medium text-slate-900' }, e.name) },
        { label: 'Class', render: (e) => `${e.class_name} · ${e.subject_name}` },
        { label: 'Date', render: (e) => fmt.date(e.exam_date) },
        { label: 'Max', key: 'max_marks' },
        { label: 'Marks entered', render: (e) => `${e.marks_entered} / ${e.student_count}` },
        { label: 'Average', render: (e) => (e.average_marks === null ? '—' : fmt.num(e.average_marks)) },
        { label: '', render: (e) => h('button', { type: 'button', class: 'btn-icon btn-ghost text-rose-600', 'aria-label': `Delete ${e.name}`, onclick: async () => {
          if (!(await confirmDialog(`Delete "${e.name}" and all its marks?`))) return;
          await del('admin/exams', { id: e.id }); toast('Exam deleted'); ctx.rerender();
        } }, icon('trash')) },
      ],
    }),
  }));
}

/* ═══════════════════ Bulk CSV import ═══════════════════ */
function downloadCsv(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: name });
  document.body.append(a); a.click(); a.remove();
}

function importResult(container, data, err) {
  if (err) {
    const rows = Object.entries(err.details || {});
    container.replaceChildren(h('div', { class: 'alert-error space-y-1', role: 'alert' }, h('p', { class: 'font-semibold' }, err.message),
      rows.length ? h('ul', { class: 'list-disc pl-5' }, rows.slice(0, 20).map(([k, v]) => h('li', {}, `${k.replace('row_', 'Row ')}: ${v}`))) : null));
  } else {
    container.replaceChildren(h('div', { class: 'alert-info', role: 'status' }, data.message));
  }
}

async function renderImport(root) {
  const [depts, classes] = await Promise.all([get('admin/departments'), get('admin/classes')]);
  const studentsResult = h('div', { id: 'csv-result' });
  const ttResult = h('div', { id: 'csv-timetable-result' });

  const { form: studentsForm } = buildForm([
    { name: 'department_id', label: 'Default department', type: 'select', required: true, placeholder: 'Choose…', options: options(depts.items), hint: 'Used unless the CSV has a department_code column.' },
    { name: 'class_id', label: 'Enroll into class (optional)', type: 'select', placeholder: '— none —', options: options(classes.items, 'id', (c) => `${c.name} · ${c.subject_name}`) },
    { name: 'file', label: 'CSV file', type: 'file', accept: '.csv,text/csv', required: true, full: true },
  ], {
    id: 'csv-students-form', submitText: 'Import students & parents',
    onSubmit: async (v) => {
      const fd = new FormData();
      fd.append('type', 'students'); fd.append('department_id', v.department_id);
      if (v.class_id) fd.append('class_id', v.class_id);
      fd.append('file', v.file);
      try {
        const r = await upload('admin/import-csv', fd);
        importResult(studentsResult, { message: `Imported ${r.students_created} student(s) and created ${r.parents_created} parent account(s). New accounts must change their password on first login.` });
        toast('Import complete');
      } catch (e) { importResult(studentsResult, null, e); }
    },
  });
  const { form: ttForm } = buildForm([{ name: 'file', label: 'Timetable CSV', type: 'file', accept: '.csv,text/csv', required: true, full: true }], {
    id: 'csv-timetable-form', submitText: 'Import timetable',
    onSubmit: async (v) => {
      const fd = new FormData(); fd.append('type', 'timetable'); fd.append('file', v.file);
      try { const r = await upload('admin/import-csv', fd); importResult(ttResult, { message: `Imported ${r.created} timetable slot(s).` }); toast('Timetable imported'); } catch (e) { importResult(ttResult, null, e); }
    },
  });

  const calResult = h('div', { id: 'csv-calendar-result' });
  const { form: calForm } = buildForm([{ name: 'file', label: 'Calendar CSV', type: 'file', accept: '.csv,text/csv', required: true, full: true }], {
    id: 'csv-calendar-form', submitText: 'Import calendar events',
    onSubmit: async (v) => {
      const fd = new FormData(); fd.append('type', 'calendar'); fd.append('file', v.file);
      try { const r = await upload('admin/import-csv', fd); importResult(calResult, { message: `Imported ${r.created} calendar event(s)${r.skipped ? ` (${r.skipped} already existed)` : ''}.` }); toast('Calendar imported'); } catch (e) { importResult(calResult, null, e); }
    },
  });
  root.append(h('div', { class: 'grid gap-6 xl:grid-cols-2' },
    card({
      id: 'csv-calendar-card', title: 'Academic calendar', subtitle: 'Columns: title, type, start_date, end_date (+ department_code, description, classes_held)',
      actions: h('button', { type: 'button', class: 'btn-ghost', onclick: () => downloadCsv('calendar-template.csv', 'title,type,start_date,end_date,department_code,description,classes_held\nFounders Day,HOLIDAY,2026-09-02,2026-09-02,,School anniversary,no\n') }, icon('download'), 'Template'),
      body: h('div', { class: 'space-y-4' }, calForm, calResult),
    }),
    card({
      id: 'csv-students-card', title: 'Students + parents', subtitle: 'One row per student. Parents are created (or re-used) and linked automatically.',
      actions: h('button', { type: 'button', class: 'btn-ghost', onclick: () => downloadCsv('students-template.csv', 'student_name,email,enrollment_number,parent_email,parent_name,phone,date_of_birth,gender\nRiya Sen,riya.sen@example.com,GW-2026-101,amit.sen@example.com,Amit Sen,+91 98450 00000,2011-05-14,FEMALE\n') }, icon('download'), 'Template'),
      body: h('div', { class: 'space-y-4' }, studentsForm, studentsResult),
    }),
    card({
      id: 'csv-timetable-card', title: 'Timetable', subtitle: 'Columns: class_id, day_of_week, start_time, end_time, room',
      actions: h('button', { type: 'button', class: 'btn-ghost', onclick: () => downloadCsv('timetable-template.csv', `class_id,day_of_week,start_time,end_time,room\n${classes.items[0]?.id || '<class_id>'},MONDAY,09:00,09:45,R-101\n`) }, icon('download'), 'Template'),
      body: h('div', { class: 'space-y-4' },
        ttForm, ttResult,
        classes.items.length ? h('details', { class: 'text-sm text-slate-600' }, h('summary', { class: 'cursor-pointer font-medium' }, 'Class IDs (active year)'),
          h('ul', { class: 'mt-2 space-y-1' }, classes.items.map((c) => h('li', { class: 'break-all' }, h('span', { class: 'font-medium' }, `${c.name} · ${c.subject_name}: `), h('code', { class: 'text-xs' }, c.id))))) : null),
    })));
}

/* ═══════════════════ Notices (admin) ═══════════════════ */
async function renderNotices(root, ctx) {
  const data = await get('/api/common/notices.php');
  const { form } = buildForm([
    { name: 'title', label: 'Title', required: true, full: true },
    { name: 'body', label: 'Message', type: 'textarea', required: true, full: true },
    { name: 'target_role', label: 'Audience', type: 'select', value: 'ALL', options: [
      { value: 'ALL', label: 'Everyone' }, { value: 'FACULTY', label: 'Faculty & staff' }, { value: 'STUDENT', label: 'Students' }, { value: 'PARENT', label: 'Parents' }] },
  ], { id: 'notice-form', submitText: 'Publish notice', onSubmit: async (v) => { await post('/api/common/notices.php', v); toast('Notice published'); ctx.rerender(); } });
  root.append(h('div', { class: 'grid gap-6 xl:grid-cols-5' },
    h('div', { class: 'xl:col-span-2' }, card({ title: 'Publish a notice', body: form })),
    h('div', { class: 'xl:col-span-3' }, card({
      title: 'All notices', id: 'notices-list', bodyClass: '',
      body: dataTable({ rows: data.items, empty: 'No notices yet.', emptyIcon: 'megaphone', columns: [
        { label: 'Notice', render: (n) => h('div', {}, h('div', { class: 'font-medium text-slate-900' }, n.title), h('div', { class: 'line-clamp-2 text-xs text-slate-500' }, n.body)) },
        { label: 'Audience', render: (n) => badge(n.target_role === 'ALL' ? 'Everyone' : fmt.title(n.target_role), 'violet') },
        { label: 'Posted', render: (n) => fmt.date(n.created_at) },
        { label: '', render: (n) => h('button', { type: 'button', class: 'btn-icon btn-ghost text-rose-600', 'aria-label': 'Delete notice', onclick: async () => {
          if (!(await confirmDialog(`Delete "${n.title}"?`))) return;
          await del('/api/common/notices.php', { id: n.id }); toast('Notice deleted'); ctx.rerender();
        } }, icon('trash')) }] }),
    }))));
}

/* ═══════════════════ Boot ═══════════════════ */
bootLayout({
  roles: ['ADMIN'],
  sections: [
    { id: 'overview', label: 'Overview', icon: 'home', title: 'Dashboard', render: renderOverview },
    { id: 'calendar', label: 'Academic Calendar', icon: 'calendar', title: 'Academic Calendar', render: renderCalendar },
    { id: 'academic-years', label: 'Academic Years', icon: 'calendar', title: 'Academic Years & Rollover', render: renderYears },
    { id: 'structure', label: 'Departments & Subjects', icon: 'layers', render: renderStructure },
    { id: 'classes', label: 'Classes & Timetable', icon: 'building', render: (r, c) => renderClasses(r, c) },
    { id: 'people', label: 'People', icon: 'users', render: renderPeople },
    { id: 'exams', label: 'Exams', icon: 'clipboard', render: renderExams },
    { id: 'import', label: 'Bulk Import', icon: 'upload', title: 'Bulk CSV Import', tier: 'GROWTH', render: renderImport },
    { id: 'notices', label: 'Notices', icon: 'megaphone', module: 'notices', render: renderNotices },
    { id: 'fees', label: 'Fees', icon: 'wallet', module: 'fees', title: 'Fees & Invoices', render: renderFees },
    { id: 'library', label: 'Library', icon: 'book', module: 'library', render: renderLibrary },
    { id: 'transport', label: 'Transport', icon: 'bus', module: 'transport', render: renderTransport },
    { id: 'hostel', label: 'Hostel', icon: 'bed', module: 'hostel', render: renderHostel },
  ],
}).catch((e) => document.getElementById('app').replaceChildren(errorBox(e)));

