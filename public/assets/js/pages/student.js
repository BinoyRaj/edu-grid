/** Student portal: timetable, attendance, results, assignments, library, transport, hostel. (No fees.) */
import { get } from '../api.js';
import { h, card, stat, fmt, badge, errorBox } from '../ui.js';
import { closedBanner, upcomingBreaksCard } from '../calendar-widgets.js';
import { renderCalendar } from './calendar.js';
import { bootLayout, tierAtLeast } from '../layout.js';
import { gauge, donut, barChart } from '../viz.js';
import {
  timetableViews, birthdayCard, birthdaysWidget, noticesWidget, loadEngagement, todaysClasses, resultsTable,
  attendanceBreakdown, libraryList, transportCard, hostelCard, assignmentsList, lowAttendanceAlert,
} from '../widgets.js';

// Always fetch fresh data so attendance / marks updates show immediately.
const overview = () => get('student/overview');

async function renderOverview(root, ctx) {
  const [d, eng, closed, breaks] = await Promise.all([overview(), loadEngagement(ctx.modules), closedBanner(), upcomingBreaksCard()]);
  const next = d.upcoming_exams?.[0];
  root.append(
    closed,
    d.student.is_birthday ? birthdayCard(d.student.name) : null,
    d.attendance.low_attendance_alert ? lowAttendanceAlert(d.attendance.percentage) : null,
    h('div', { class: 'grid grid-cols-2 gap-4 lg:grid-cols-4' },
      stat('Attendance', fmt.pct(d.attendance.percentage), { iconName: 'check', tone: d.attendance.is_low ? 'red' : 'green', id: 'attendance-pct', hint: `${d.attendance.present + d.attendance.late} of ${d.attendance.present + d.attendance.late + d.attendance.absent} classes` }),
      tierAtLeast(ctx.inst, 'GROWTH')
        ? stat('Next exam', next ? fmt.countdown(next.days_left) : '—', { iconName: 'calendar', tone: 'violet', id: 'exam-countdown', hint: next ? `${next.name} · ${next.subject_name}` : 'No upcoming exams' })
        : stat('Classes', d.classes.length, { iconName: 'building', tone: 'violet' }),
      stat('Results', d.results.length, { iconName: 'chart', tone: 'brand', hint: d.results[0] ? `Latest: ${fmt.pct(d.results[0].percentage)}` : '' }),
      d.modules.library ? stat('Books borrowed', d.library.length, { iconName: 'book', tone: 'sky', hint: d.library[0] ? fmt.daysLeft(d.library[0].days_left) : '' })
        : stat('Subjects', d.classes.length, { iconName: 'layers', tone: 'sky' })),
    h('div', { class: 'grid gap-6 lg:grid-cols-3' },
      h('div', { class: 'space-y-6 lg:col-span-2' },
        d.results.length ? card({ id: 'results-chart', title: 'Result trend', subtitle: 'Score per exam (latest 8)',
          body: barChart(d.results.slice(0, 8).reverse().map((r) => ({ label: r.exam_name, short: r.subject_name, sub: r.subject_name, value: Number(r.percentage) || 0 })), { ariaLabel: 'Exam scores' }) }) : null,
        todaysClasses(d.timetable),
        d.modules.library ? card({ title: 'Borrowed books', subtitle: 'Return before the due date', body: libraryList(d.library) }) : null,
        card({ title: 'Recent results', bodyClass: '', body: resultsTable(d.results.slice(0, 5)) })),
      h('div', { class: 'space-y-6' },
        card({ id: 'attendance-gauge', title: 'Attendance score', subtitle: 'Present + late of all marked classes',
          body: h('div', { class: 'space-y-3' },
            gauge(d.attendance.percentage ?? 0, { label: 'percent attended', tone: d.attendance.is_low ? 'red' : 'green', ariaLabel: `Attendance ${fmt.pct(d.attendance.percentage)}` }),
            h('p', { class: 'text-center text-xs text-slate-500' }, 'Minimum required: 75%')) }),
        tierAtLeast(ctx.inst, 'GROWTH') && d.upcoming_exams.length ? card({
          id: 'upcoming-exams', title: 'Upcoming exams',
          body: h('ul', { class: 'space-y-2' }, d.upcoming_exams.map((e) => h('li', { class: 'flex items-center justify-between rounded-xl bg-violet-50/70 p-3' },
            h('div', {}, h('div', { class: 'text-sm font-semibold' }, e.name), h('div', { class: 'text-xs text-slate-500' }, `${e.subject_name} · ${fmt.date(e.exam_date)}`)),
            badge(fmt.countdown(e.days_left), 'violet')))),
        }) : null,
        breaks,
        eng.birthdays ? birthdaysWidget(eng.birthdays) : null,
        eng.notices ? noticesWidget(eng.notices) : null)),
  );
}

