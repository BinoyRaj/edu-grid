/** Shared dashboard widgets: Birthday Spotlight, Notice Board, alerts, timetable. */
import { get } from './api.js';
import { h, icon, card, fmt, emptyState, badge, dataTable, segmented } from './ui.js';
import { weekTimetable } from './timetable-week.js';

const DAY_ORDER = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

/** Celebratory "Happy Birthday!" card for the logged-in student/teacher. */
export function birthdayCard(name) {
  return h('section', { id: 'birthday-card', class: 'relative overflow-hidden rounded-3xl bg-gradient-to-r from-pink-500 via-fuchsia-500 to-violet-600 p-6 text-white shadow-xl shadow-fuchsia-500/20 animate-slide-up' },
    h('div', { class: 'absolute -right-6 -top-6 text-8xl opacity-20 select-none', 'aria-hidden': 'true' }, '🎉'),
    h('div', { class: 'relative flex items-center gap-4' },
      h('div', { class: 'grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20 text-3xl', 'aria-hidden': 'true' }, '🎂'),
      h('div', {},
        h('h2', { class: 'text-2xl font-bold tracking-tight' }, 'Happy Birthday!'),
        h('p', { class: 'text-white/90' }, `Wishing you a wonderful year ahead, ${String(name).split(' ')[0]}! 🎈`))));
}

/** "Today's Birthdays" widget (institution-scoped by the API). */
export function birthdaysWidget(data) {
  const people = data?.people || [];
  return card({
    id: 'birthdays-widget', title: "Today's Birthdays", subtitle: fmt.date(data?.date),
    body: people.length
      ? h('ul', { class: 'space-y-2' }, people.map((p) => h('li', { class: 'flex items-center gap-3 rounded-xl bg-pink-50/70 px-3 py-2.5' },
        h('span', { class: 'text-xl', 'aria-hidden': 'true' }, '🎂'),
        h('span', { class: 'flex-1 text-sm font-medium text-slate-800', 'data-birthday-name': '' }, p.name, p.is_me ? ' (you)' : ''),
        badge(p.role === 'FACULTY' ? 'Teacher' : 'Student', p.role === 'FACULTY' ? 'violet' : 'blue'))))
      : emptyState('No birthdays today.', 'cake'),
  });
}

export function noticesWidget(items, { limit = 4 } = {}) {
  return card({
    id: 'notices-widget', title: 'Notice Board', subtitle: 'Latest announcements',
    body: items?.length
      ? h('ul', { class: 'space-y-3' }, items.slice(0, limit).map((n) => h('li', { class: 'rounded-xl border border-slate-100 bg-white p-3.5', 'data-notice-title': n.title },
        h('div', { class: 'flex flex-wrap items-center gap-2' },
          h('h3', { class: 'text-sm font-semibold text-slate-900' }, n.title),
          n.target_role !== 'ALL' ? badge(fmt.title(n.target_role), 'violet') : null),
        h('p', { class: 'mt-1 whitespace-pre-line text-sm text-slate-600' }, n.body),
        h('p', { class: 'mt-2 text-xs text-slate-400' }, `${n.created_by_name || 'Admin'} · ${fmt.date(n.created_at)}`))))
      : emptyState('No notices right now.', 'megaphone'),
  });
}

/** Load birthdays + notices in parallel (notices only when the module is on). */
export async function loadEngagement(modules) {
  const [birthdays, notices] = await Promise.all([
    get('/api/common/birthdays.php').catch(() => null),
    modules?.notices ? get('/api/common/notices.php').then((d) => d.items).catch(() => []) : Promise.resolve(null),
  ]);
  return { birthdays, notices };
}

export function lowAttendanceAlert(pct) {
  return h('div', { id: 'low-attendance-alert', class: 'alert-warn flex items-start gap-3', role: 'alert' },
    h('span', { class: 'text-amber-600' }, icon('alert')),
    h('div', {}, h('p', { class: 'font-semibold' }, 'Low attendance alert'),
      h('p', {}, `Attendance is ${fmt.pct(pct)}, below the required 75%. Please attend classes regularly.`)));
}

/** True when everything listed is the same single subject (a one-subject teacher). */
export const soleSubject = (items) => new Set((items || []).map((i) => i.subject_name)).size <= 1;

