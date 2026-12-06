/**
 * Academic Calendar screen — shared by Admin, Faculty, Student and Parent dashboards.
 * One read-only merged feed (/api/common/calendar.php): school days & off days, holidays, vacations,
 * exam windows, events (school-wide + per grade), exam dates and birthdays. Admins can also add/edit/delete
 * events and set the Saturday rule. Built with DOM nodes only (no innerHTML for data).
 */
import { get, post, patch, del } from '../api.js';
import { h, card, fmt, badge, segmented, formModal, confirmDialog, toast, icon, emptyState } from '../ui.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TYPES = {
  HOLIDAY: { label: 'Holiday', dot: 'bg-rose-500', cell: 'bg-rose-100 text-rose-800' },
  VACATION: { label: 'Vacation', dot: 'bg-amber-500', cell: 'bg-amber-100 text-amber-900' },
  EXAM_PERIOD: { label: 'Exams', dot: 'bg-violet-500', cell: 'bg-violet-100 text-violet-800' },
  EVENT: { label: 'Event', dot: 'bg-sky-500', cell: 'bg-sky-100 text-sky-800' },
  SPECIAL_WORKING_DAY: { label: 'Special working day', dot: 'bg-emerald-500', cell: 'bg-emerald-100 text-emerald-800' },
};
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const eachDay = (a, b, fn) => { for (let t = Date.parse(a); t <= Date.parse(b); t += 864e5) fn(new Date(t).toISOString().slice(0, 10)); };

/** date → { off, events[], exams[], birthdays[] } */
function indexData(d) {
  const map = {};
  const at = (k) => (map[k] ??= { off: null, events: [], exams: [], birthdays: [] });
  d.off_days.forEach((o) => { at(o.date).off = o; });
  d.events.forEach((e) => eachDay(e.start_date < d.from ? d.from : e.start_date, e.end_date > d.to ? d.to : e.end_date, (k) => at(k).events.push(e)));
  d.exams.forEach((e) => at(e.date).exams.push(e));
  d.birthdays.forEach((b) => at(b.date).birthdays.push(b));
  return map;
}

function cellTone(info) {
  if (!info) return 'bg-white/60 text-slate-800';
  const ev = info.events.find((e) => e.type === 'HOLIDAY' || e.type === 'VACATION');
  if (info.off && ev) return TYPES[ev.type].cell;
  if (info.events.some((e) => e.type === 'SPECIAL_WORKING_DAY')) return TYPES.SPECIAL_WORKING_DAY.cell;
  if (info.off) return 'bg-slate-100 text-slate-400';
  if (info.events.some((e) => e.type === 'EXAM_PERIOD') || info.exams.length) return TYPES.EXAM_PERIOD.cell;
  if (info.events.some((e) => e.type === 'EVENT')) return TYPES.EVENT.cell;
  return 'bg-white/60 text-slate-800';
}

function monthGrid(year, month, map, { onPick, selected, mini = false }) {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const today = new Date().toISOString().slice(0, 10);
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('span'));
  for (let d = 1; d <= days; d++) {
    const k = iso(year, month, d), info = map[k];
    const dots = [];
    if (!mini && info) {
      if (info.exams.length) dots.push('bg-violet-500');
      if (info.birthdays.length) dots.push('bg-pink-500');
    }
    cells.push(h('button', {
      type: 'button', 'data-date': k, 'aria-label': `${fmt.date(k)}${info?.off ? ` — ${info.off.reason}` : ''}`,
      class: `relative grid ${mini ? 'h-7 text-[11px]' : 'h-14 sm:h-20 content-start justify-items-start p-1.5 text-sm'} place-items-center rounded-xl font-medium transition hover:ring-2 hover:ring-brand-300 ${cellTone(info)} ${k === today ? 'ring-2 ring-brand-500' : ''} ${selected === k ? 'outline outline-2 outline-brand-600' : ''}`,
      onclick: () => onPick(k),
    }, h('span', {}, d),
    !mini && info?.events[0] ? h('span', { class: 'mt-0.5 hidden w-full truncate text-left text-[10px] font-semibold leading-tight sm:block' }, info.events[0].title) : null,
    dots.length ? h('span', { class: 'absolute bottom-1 right-1.5 flex gap-0.5' }, dots.map((c) => h('i', { class: `h-1.5 w-1.5 rounded-full ${c}` }))) : null));
  }
  return h('div', { class: `grid grid-cols-7 ${mini ? 'gap-0.5' : 'gap-1.5'}` },
    DOW.map((n) => h('span', { class: `text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400 ${mini ? 'sr-only' : ''}` }, n)), cells);
}

