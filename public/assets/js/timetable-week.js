/**
 * Weekly timetable grid: periods down the side (y), days of the week across the top (x),
 * with ‹ › week navigation. Overlays the academic calendar for each date: holidays / weekly offs
 * span the whole row, exam days and special working days are flagged. DOM nodes only.
 */
import { h, badge } from './ui.js';
import { loadCalendar } from './calendar-widgets.js';

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const mondayOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
const label = (a, b) => (a.getMonth() === b.getMonth() ? `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}` : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`);

export function weekTimetable(slots, { id = 'week-timetable', showFaculty = false, showClass = true, hideSubject = false } = {}) {
  const host = h('div', { id, class: 'space-y-4' });
  if (!slots?.length) { host.append(h('p', { class: 'py-8 text-center text-sm text-slate-500' }, 'No timetable published yet.')); return host; }

  const periods = [...new Map(slots.map((s) => [`${s.start_time}|${s.end_time}`, s])).values()]
    .sort((a, b) => a.start_time.localeCompare(b.start_time) || a.end_time.localeCompare(b.end_time));
  const key = (s) => `${s.start_time}|${s.end_time}`;
  const hasSat = slots.some((s) => s.day_of_week === 'SATURDAY');
  const days = hasSat ? DAYS : DAYS.slice(0, 5);
  let monday = mondayOf(new Date());
  let cal = null;

  const draw = () => {
    const todayIso = isoLocal(new Date());
    const end = addDays(monday, days.length - 1);
    const off = new Map((cal?.off_days || []).map((o) => [o.date, o]));
    const nav = h('div', { class: 'flex flex-wrap items-center gap-2' },
      h('button', { type: 'button', class: 'btn-secondary !min-h-[40px]', id: `${id}-prev`, 'aria-label': 'Previous week', onclick: () => { monday = addDays(monday, -7); draw(); } }, '‹'),
      h('div', { class: 'min-w-[11rem] text-center text-sm font-semibold text-slate-900', id: `${id}-label`, 'aria-live': 'polite' }, label(monday, end)),
      h('button', { type: 'button', class: 'btn-secondary !min-h-[40px]', id: `${id}-next`, 'aria-label': 'Next week', onclick: () => { monday = addDays(monday, 7); draw(); } }, '›'),
      h('button', { type: 'button', class: 'btn-ghost !min-h-[40px]', id: `${id}-today`, onclick: () => { monday = mondayOf(new Date()); draw(); } }, 'This week'));

    const info = days.map((day, di) => {
      const date = addDays(monday, di), iso = isoLocal(date);
      const o = off.get(iso);
      const special = (cal?.events || []).find((e) => e.start_date <= iso && e.end_date >= iso && (e.type === 'SPECIAL_WORKING_DAY' || e.classes_held));
      return { day, date, iso, closed: o && !special ? o : null, special, exams: (cal?.exams || []).filter((e) => e.date === iso), isToday: iso === todayIso };
    });

    // Days across the top (x), periods down the side (y).
    const head = h('tr', {},
      h('th', { scope: 'col', class: 'sticky left-0 z-10 w-[7.5rem] min-w-[7.5rem] bg-slate-50 px-4 py-4 text-left align-bottom text-xs font-semibold uppercase tracking-wider text-slate-500' }, 'Period'),
      info.map((d) => h('th', { scope: 'col', 'data-day': d.day, 'data-date': d.iso, 'data-closed': d.closed ? 'true' : null, class: `min-w-[8rem] px-4 py-4 text-left align-bottom ${d.isToday ? 'bg-brand-50' : ''}` },
        h('div', { class: 'text-[15px] font-semibold leading-tight text-slate-900' }, d.day.slice(0, 1) + d.day.slice(1).toLowerCase()),
        h('div', { class: 'mt-1 text-xs font-medium text-slate-500' }, `${d.date.getDate()} ${MONTHS[d.date.getMonth()]}`),
        d.isToday || d.exams.length || d.special ? h('div', { class: 'mt-2 flex flex-wrap gap-1.5' },
          d.isToday ? badge('Today', 'violet') : null, d.exams.length ? badge('Exam day', 'violet') : null, d.special ? badge('Classes held', 'amber') : null) : null)));

    const rows = periods.map((p, pi) => h('tr', { 'data-period': key(p), class: 'border-t border-slate-100' },
      h('th', { scope: 'row', class: 'sticky left-0 z-10 w-[7.5rem] min-w-[7.5rem] bg-white px-4 py-4 text-left align-top' },
        h('div', { class: 'text-sm font-semibold text-slate-800' }, `Period ${pi + 1}`),
        h('div', { class: 'mt-1 text-xs font-medium tabular-nums text-slate-500' }, `${p.start_time} – ${p.end_time}`)),
      info.map((d) => {
        if (d.closed) {
          // One merged "No classes" block per closed day, drawn in the first period row.
          return pi === 0 ? h('td', { rowspan: periods.length, 'data-closed-cell': 'true', 'data-day': d.day, class: 'px-3 py-3 align-top' },
            h('div', { class: 'flex h-full min-h-[5rem] flex-col items-start gap-1 rounded-xl bg-slate-100/80 px-3.5 py-3 text-sm text-slate-600' },
              h('span', { 'aria-hidden': 'true' }, d.closed.kind === 'weekly' ? '🌙' : '🏖️'), h('b', { class: 'font-semibold' }, 'No classes'), h('span', { class: 'text-xs' }, d.closed.reason))) : null;
        }
        const here = slots.filter((s) => s.day_of_week === d.day && key(s) === key(p));
        return h('td', { class: `h-[5.5rem] px-3 py-3 align-top ${d.isToday ? 'bg-brand-50/40' : ''}`, 'data-day': d.day },
          here.map((s) => h('div', { class: 'mb-2 rounded-xl bg-white px-3.5 py-3 ring-1 ring-inset ring-slate-100 last:mb-0', style: { boxShadow: 'var(--neu-raised-sm)' } },
            h('div', { class: 'truncate text-sm font-semibold text-slate-900' }, hideSubject ? s.class_name : s.subject_name),
            h('div', { class: 'mt-0.5 text-xs leading-snug text-slate-500' }, [showClass && !hideSubject ? s.class_name : null, s.room, showFaculty ? s.faculty_name : null].filter(Boolean).join(' · ')))));
      })));

    host.replaceChildren(nav, h('div', { class: 'table-wrap rounded-2xl ring-1 ring-inset ring-slate-100' },
      h('table', { class: 'w-full min-w-[760px] table-fixed border-collapse text-left', id: `${id}-table` }, h('thead', { class: 'bg-slate-50' }, head), h('tbody', {}, rows))));
  };

  draw();
  loadCalendar().then((c) => { cal = c; draw(); });
  return host;
}
