/** Small academic-calendar widgets for the dashboards (banner for closed days, next breaks card). */
import { get } from './api.js';
import { h, card, fmt, badge, icon } from './ui.js';

const todayIso = () => new Date().toISOString().slice(0, 10);

/** Fetch the calendar once per page load (current academic year). */
let cached;
export const loadCalendar = () => (cached ??= get('/api/common/calendar.php').catch(() => null));

/** "School is closed today: Diwali break" — or a note when classes are held on a closure. null on a normal day. */
export async function closedBanner() {
  const d = await loadCalendar();
  if (!d) return null;
  const off = d.off_days.find((o) => o.date === todayIso());
  if (off) {
    return h('div', { id: 'school-closed-banner', class: 'alert-info flex items-center gap-3', role: 'status' },
      h('span', { class: 'text-sky-600' }, icon('calendar')),
      h('div', {}, h('p', { class: 'font-semibold' }, 'No classes today'), h('p', {}, `${off.reason}. Check the Academic Calendar for the next school day.`)));
  }
  const special = d.events.find((e) => e.start_date <= todayIso() && e.end_date >= todayIso() && (e.type === 'SPECIAL_WORKING_DAY' || e.classes_held));
  return special ? h('div', { id: 'special-day-banner', class: 'alert-warn flex items-center gap-3', role: 'status' },
    h('span', { class: 'text-amber-600' }, icon('calendar')),
    h('div', {}, h('p', { class: 'font-semibold' }, 'Classes are held today'), h('p', {}, special.title))) : null;
}

/** Next holidays / vacations / exam windows. */
export async function upcomingBreaksCard({ limit = 4 } = {}) {
  const d = await loadCalendar();
  if (!d) return null;
  const items = d.events.filter((e) => e.end_date >= todayIso() && ['HOLIDAY', 'VACATION', 'EXAM_PERIOD'].includes(e.type)).slice(0, limit);
  const tone = { HOLIDAY: 'red', VACATION: 'amber', EXAM_PERIOD: 'violet' };
  return card({
    id: 'upcoming-breaks', title: 'Coming up', subtitle: 'Holidays, vacations & exam windows',
    body: items.length ? h('ul', { class: 'space-y-2' }, items.map((e) => h('li', { class: 'flex items-center gap-3 rounded-xl bg-white/70 p-3 ring-1 ring-inset ring-white' },
      h('div', { class: 'min-w-0 flex-1' }, h('div', { class: 'truncate text-sm font-semibold text-slate-900' }, e.title),
        h('div', { class: 'text-xs text-slate-500' }, e.start_date === e.end_date ? fmt.date(e.start_date) : `${fmt.date(e.start_date)} – ${fmt.date(e.end_date)}`)),
      badge(e.type === 'EXAM_PERIOD' ? 'Exams' : e.type === 'VACATION' ? 'Vacation' : 'Holiday', tone[e.type]))))
      : h('p', { class: 'text-sm text-slate-500' }, 'Nothing scheduled ahead.'),
  });
}
