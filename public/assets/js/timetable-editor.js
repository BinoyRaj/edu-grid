/**
 * A plain weekly timetable grid for setting up timetables (no dates): bell periods down the side,
 * days across the top. Slots are placed in the period whose time range contains their start time;
 * slots that fit no period are listed under the grid so nothing is ever hidden.
 * editable → empty cells show an "add" button (onAdd) and slots are clickable (onEdit).
 */
import { h, icon } from './ui.js';

const DAY_LABEL = { MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday', THURSDAY: 'Thursday', FRIDAY: 'Friday', SATURDAY: 'Saturday' };

/** Periods to show: the bell schedule, or the distinct slot times when there is none. */
export function periodsFrom(bell, slots) {
  if (bell?.length) return bell;
  return [...new Map((slots || []).map((s) => [`${s.start_time}|${s.end_time}`, s])).values()]
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map((s, i) => ({ period_no: i + 1, start_time: s.start_time, end_time: s.end_time, label: null }));
}

export function weekEditor({ id = 'week-editor', periods, days, slots = [], editable = false, onAdd, onEdit, line1, line2 }) {
  const first = line1 || ((s) => s.subject_name);
  const second = line2 || ((s) => [s.faculty_name, s.room].filter(Boolean).join(' · '));
  const placed = new Set();
  const inPeriod = (s, p) => s.start_time >= p.start_time && s.start_time < p.end_time;

  const head = h('tr', {},
    h('th', { scope: 'col', class: 'sticky left-0 z-10 w-[7.5rem] min-w-[7.5rem] bg-slate-50 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500' }, 'Period'),
    days.map((d) => h('th', { scope: 'col', class: 'min-w-[8.5rem] px-3 py-3 text-left text-sm font-semibold text-slate-800' }, DAY_LABEL[d])));

  const rows = periods.map((p) => h('tr', { class: 'border-t border-slate-100', 'data-period': p.period_no },
    h('th', { scope: 'row', class: 'sticky left-0 z-10 bg-white px-4 py-3 text-left align-top' },
      h('div', { class: 'text-sm font-semibold text-slate-800' }, p.label || `Period ${p.period_no}`),
      h('div', { class: 'mt-0.5 text-xs font-medium tabular-nums text-slate-500' }, `${p.start_time} – ${p.end_time}`)),
    days.map((d) => {
      const here = slots.filter((s) => s.day_of_week === d && inPeriod(s, p));
      here.forEach((s) => placed.add(s.id));
      const cell = h('td', { class: 'h-[4.75rem] px-2 py-2 align-top', 'data-day': d, 'data-period': p.period_no });
      if (here.length) {
        cell.append(...here.map((s) => {
          const body = [h('div', { class: 'truncate text-sm font-semibold text-slate-900' }, first(s)), h('div', { class: 'mt-0.5 text-xs leading-snug text-slate-500' }, second(s))];
          const cls = `block w-full rounded-xl bg-white px-3 py-2 text-left ring-1 ring-inset ${here.length > 1 ? 'ring-rose-300' : 'ring-slate-100'} mb-1 last:mb-0`;
          return editable && onEdit
            ? h('button', { type: 'button', class: `${cls} hover:ring-brand-300`, style: { boxShadow: 'var(--neu-raised-sm)' }, 'data-slot-id': s.id, 'aria-label': `${first(s)}, ${DAY_LABEL[d]} ${p.label || `period ${p.period_no}`} — edit`, onclick: () => onEdit(s, d, p) }, body)
            : h('div', { class: cls, style: { boxShadow: 'var(--neu-raised-sm)' }, 'data-slot-id': s.id }, body);
        }));
      } else if (editable && onAdd) {
        cell.append(h('button', {
          type: 'button', class: 'grid h-full min-h-[3.5rem] w-full place-items-center rounded-xl border border-dashed border-slate-200 text-slate-400 hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-600',
          'aria-label': `Add a class on ${DAY_LABEL[d]}, ${p.label || `period ${p.period_no}`}`, 'data-add': `${d}|${p.period_no}`, onclick: () => onAdd(d, p),
        }, icon('plus', 'h-4 w-4')));
      }
      return cell;
    })));

  const stray = slots.filter((s) => !placed.has(s.id));
  return h('div', { id, class: 'space-y-3' },
    periods.length
      ? h('div', { class: 'table-wrap rounded-2xl ring-1 ring-inset ring-slate-100' },
        h('table', { class: 'w-full min-w-[640px] table-fixed border-collapse text-left', id: `${id}-table` }, h('thead', { class: 'bg-slate-50' }, head), h('tbody', {}, rows)))
      : h('p', { class: 'rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500' }, 'No bell schedule yet — set the periods for this stage under Timetable › Bell schedule.'),
    stray.length ? h('div', { class: 'rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800', id: `${id}-stray` },
      h('b', {}, `${stray.length} slot(s) outside the bell periods: `),
      stray.map((s) => `${DAY_LABEL[s.day_of_week]} ${s.start_time}–${s.end_time} ${first(s)}`).join(' · ')) : null);
}