export function timetableGrid(slots, { id = 'timetable', hideSubject = false } = {}) {
  if (!slots?.length) return h('div', { id }, emptyState('No timetable published yet.', 'calendar'));
  const today = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'][new Date().getDay()];
  return h('div', { id, class: 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3' }, DAY_ORDER.filter((d) => slots.some((s) => s.day_of_week === d)).map((d) =>
    h('div', { class: `rounded-2xl p-4 ring-1 ${d === today ? 'bg-brand-50/70 ring-brand-200' : 'bg-white ring-slate-100'}` },
      h('div', { class: 'mb-3 flex items-center justify-between' },
        h('h3', { class: 'text-sm font-semibold text-slate-900' }, fmt.title(d)),
        d === today ? badge('Today', 'violet') : null),
      h('ul', { class: 'space-y-2' }, slots.filter((s) => s.day_of_week === d).map((s) => h('li', { class: 'flex gap-3 rounded-xl bg-white/80 p-2.5 ring-1 ring-slate-100' },
        h('div', { class: 'w-24 shrink-0 text-xs font-semibold text-brand-700' }, `${s.start_time} – ${s.end_time}`),
        h('div', { class: 'min-w-0 text-sm' },
          h('div', { class: 'truncate font-medium text-slate-800' }, hideSubject ? s.class_name : s.subject_name),
          h('div', { class: 'truncate text-xs text-slate-500' }, [hideSubject ? null : s.class_name, s.room, s.faculty_name].filter(Boolean).join(' · ')))))))));
}

/** Weekly grid (days × periods, week navigation) with the classic by-day cards one tab away. */
export function timetableViews(slots, opts = {}) {
  const wrap = h('div', { class: 'space-y-4' });
  const show = (v) => wrap.replaceChildren(segmented([{ id: 'tt-v-week', value: 'week', label: 'Week grid' }, { id: 'tt-v-day', value: 'day', label: 'By day' }], v, show, { id: 'tt-views' }), v === 'week' ? weekTimetable(slots, opts) : timetableGrid(slots, { hideSubject: opts.hideSubject }));
  show('week');
  return wrap;
}

export function todaysClasses(slots, { hideSubject = false } = {}) {
  const today = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'][new Date().getDay()];
  const list = (slots || []).filter((s) => s.day_of_week === today);
  return card({
    id: 'todays-classes', title: "Today's Classes", subtitle: fmt.title(today),
    body: list.length ? h('ul', { class: 'space-y-2' }, list.map((s) => h('li', { class: 'flex items-center gap-3 rounded-xl bg-slate-50 p-3' },
      h('div', { class: 'grid h-10 w-10 place-items-center rounded-xl bg-white text-brand-600 ring-1 ring-slate-100' }, icon('clock')),
      h('div', { class: 'min-w-0 flex-1' }, h('div', { class: 'text-sm font-semibold' }, hideSubject ? s.class_name : s.subject_name), h('div', { class: 'text-xs text-slate-500' }, [hideSubject ? null : s.class_name, s.room].filter(Boolean).join(' · '))),
      h('div', { class: 'text-xs font-semibold text-slate-600' }, `${s.start_time}–${s.end_time}`))))
      : emptyState('No classes scheduled today.', 'calendar'),
  });
}

/** Results table (all academic years). */
export function resultsTable(results) {
  return dataTable({
    id: 'results-table', empty: 'No exam results published yet.', emptyIcon: 'chart', rows: results,
    rowAttrs: (r) => ({ 'data-exam': r.exam_name }),
    columns: [
      { label: 'Exam', render: (r) => h('div', {}, h('div', { class: 'font-medium text-slate-900' }, r.exam_name), h('div', { class: 'text-xs text-slate-500' }, fmt.date(r.exam_date))) },
      { label: 'Subject', key: 'subject_name' },
      { label: 'Year', render: (r) => h('span', {}, r.academic_year_name, r.year_is_active ? '' : ' (archived)') },
      { label: 'Marks', render: (r) => `${fmt.num(r.marks_obtained)} / ${r.max_marks}` },
      { label: 'Score', render: (r) => badge(fmt.pct(r.percentage), r.percentage >= 75 ? 'green' : r.percentage >= 40 ? 'amber' : 'red', { 'data-percentage': '' }) },
    ],
  });
}

export function attendanceBreakdown(att) {
  return h('div', { class: 'space-y-4' },
    h('div', { class: 'grid gap-3 sm:grid-cols-2' }, (att.by_class || []).map((c) => h('div', { class: 'rounded-2xl bg-white p-4 ring-1 ring-slate-100' },
      h('div', { class: 'flex items-center justify-between' },
        h('div', { class: 'text-sm font-semibold text-slate-900' }, c.subject_name),
        badge(fmt.pct(c.percentage), c.percentage === null ? 'slate' : c.is_low ? 'red' : 'green')),
      h('div', { class: 'mt-3 h-2 overflow-hidden rounded-full bg-slate-100' },
        h('div', { class: `h-full rounded-full ${c.is_low ? 'bg-rose-500' : 'bg-emerald-500'}`, style: { width: `${c.percentage ?? 0}%` } })),
      h('div', { class: 'mt-2 text-xs text-slate-500' }, `${c.present} present · ${c.late} late · ${c.absent} absent · ${c.excused} excused`)))),
    dataTable({
      id: 'attendance-recent', empty: 'No attendance records yet.', rows: att.recent || [],
      columns: [{ label: 'Date', render: (r) => fmt.date(r.date) }, { label: 'Subject', key: 'subject_name' },
        { label: 'Status', render: (r) => badge(fmt.title(r.status), { PRESENT: 'green', ABSENT: 'red', LATE: 'amber', EXCUSED: 'blue' }[r.status]) }],
    }));
}

