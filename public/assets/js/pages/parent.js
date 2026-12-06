/** Parent portal: linked children's attendance, results, timetable, library, transport, hostel + Fees. */
import { get } from '../api.js';
import { h, card, stat, fmt, badge, dataTable, statusBadge, emptyState, errorBox } from '../ui.js';
import { closedBanner, upcomingBreaksCard } from '../calendar-widgets.js';
import { renderCalendar } from './calendar.js';
import { bootLayout, tierAtLeast } from '../layout.js';
import {
  noticesWidget, loadEngagement, timetableViews, resultsTable, attendanceBreakdown, libraryList,
  transportCard, hostelCard, assignmentsList, lowAttendanceAlert,
} from '../widgets.js';

let selectedChild = sessionStorage.getItem('eg-child') || '';

/** Fetch children (fresh every time) and return { children, child } for the selected child. */
async function loadChild() {
  const data = await get('parent/children');
  if (!data.items.length) return { children: [], child: null };
  let child = data.items.find((c) => c.student.id === selectedChild) || data.items[0];
  selectedChild = child.student.id;
  return { children: data.children, child };
}

function childPicker(children, onChange) {
  if (children.length < 2) return null;
  const sel = h('select', { id: 'child-select', class: 'input w-auto' }, children.map((c) => h('option', { value: c.id, selected: c.id === selectedChild }, `${c.name} (${c.enrollment_number})`)));
  sel.addEventListener('change', () => { selectedChild = sel.value; sessionStorage.setItem('eg-child', sel.value); onChange(); });
  return h('div', { class: 'flex items-center gap-3' }, h('label', { for: 'child-select', class: 'text-sm font-medium text-slate-600' }, 'Viewing'), sel);
}

const noChildren = () => card({ body: emptyState('No children are linked to your account yet. Please contact the school office.', 'users') });

function withChild(renderFn) {
  return async (root, ctx) => {
    const { children, child } = await loadChild();
    if (!child) { root.append(noChildren()); return; }
    root.append(childPicker(children, () => ctx.rerender()));
    await renderFn(root, ctx, child);
  };
}

async function renderOverview(root, ctx, d) {
  const [eng, closed, breaks] = await Promise.all([loadEngagement(ctx.modules), closedBanner(), upcomingBreaksCard()]);
  const next = d.upcoming_exams?.[0];
  root.append(
    closed,
    h('div', { class: 'card flex items-center gap-4 p-5', id: 'child-summary' },
      h('div', { class: 'grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-500 text-lg font-bold text-white' }, fmt.initials(d.student.name)),
      h('div', {}, h('h2', { class: 'text-lg font-semibold text-slate-900', id: 'child-name' }, d.student.name),
        h('p', { class: 'text-sm text-slate-500' }, `${d.student.enrollment_number} · ${d.student.department_name}${d.student.batch ? ` · Batch ${d.student.batch}` : ''}`)),
      d.student.is_birthday ? badge('🎂 Birthday today!', 'violet') : null),
    d.attendance.low_attendance_alert ? lowAttendanceAlert(d.attendance.percentage) : null,
    h('div', { class: 'grid grid-cols-2 gap-4 lg:grid-cols-4' },
      stat('Attendance', fmt.pct(d.attendance.percentage), { iconName: 'check', tone: d.attendance.is_low ? 'red' : 'green', id: 'attendance-pct' }),
      tierAtLeast(ctx.inst, 'GROWTH')
        ? stat('Next exam', next ? fmt.countdown(next.days_left) : '—', { iconName: 'calendar', tone: 'violet', id: 'exam-countdown', hint: next ? `${next.name} · ${next.subject_name}` : '' })
        : stat('Subjects', d.classes.length, { iconName: 'layers', tone: 'violet' }),
      stat('Latest score', d.results[0] ? fmt.pct(d.results[0].percentage) : '—', { iconName: 'chart', tone: 'brand', hint: d.results[0]?.exam_name }),
      d.modules.library ? stat('Books borrowed', d.library.length, { iconName: 'book', tone: 'sky' }) : stat('Classes', d.classes.length, { iconName: 'building', tone: 'sky' })),
    h('div', { class: 'grid gap-6 lg:grid-cols-3' },
      h('div', { class: 'space-y-6 lg:col-span-2' },
        card({ title: 'Recent results', bodyClass: '', body: resultsTable(d.results.slice(0, 5)) }),
        d.modules.library ? card({ title: 'Library due dates', body: libraryList(d.library) }) : null),
      h('div', { class: 'space-y-6' }, breaks, eng.notices ? noticesWidget(eng.notices) : null)),
  );
}