function dayPanel(date, map) {
  const info = map[date];
  const rows = [];
  if (info?.off) rows.push(h('li', { class: 'flex items-center gap-2 text-sm' }, badge('No classes', 'slate'), h('span', { class: 'text-slate-600' }, info.off.reason)));
  (info?.events || []).forEach((e) => rows.push(h('li', { class: 'rounded-xl bg-white/70 p-3 ring-1 ring-inset ring-white' },
    h('div', { class: 'flex flex-wrap items-center gap-2' }, h('i', { class: `h-2.5 w-2.5 rounded-full ${TYPES[e.type].dot}` }), h('b', { class: 'text-sm text-slate-900' }, e.title),
      badge(e.grade_name || 'Whole school', e.grade_name ? 'violet' : 'blue')),
    h('p', { class: 'mt-1 text-xs text-slate-500' }, `${TYPES[e.type].label} · ${e.start_date === e.end_date ? fmt.date(e.start_date) : `${fmt.date(e.start_date)} – ${fmt.date(e.end_date)}`}${e.classes_held ? ' · classes are held' : ''}`),
    e.description ? h('p', { class: 'mt-1 text-sm text-slate-600' }, e.description) : null)));
  (info?.exams || []).forEach((x) => rows.push(h('li', { class: 'rounded-xl bg-violet-50/80 p-3' },
    h('b', { class: 'text-sm text-violet-900' }, x.name), h('p', { class: 'text-xs text-violet-700' }, `${x.subjects.join(', ')} · ${x.grades.join(', ')}`))));
  (info?.birthdays || []).forEach((b) => rows.push(h('li', { class: 'flex items-center gap-2 rounded-xl bg-pink-50/80 px-3 py-2 text-sm' },
    h('span', { 'aria-hidden': 'true' }, '🎂'), h('span', { class: 'flex-1 font-medium text-slate-800' }, b.name), h('span', { class: 'text-xs text-slate-500' }, b.grade_name || (b.role === 'FACULTY' ? 'Teacher' : 'Student')))));
  return h('div', { id: 'calendar-day', class: 'space-y-3' },
    h('h3', { class: 'text-sm font-semibold text-slate-900' }, fmt.date(date)),
    rows.length ? h('ul', { class: 'space-y-2' }, rows) : h('p', { class: 'text-sm text-slate-500' }, 'A regular school day — nothing special scheduled.'));
}