async function renderTimetable(root) {
  const d = await overview();
  root.append(await closedBanner(), card({ title: 'Weekly timetable', subtitle: d.academic_year?.name, body: timetableViews(d.timetable, { showFaculty: true, showClass: false }) }));
}

async function renderAttendance(root) {
  const d = await overview();
  root.append(
    d.attendance.low_attendance_alert ? lowAttendanceAlert(d.attendance.percentage) : null,
    card({ id: 'attendance-donut', title: 'Attendance mix', subtitle: 'Across all marked classes',
      body: donut([
        { label: 'Present', value: d.attendance.present, color: '#10b981' }, { label: 'Late', value: d.attendance.late, color: '#f59e0b' },
        { label: 'Absent', value: d.attendance.absent, color: '#f43f5e' }, { label: 'Excused', value: d.attendance.excused ?? 0, color: '#0ea5e9' },
      ], { centerLabel: 'Attendance mix' }) }),
    card({ title: 'Attendance', subtitle: `Overall ${fmt.pct(d.attendance.percentage)} · ${d.academic_year?.name || ''}`, id: 'attendance-card', body: attendanceBreakdown(d.attendance) }));
}

async function renderResults(root) {
  const d = await overview();
  root.append(card({ title: 'Exam results', subtitle: 'Including archived academic years', bodyClass: '', body: resultsTable(d.results) }));
}

async function renderAssignments(root) {
  const d = await overview();
  root.append(card({ title: 'Assignments', body: assignmentsList(d.assignments) }));
}

async function renderLibrary(root) {
  const d = await overview();
  root.append(card({ title: 'My library books', subtitle: 'Due-date countdown', body: libraryList(d.library) }));
}

async function renderTransport(root) {
  const d = await overview();
  root.append(transportCard(d.transport));
}

async function renderHostel(root) {
  const d = await overview();
  root.append(hostelCard(d.hostel));
}

bootLayout({
  roles: ['STUDENT'],
  sections: [
    { id: 'overview', label: 'Overview', icon: 'home', title: 'My Dashboard', render: renderOverview },
    { id: 'calendar', label: 'Academic Calendar', icon: 'calendar', title: 'Academic Calendar', render: renderCalendar },
    { id: 'timetable', label: 'Timetable', icon: 'calendar', render: renderTimetable },
    { id: 'attendance', label: 'Attendance', icon: 'check', render: renderAttendance },
    { id: 'results', label: 'Results', icon: 'chart', render: renderResults },
    { id: 'assignments', label: 'Assignments', icon: 'clipboard', module: 'assignments', render: renderAssignments },
    { id: 'library', label: 'Library', icon: 'book', module: 'library', render: renderLibrary },
    { id: 'transport', label: 'Transport', icon: 'bus', module: 'transport', render: renderTransport },
    { id: 'hostel', label: 'Hostel', icon: 'bed', module: 'hostel', render: renderHostel },
  ],
}).catch((e) => document.getElementById('app').replaceChildren(errorBox(e)));