async function renderFees(root, ctx) {
  const { children } = await loadChild();
  const data = await get('parent/fees');
  const rows = data.items.filter((r) => !selectedChild || children.length < 2 || r.student_id === selectedChild);
  root.append(
    childPicker(children, () => ctx.rerender()),
    h('div', { class: 'grid grid-cols-2 gap-4 lg:grid-cols-3' },
      stat('Amount due', fmt.money(data.summary.total_due), { iconName: 'wallet', tone: 'amber', id: 'fees-due' }),
      stat('Paid', fmt.money(data.summary.total_paid), { iconName: 'check', tone: 'green' }),
      stat('Overdue invoices', data.summary.overdue_count, { iconName: 'alert', tone: data.summary.overdue_count ? 'red' : 'green' })),
    card({
      title: 'Fees & invoices', id: 'fees-card', bodyClass: '',
      body: dataTable({ id: 'fees-table', rows, empty: 'No invoices yet.', emptyIcon: 'wallet', columns: [
        { label: 'Invoice', render: (r) => h('span', { class: 'font-medium text-slate-900' }, r.title) },
        { label: 'Student', key: 'student_name' },
        { label: 'Amount', render: (r) => fmt.money(r.amount) },
        { label: 'Due', render: (r) => fmt.date(r.due_date) },
        { label: 'Status', render: (r) => statusBadge(r.status) },
        { label: 'Paid on', render: (r) => (r.paid_at ? fmt.date(r.paid_at) : '—') }] }),
    }));
}

bootLayout({
  roles: ['PARENT'],
  sections: [
    { id: 'overview', label: 'Overview', icon: 'home', title: "My Child's Dashboard", render: withChild(renderOverview) },
    { id: 'calendar', label: 'Academic Calendar', icon: 'calendar', title: 'Academic Calendar', render: renderCalendar },
    { id: 'attendance', label: 'Attendance', icon: 'check', render: withChild((r, c, d) => r.append(card({ title: 'Attendance', subtitle: `Overall ${fmt.pct(d.attendance.percentage)}`, id: 'attendance-card', body: attendanceBreakdown(d.attendance) }))) },
    { id: 'results', label: 'Results', icon: 'chart', render: withChild((r, c, d) => r.append(card({ title: 'Exam results', subtitle: 'Including archived academic years', bodyClass: '', body: resultsTable(d.results) }))) },
    { id: 'timetable', label: 'Timetable', icon: 'calendar', render: withChild((r, c, d) => r.append(card({ title: 'Weekly timetable', body: timetableViews(d.timetable, { showFaculty: true, showClass: false }) }))) },
    { id: 'assignments', label: 'Assignments', icon: 'clipboard', module: 'assignments', render: withChild((r, c, d) => r.append(card({ title: 'Assignments', body: assignmentsList(d.assignments) }))) },
    { id: 'library', label: 'Library', icon: 'book', module: 'library', render: withChild((r, c, d) => r.append(card({ title: 'Library books', subtitle: 'Due-date countdown', body: libraryList(d.library) }))) },
    { id: 'transport', label: 'Transport', icon: 'bus', module: 'transport', render: withChild((r, c, d) => r.append(transportCard(d.transport))) },
    { id: 'hostel', label: 'Hostel', icon: 'bed', module: 'hostel', render: withChild((r, c, d) => r.append(hostelCard(d.hostel))) },
    { id: 'fees', label: 'Fees', icon: 'wallet', module: 'fees', title: 'Fees & Invoices', render: renderFees },
  ],
}).catch((e) => document.getElementById('app').replaceChildren(errorBox(e)));