export function libraryList(books, { id = 'library-widget' } = {}) {
  if (!books?.length) return h('div', { id }, emptyState('No books borrowed right now.', 'book'));
  return h('ul', { id, class: 'space-y-2' }, books.map((b) => h('li', { class: 'flex items-center gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-100', 'data-book': b.title },
    h('div', { class: 'grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600' }, icon('book')),
    h('div', { class: 'min-w-0 flex-1' }, h('div', { class: 'truncate text-sm font-semibold text-slate-900' }, b.title),
      h('div', { class: 'text-xs text-slate-500' }, `${b.author} · due ${fmt.date(b.due_date)}`)),
    badge(fmt.daysLeft(b.days_left), b.days_left < 0 ? 'red' : b.days_left <= 3 ? 'amber' : 'green', { 'data-days-left': String(b.days_left) }))));
}

export function transportCard(t) {
  if (!t) return card({ id: 'transport-card', title: 'Transport', body: emptyState('No bus route allotted.', 'bus') });
  const row = (label, value, id) => h('div', { class: 'rounded-xl bg-slate-50 p-3' }, h('dt', { class: 'text-xs text-slate-500' }, label), h('dd', { class: 'mt-0.5 text-sm font-semibold text-slate-900', id }, value));
  return card({
    id: 'transport-card', title: 'Transport', subtitle: t.route_name,
    body: h('dl', { class: 'grid grid-cols-2 gap-3' },
      row('Bus number', t.bus_number, 'bus-number'), row('Pickup time', t.pickup_time, 'pickup-time'),
      row('Route', t.route_name, 'route-name'), row('Stop', t.stop_name, 'stop-name'),
      row('Driver', t.driver_name), row('Driver phone', t.driver_phone)),
  });
}

export function hostelCard(hs) {
  if (!hs) return card({ id: 'hostel-card', title: 'Hostel', body: emptyState('No hostel room allotted.', 'bed') });
  return card({
    id: 'hostel-card', title: 'Hostel', subtitle: `${hs.room.building_name} · Room ${hs.room.room_number}`,
    body: h('div', { class: 'space-y-4' },
      h('div', { class: 'grid grid-cols-2 gap-3' },
        h('div', { class: 'rounded-xl bg-slate-50 p-3' }, h('div', { class: 'text-xs text-slate-500' }, 'Room number'), h('div', { class: 'text-sm font-semibold', id: 'room-number' }, hs.room.room_number)),
        h('div', { class: 'rounded-xl bg-slate-50 p-3' }, h('div', { class: 'text-xs text-slate-500' }, 'Warden'), h('div', { class: 'text-sm font-semibold' }, hs.room.warden_name || '—'))),
      h('div', {},
        h('h3', { class: 'mb-2 text-sm font-semibold text-slate-900' }, `Today's Mess Menu · ${fmt.title(hs.today)}`),
        hs.mess_menu.length ? h('ul', { id: 'mess-menu', class: 'space-y-2' }, hs.mess_menu.map((m) => h('li', { class: 'rounded-xl bg-orange-50/70 p-3' },
          h('div', { class: 'flex items-center justify-between text-xs font-semibold text-orange-700' }, h('span', {}, fmt.title(m.meal_type)), h('span', {}, m.timings)),
          h('div', { class: 'mt-1 text-sm text-slate-700' }, m.menu_items))))
          : h('div', { id: 'mess-menu' }, emptyState('Menu not published for today.', 'food')))),
  });
}

export function assignmentsList(items) {
  if (!items?.length) return h('div', { id: 'assignments-list' }, emptyState('No assignments yet.', 'clipboard'));
  return h('ul', { id: 'assignments-list', class: 'space-y-3' }, items.map((a) => h('li', { class: 'rounded-2xl bg-white p-4 ring-1 ring-slate-100' },
    h('div', { class: 'flex flex-wrap items-start justify-between gap-2' },
      h('div', {}, h('h3', { class: 'font-semibold text-slate-900' }, a.title), h('p', { class: 'text-xs text-slate-500' }, `${a.subject_name} · ${a.class_name}`)),
      badge(a.days_left < 0 ? 'Closed' : `Due ${fmt.date(a.due_date)}`, a.days_left < 0 ? 'slate' : a.days_left <= 2 ? 'amber' : 'blue')),
    a.description ? h('p', { class: 'mt-2 whitespace-pre-line text-sm text-slate-600' }, a.description) : null,
    a.file_url ? h('a', { href: a.file_url, target: '_blank', rel: 'noopener', class: 'btn-soft mt-3' }, icon('download'), 'Download attachment') : null)));
}