export async function renderCalendar(root, ctx) {
  const isAdmin = ctx.me.user.role === 'ADMIN';
  const state = { view: 'month', year: null, month: new Date().getMonth(), selected: null, filter: 'ALL', data: null, map: {}, grades: [] };
  const box = h('div', { id: 'calendar', class: 'space-y-6' });
  root.append(box);

  const load = async () => {
    const [d, g] = await Promise.all([get('/api/common/calendar.php'), isAdmin ? get('admin/departments') : Promise.resolve({ items: [] })]);
    state.data = d; state.grades = g.items; state.map = indexData(d);
    if (state.year === null) {
      const now = new Date();
      const start = new Date(d.from), end = new Date(d.to);
      const inside = now >= start && now <= end;
      state.year = inside ? now.getFullYear() : start.getFullYear();
      state.month = inside ? now.getMonth() : start.getMonth();
    }
  };

  const eventForm = (ev) => formModal({
    title: ev ? 'Edit calendar event' : 'Add calendar event', id: 'calendar-form', submitText: ev ? 'Save changes' : 'Add event', successMessage: ev ? 'Event updated' : 'Event added',
    fields: [
      { name: 'title', label: 'Title', required: true, full: true, value: ev?.title },
      { name: 'type', label: 'Type', type: 'select', required: true, value: ev?.type || 'HOLIDAY', options: Object.entries(TYPES).map(([value, t]) => ({ value, label: t.label })) },
      { name: 'department_id', label: 'Applies to', type: 'select', placeholder: 'Whole school', value: ev?.department_id || '', options: state.grades.map((g) => ({ value: g.id, label: g.name })) },
      { name: 'start_date', label: 'Start date', type: 'date', required: true, value: ev?.start_date },
      { name: 'end_date', label: 'End date', type: 'date', required: true, value: ev?.end_date },
      { name: 'description', label: 'Notes', type: 'textarea', full: true, value: ev?.description || '' },
      ...(!ev && ctx.modules?.notices ? [{ name: 'post_notice', label: 'Also post this on the Notice Board', type: 'checkbox', value: false }] : []),
      { name: 'classes_held', label: 'Classes are held on this holiday/vacation (special circumstance)', type: 'checkbox', value: !!ev?.classes_held, hint: 'Lets faculty mark attendance on these days.' },
    ],
    onSubmit: async (v) => {
      const body = { ...v, department_id: v.department_id || null, description: v.description || null, classes_held: !!v.classes_held, post_notice: !!v.post_notice };
      if (ev) await patch(`/api/admin/calendar.php?id=${ev.id}`, body); else await post('/api/admin/calendar.php', body);
      await load(); draw();
    },
  });

  const settingsForm = () => formModal({
    title: 'Working week', description: 'Monday–Friday are school days. Choose how Saturdays work.', id: 'calendar-settings-form', successMessage: 'Calendar settings saved',
    fields: [
      { name: 'saturday_rule', label: 'Saturdays', type: 'select', required: true, value: state.data.settings.saturday_rule, options: [{ value: 'ALTERNATE', label: 'Alternate Saturdays off' }, { value: 'ALL_OFF', label: 'All Saturdays off' }, { value: 'ALL_WORKING', label: 'All Saturdays working' }] },
      { name: 'first_off_saturday', label: 'A Saturday that is OFF (anchor for "alternate")', type: 'date', hint: 'Every other Saturday from this date is off. Leave blank to start from the first Saturday of the year.' },
      { name: 'block_attendance_when_closed', label: 'Block attendance on weekly-off days (Sundays / off Saturdays)', type: 'checkbox', value: true, hint: 'Holidays and vacations are always blocked unless "classes are held".' },
    ],
    onSubmit: async (v) => { await post('/api/admin/calendar.php?settings=1', { ...v, first_off_saturday: v.first_off_saturday || null, block_attendance_when_closed: !!v.block_attendance_when_closed }); await load(); draw(); },
  });

  const legend = h('div', { class: 'flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600', 'aria-label': 'Legend' },
    ...Object.values(TYPES).map((t) => h('span', { class: 'inline-flex items-center gap-1.5' }, h('i', { class: `h-2.5 w-2.5 rounded-full ${t.dot}` }), t.label)),
    h('span', { class: 'inline-flex items-center gap-1.5' }, h('i', { class: 'h-2.5 w-2.5 rounded-full bg-slate-300' }), 'Weekly off'),
    h('span', { class: 'inline-flex items-center gap-1.5' }, h('i', { class: 'h-2.5 w-2.5 rounded-full bg-pink-500' }), 'Birthdays'));

  const draw = () => {
    const d = state.data;
    const pick = (k) => { state.selected = k; const dt = new Date(k); state.month = dt.getUTCMonth(); state.year = dt.getUTCFullYear(); draw(); };
    const workDays = (() => { let n = 0; eachDay(d.from, d.to, (k) => { if (!state.map[k]?.off) n += 1; }); return n; })();
    const todayIso = new Date().toISOString().slice(0, 10);
    const upcoming = d.events.filter((e) => state.filter === 'ALL' || e.type === state.filter);

    const views = segmented([{ id: 'cal-v-month', value: 'month', label: 'Month' }, { id: 'cal-v-year', value: 'year', label: 'Year' }, { id: 'cal-v-agenda', value: 'agenda', label: 'Agenda' }], state.view, (v) => { state.view = v; draw(); }, { id: 'calendar-views' });
    const filter = h('select', { class: 'input !min-h-[40px] w-auto', 'aria-label': 'Filter by type', id: 'calendar-filter', onchange: (e) => { state.filter = e.target.value; draw(); } },
      h('option', { value: 'ALL' }, 'All types'), Object.entries(TYPES).map(([v, t]) => h('option', { value: v, selected: v === state.filter }, t.label)));

    let main;
    if (state.view === 'month') {
      main = card({
        id: 'calendar-month', title: `${MONTHS[state.month]} ${state.year}`,
        actions: [
          h('button', { type: 'button', class: 'btn-secondary !min-h-[40px]', 'aria-label': 'Previous month', id: 'cal-prev', onclick: () => { state.month -= 1; if (state.month < 0) { state.month = 11; state.year -= 1; } draw(); } }, '‹'),
          h('button', { type: 'button', class: 'btn-secondary !min-h-[40px]', id: 'cal-today', onclick: () => { const n = new Date(); state.year = n.getFullYear(); state.month = n.getMonth(); state.selected = n.toISOString().slice(0, 10); draw(); } }, 'Today'),
          h('button', { type: 'button', class: 'btn-secondary !min-h-[40px]', 'aria-label': 'Next month', id: 'cal-next', onclick: () => { state.month += 1; if (state.month > 11) { state.month = 0; state.year += 1; } draw(); } }, '›'),
        ],
        body: h('div', { class: 'space-y-4' }, monthGrid(state.year, state.month, state.map, { onPick: pick, selected: state.selected }), legend),
      });
    } else if (state.view === 'year') {
      const startY = new Date(d.from).getUTCFullYear(), s = new Date(d.from).getUTCMonth();
      const months = Array.from({ length: 12 }, (_, i) => ({ y: startY + Math.floor((s + i) / 12), m: (s + i) % 12 }));
      main = card({
        id: 'calendar-year', title: d.academic_year ? `Academic year ${d.academic_year.name}` : 'Year overview',
        body: h('div', { class: 'space-y-4' }, h('div', { class: 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3' }, months.map(({ y, m }) => h('div', {},
          h('h3', { class: 'mb-1.5 text-sm font-semibold text-slate-800' }, `${MONTHS[m]} ${y}`), monthGrid(y, m, state.map, { onPick: (k) => { state.view = 'month'; pick(k); }, selected: state.selected, mini: true })))), legend),
      });
    } else {
      const groups = upcoming.length ? upcoming : [];
      main = card({
        id: 'calendar-agenda', title: 'Year schedule', subtitle: 'Every event this academic year (past ones are dimmed)',
        body: groups.length ? h('ul', { class: 'divide-y divide-slate-100' }, groups.map((e) => h('li', { class: `flex items-start gap-3 py-3 ${e.end_date < todayIso ? 'opacity-55' : ''}` },
          h('i', { class: `mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${TYPES[e.type].dot}` }),
          h('div', { class: 'min-w-0 flex-1' }, h('div', { class: 'font-semibold text-slate-900' }, e.title), h('div', { class: 'text-xs text-slate-500' }, `${e.start_date === e.end_date ? fmt.date(e.start_date) : `${fmt.date(e.start_date)} – ${fmt.date(e.end_date)}`} · ${TYPES[e.type].label}${e.grade_name ? ` · ${e.grade_name}` : ''}`)),
          isAdmin ? h('div', { class: 'flex gap-1' },
            h('button', { type: 'button', class: 'btn-ghost !min-h-[40px]', 'data-edit': e.id, onclick: () => eventForm(e) }, 'Edit'),
            h('button', { type: 'button', class: 'btn-ghost !min-h-[40px] text-rose-600', 'data-delete': e.id, 'aria-label': `Delete ${e.title}`, onclick: async () => { if (await confirmDialog(`Delete "${e.title}"?`, { confirmText: 'Delete' })) { await del('admin/calendar', { id: e.id }); toast('Event deleted'); await load(); draw(); } } }, icon('trash')),
          ) : null)))
          : emptyState('Nothing scheduled.', 'calendar'),
      });
    }

    const nextHoliday = d.events.find((e) => (e.type === 'HOLIDAY' || e.type === 'VACATION') && e.end_date >= new Date().toISOString().slice(0, 10));
    const nextExam = d.events.find((e) => e.type === 'EXAM_PERIOD' && e.end_date >= new Date().toISOString().slice(0, 10));
    const bdToday = d.birthdays.filter((b) => b.date >= new Date().toISOString().slice(0, 10)).slice(0, 3);

    box.replaceChildren(
      h('div', { class: 'flex flex-wrap items-center gap-3' }, views, filter,
        h('a', { class: 'btn-secondary ml-auto', id: 'calendar-ics', href: '/api/common/calendar.php?format=ics', download: 'academic-calendar.ics' }, icon('download'), 'Export .ics'),
        isAdmin ? h('div', { class: 'flex gap-2' },
          h('button', { type: 'button', class: 'btn-secondary', id: 'calendar-settings', onclick: settingsForm }, 'Working week'),
          h('button', { type: 'button', class: 'btn-primary', id: 'calendar-add', onclick: () => eventForm(null) }, icon('plus'), 'Add event')) : null),
      h('div', { class: 'grid grid-cols-2 gap-4 lg:grid-cols-4' }, [
        ['School days', workDays, 'green', 'Mon–Fri + working Saturdays'],
        ['Next break', nextHoliday ? nextHoliday.title : '—', 'amber', nextHoliday ? fmt.date(nextHoliday.start_date) : 'None scheduled'],
        ['Next exams', nextExam ? nextExam.title : '—', 'violet', nextExam ? fmt.date(nextExam.start_date) : 'None scheduled'],
        ['Coming birthdays', bdToday.length ? bdToday.map((b) => b.name.split(' ')[0]).join(', ') : '—', 'brand', bdToday[0] ? fmt.date(bdToday[0].date) : 'None soon'],
      ].map(([label, value, tone, hint]) => h('div', { class: `stat stat-${tone}` }, h('div', { class: 'min-w-0' },
        h('div', { class: 'truncate text-lg font-bold text-slate-900', 'data-value': '' }, String(value)), h('div', { class: 'stat-label' }, label), h('div', { class: 'truncate text-xs text-slate-500' }, hint))))),
      h('div', { class: 'grid gap-6 lg:grid-cols-3' },
        h('div', { class: 'lg:col-span-2' }, main),
        card({ title: 'Day details', subtitle: state.selected ? undefined : 'Pick a day on the calendar', body: state.selected ? dayPanel(state.selected, state.map) : emptyState('Select a date to see classes, exams and birthdays.', 'calendar') })),
    );
  };

  await load();
  draw();
}
