/**
 * Tiny UI kit (no framework). All user/DB data is inserted with textContent / text nodes
 * (never innerHTML) to prevent XSS — LLD §8.3.5. innerHTML is used only for constant SVG icons.
 */
import { ApiError } from './api.js';

/* ───────────── Element builder ───────────── */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  appendChildren(el, children);
  return el;
}

export function appendChildren(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const clear = (el) => { el.replaceChildren(); return el; };

/* ───────────── Icons (constant markup only) ───────────── */
const ICONS = {
  home: 'M2.25 12l8.954-8.955a1.126 1.126 0 011.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25',
  calendar: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5',
  building: 'M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21',
  book: 'M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25',
  users: 'M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z',
  user: 'M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z',
  clipboard: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z',
  check: 'M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  chart: 'M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z',
  upload: 'M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5',
  megaphone: 'M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 110-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 01-1.44-4.282m3.102.069a18.03 18.03 0 01-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 018.835 2.535M10.34 6.66a23.847 23.847 0 008.835-2.535m0 0A23.74 23.74 0 0018.795 3m.38 1.125a23.91 23.91 0 011.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 001.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 010 3.46',
  wallet: 'M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z',
  bus: 'M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12',
  bed: 'M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75',
  grad: 'M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342M6.75 15a.75.75 0 100-1.5.75.75 0 000 1.5zm0 0v-3.675A55.378 55.378 0 0112 8.443m-7.007 11.55A5.981 5.981 0 006.75 15.75v-1.5',
  doc: 'M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z',
  logout: 'M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9',
  menu: 'M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5',
  x: 'M6 18L18 6M6 6l12 12',
  plus: 'M12 4.5v15m7.5-7.5h-15',
  trash: 'M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0',
  cake: 'M12 8.25v-1.5m0 1.5c-1.355 0-2.697.056-4.024.166C6.845 8.51 6 9.473 6 10.608v2.513m6-4.871c1.355 0 2.697.056 4.024.166C17.155 8.51 18 9.473 18 10.608v2.513M15 8.25v-1.5m-6 1.5v-1.5m12 9.75l-1.5.75a3.354 3.354 0 01-3 0 3.354 3.354 0 00-3 0 3.354 3.354 0 01-3 0 3.354 3.354 0 00-3 0 3.354 3.354 0 01-3 0L3 16.5m15-3.379a48.474 48.474 0 00-6-.371c-2.032 0-4.034.126-6 .371m12 0c.39.049.777.102 1.163.16 1.07.16 1.837 1.094 1.837 2.175v5.169c0 .621-.504 1.125-1.125 1.125H4.125A1.125 1.125 0 013 20.625v-5.17c0-1.08.768-2.014 1.837-2.174A47.78 47.78 0 016 13.12M12.265 3.11a.375.375 0 11-.53 0L12 2.845l.265.265zm-3 0a.375.375 0 11-.53 0L9 2.845l.265.265zm6 0a.375.375 0 11-.53 0L15 2.845l.265.265z',
  clock: 'M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z',
  alert: 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z',
  layers: 'M6.429 9.75L2.25 12l4.179 2.25m0-4.5l5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0l4.179 2.25L12 21.75 2.25 16.5l4.179-2.25m11.142 0l-5.571 3-5.571-3',
  repeat: 'M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99',
  lock: 'M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z',
  download: 'M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3',
  globe: 'M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418',
  food: 'M12 8.25v-1.5m0 1.5c-1.355 0-2.697.056-4.024.166C6.845 8.51 6 9.473 6 10.608v2.513m6-4.871c1.355 0 2.697.056 4.024.166C17.155 8.51 18 9.473 18 10.608v2.513M3 16.5h18M5.25 16.5V21h13.5v-4.5',
};

export function icon(name, cls = 'h-5 w-5') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  p.setAttribute('d', ICONS[name] || ICONS.doc);
  svg.append(p);
  return svg;
}

/* ───────────── Formatting ───────────── */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmt = {
  date(d) {
    if (!d) return '—';
    const [y, m, day] = String(d).slice(0, 10).split('-');
    return `${day} ${MONTHS[Number(m) - 1]} ${y}`;
  },
  datetime(d) {
    if (!d) return '—';
    const t = String(d).slice(11, 16);
    return t ? `${fmt.date(d)}, ${t}` : fmt.date(d);
  },
  money(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  },
  pct(n) {
    if (n === null || n === undefined) return '—';
    const v = Number(n);
    return `${Number.isInteger(v) ? v : v.toFixed(1)}%`;
  },
  num(n) {
    const v = Number(n);
    return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, '');
  },
  /** Library due-date countdown. */
  daysLeft(n) {
    if (n > 1) return `${n} days left`;
    if (n === 1) return '1 day left';
    if (n === 0) return 'Due today';
    return n === -1 ? 'Overdue by 1 day' : `Overdue by ${-n} days`;
  },
  /** Exam countdown. */
  countdown(n) {
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    return `in ${n} days`;
  },
  title(s) {
    return String(s || '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  },
  initials(name) {
    return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  },
  today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
};

export const ROLE_LABELS = {
  GLOBAL_ADMIN: 'Platform Admin', ADMIN: 'Institution Admin', FACULTY: 'Faculty', STUDENT: 'Student', PARENT: 'Parent',
  LIBRARIAN: 'Librarian', ACCOUNTANT: 'Accountant', TRANSPORT_ADMIN: 'Transport Admin', HOSTEL_WARDEN: 'Hostel Warden',
};

/* ───────────── Small components ───────────── */
// Literal class names so Tailwind's content scanner keeps them in app.css.
const BADGE_TONES = {
  green: 'badge-green', red: 'badge-red', amber: 'badge-amber', blue: 'badge-blue', violet: 'badge-violet', slate: 'badge-slate',
};
export function badge(text, tone = 'slate', attrs = {}) {
  return h('span', { class: BADGE_TONES[tone] || BADGE_TONES.slate, ...attrs }, text);
}

export function statusBadge(status) {
  const tones = { PAID: 'green', PENDING: 'amber', OVERDUE: 'red', PRESENT: 'green', ABSENT: 'red', LATE: 'amber', EXCUSED: 'blue' };
  return badge(fmt.title(status), tones[status] || 'slate');
}

export function card({ title, subtitle, actions, body, id, cls = '', bodyClass = 'card-body' } = {}) {
  return h('section', { class: `card ${cls}`, id },
    title || actions ? h('div', { class: 'card-header' },
      h('div', {}, title ? h('h2', { class: 'card-title' }, title) : null, subtitle ? h('p', { class: 'card-subtitle' }, subtitle) : null),
      actions ? h('div', { class: 'flex flex-wrap items-center gap-2' }, actions) : null) : null,
    h('div', { class: bodyClass }, body));
}

export function stat(label, value, { iconName = 'chart', tone = 'brand', hint, id, delta } = {}) {
  const tones = {
    brand: 'text-brand-600', green: 'text-emerald-600', red: 'text-rose-600',
    amber: 'text-amber-600', sky: 'text-sky-600', violet: 'text-violet-600',
  };
  const t = tones[tone] ? tone : 'brand';
  return h('div', { class: `stat stat-${t}`, id },
    h('div', { class: `stat-icon ${tones[t]}` }, icon(iconName, 'h-6 w-6')),
    h('div', { class: 'min-w-0' },
      h('div', { class: 'flex items-center gap-2' }, h('div', { class: 'stat-value', 'data-value': '' }, value), delta || null),
      h('div', { class: 'stat-label' }, label),
      hint ? h('div', { class: 'mt-0.5 truncate text-xs text-slate-500' }, hint) : null));
}

export function emptyState(text, iconName = 'doc') {
  return h('div', { class: 'flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-slate-500' },
    h('div', { class: 'grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400' }, icon(iconName, 'h-6 w-6')),
    h('p', {}, text));
}

export function skeleton(rows = 4) {
  return h('div', { class: 'space-y-3', 'aria-busy': 'true', 'aria-label': 'Loading' },
    h('div', { class: 'grid grid-cols-2 gap-4 lg:grid-cols-4' }, Array.from({ length: 4 }, () => h('div', { class: 'skeleton h-24' }))),
    Array.from({ length: rows }, (_, i) => h('div', { class: `skeleton h-4 ${i % 2 ? 'w-2/3' : 'w-full'}` })));
}

export function errorBox(err) {
  return h('div', { class: 'alert-error', role: 'alert' }, err?.message || 'Something went wrong. Please try again.');
}

export function lockedState(message) {
  return card({ body: h('div', { class: 'flex flex-col items-center gap-3 py-8 text-center' },
    h('div', { class: 'grid h-14 w-14 place-items-center rounded-2xl bg-amber-50 text-amber-600' }, icon('lock', 'h-7 w-7')),
    h('p', { class: 'max-w-md text-sm text-slate-600' }, message)) });
}

/** Responsive data table: horizontal scroll on tablets, stacked cards on phones. */
export function dataTable({ columns, rows, empty = 'No records yet.', id, emptyIcon, rowAttrs } = {}) {
  if (!rows || !rows.length) return h('div', { id }, emptyState(empty, emptyIcon));
  return h('div', { class: 'table-wrap', id },
    h('table', { class: 'rtable stack' },
      h('thead', {}, h('tr', {}, columns.map((c) => h('th', { class: c.thClass || '' }, c.label)))),
      h('tbody', {}, rows.map((r) => h('tr', rowAttrs ? rowAttrs(r) : {}, columns.map((c) => {
        const v = c.render ? c.render(r) : r[c.key];
        const blank = v === null || v === undefined || v === '';
        return h('td', { 'data-label': c.label, class: c.class || '' }, blank ? (c.label ? '—' : '') : v);
      }))))));
}

export function segmented(items, selected, onChange, { id } = {}) {
  const wrap = h('div', { class: 'segmented', role: 'tablist', id });
  const render = (val) => {
    wrap.replaceChildren(...items.map((it) => h('button', {
      type: 'button', role: 'tab', id: it.id, 'aria-selected': String(it.value === val),
      onclick: () => { render(it.value); onChange(it.value); },
    }, it.label)));
  };
  render(selected);
  return wrap;
}

/* ───────────── Toasts ───────────── */
export function toast(message, type = 'success') {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = h('div', { id: 'toast-root', class: 'pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:right-6 sm:items-end', 'aria-live': 'polite' });
    document.body.append(root);
  }
  const colors = { success: 'text-emerald-400', error: 'text-rose-400', info: 'text-sky-400' };
  const t = h('div', { class: 'toast', role: type === 'error' ? 'alert' : 'status', 'data-type': type },
    h('span', { class: colors[type] || colors.info }, icon(type === 'error' ? 'alert' : 'check')),
    h('span', { class: 'flex-1' }, message));
  root.append(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, type === 'error' ? 5000 : 3500);
}

/* ───────────── Modals ───────────── */
export function openModal({ title, description, content, footer, dismissible = true, id, wide = false }) {
  const prevFocus = document.activeElement;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape' && dismissible) close(); };
  const panel = h('div', { class: `modal-panel ${wide ? 'sm:max-w-3xl' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title', id },
    h('div', { class: 'flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6' },
      h('div', {}, h('h2', { class: 'text-lg font-semibold text-slate-900', id: 'modal-title' }, title),
        description ? h('p', { class: 'mt-0.5 text-sm text-slate-500' }, description) : null),
      dismissible ? h('button', { type: 'button', class: 'btn-icon btn-ghost -mr-2 -mt-1', 'aria-label': 'Close', onclick: close }, icon('x')) : null),
    h('div', { class: 'px-5 py-5 sm:px-6' }, content),
    footer ? h('div', { class: 'flex flex-col-reverse gap-2 border-t border-slate-100 px-5 py-4 sm:flex-row sm:justify-end sm:px-6' }, footer) : null);
  const overlay = h('div', { class: 'modal-overlay', onclick: (e) => { if (e.target === overlay && dismissible) close(); } }, panel);
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  setTimeout(() => panel.querySelector('input,select,textarea,button:not([aria-label="Close"])')?.focus(), 30);
  return { close, panel };
}

export function confirmDialog(message, { title = 'Are you sure?', confirmText = 'Confirm', danger = true } = {}) {
  return new Promise((resolve) => {
    let m;
    const done = (v) => { m.close(); resolve(v); };
    m = openModal({
      title, content: h('p', { class: 'text-sm text-slate-600' }, message),
      footer: [
        h('button', { type: 'button', class: 'btn-secondary', onclick: () => done(false) }, 'Cancel'),
        h('button', { type: 'button', class: danger ? 'btn-danger' : 'btn-primary', id: 'confirm-ok', onclick: () => done(true) }, confirmText),
      ],
    });
  });
}

/* ───────────── Forms ───────────── */
/**
 * fields: [{ name, label, type, options:[{value,label}], required, value, placeholder, min, max, step, hint, accept, full }]
 */
export function buildForm(fields, { submitText = 'Save', onSubmit, id, cancel, layout = 'grid sm:grid-cols-2 gap-4' } = {}) {
  const errors = {};
  const general = h('div', { class: 'alert-error', role: 'alert', hidden: true });
  const controls = {};
  const fieldEls = fields.map((f) => {
    const fid = `f-${f.name}`;
    let control;
    const common = { id: fid, name: f.name, required: !!f.required, 'aria-describedby': `${fid}-err` };
    if (f.type === 'select') {
      control = h('select', { ...common, class: 'input' },
        f.placeholder !== undefined ? h('option', { value: '' }, f.placeholder || 'Select…') : null,
        (f.options || []).map((o) => h('option', { value: o.value, selected: String(o.value) === String(f.value ?? '') }, o.label)));
    } else if (f.type === 'textarea') {
      control = h('textarea', { ...common, class: 'input', placeholder: f.placeholder || '', rows: 4 });
      control.value = f.value ?? '';
    } else if (f.type === 'checkbox') {
      control = h('input', { ...common, type: 'checkbox', class: 'checkbox', checked: !!f.value });
    } else if (f.type === 'checklist') {
      control = h('div', { id: fid, class: 'max-h-56 space-y-1 overflow-y-auto rounded-xl p-1 ring-1 ring-inset ring-slate-200' },
        (f.options || []).length ? f.options.map((o) => h('label', { class: 'flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-slate-50' },
          h('input', { type: 'checkbox', class: 'checkbox', name: f.name, value: o.value, checked: (f.value || []).includes(o.value) }),
          h('span', { class: 'text-sm' }, o.label))) : h('p', { class: 'p-3 text-sm text-slate-500' }, 'Nothing to choose from.'));
    } else {
      control = h('input', {
        ...common, class: 'input', type: f.type || 'text', placeholder: f.placeholder || '', min: f.min, max: f.max, step: f.step,
        accept: f.accept, autocomplete: f.autocomplete || 'off',
      });
      if (f.value !== undefined && f.value !== null && f.type !== 'file') control.value = f.value;
    }
    controls[f.name] = control;
    const err = h('p', { class: 'field-error', id: `${fid}-err`, hidden: true });
    errors[f.name] = err;
    if (f.type === 'checkbox') {
      return h('div', { class: f.full === false ? '' : 'sm:col-span-2' },
        h('label', { class: 'flex min-h-[44px] cursor-pointer items-center gap-3', for: fid }, control, h('span', { class: 'text-sm font-medium text-slate-700' }, f.label)),
        f.hint ? h('p', { class: 'hint' }, f.hint) : null, err);
    }
    return h('div', { class: f.full ? 'sm:col-span-2' : '' },
      h('label', { class: 'label', for: fid }, f.label, f.required ? h('span', { class: 'text-rose-500' }, ' *') : null),
      control, f.hint ? h('p', { class: 'hint' }, f.hint) : null, err);
  });

  const submitBtn = h('button', { type: 'submit', class: 'btn-primary', id: id ? `${id}-submit` : undefined }, submitText);
  const form = h('form', { class: 'space-y-5', id, novalidate: true },
    general,
    h('div', { class: layout }, fieldEls),
    h('div', { class: 'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end' }, cancel || null, submitBtn));

  const values = () => {
    const out = {};
    let hasFile = false;
    for (const f of fields) {
      const c = controls[f.name];
      if (f.type === 'checkbox') out[f.name] = c.checked;
      else if (f.type === 'checklist') out[f.name] = [...c.querySelectorAll('input:checked')].map((i) => i.value);
      else if (f.type === 'file') { out[f.name] = c.files[0] || null; if (c.files[0]) hasFile = true; }
      else out[f.name] = c.value.trim();
    }
    out.__hasFile = hasFile;
    return out;
  };

  const showErrors = (details = {}) => {
    for (const [name, el] of Object.entries(errors)) {
      const msg = details[name];
      el.hidden = !msg;
      el.textContent = msg || '';
      controls[name]?.setAttribute?.('aria-invalid', msg ? 'true' : 'false');
    }
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    general.hidden = true;
    showErrors({});
    // Client-side required check (server validates again).
    const v = values();
    const missing = {};
    for (const f of fields) {
      if (f.required && (v[f.name] === '' || v[f.name] === null || (Array.isArray(v[f.name]) && !v[f.name].length))) missing[f.name] = 'This field is required';
    }
    if (Object.keys(missing).length) { showErrors(missing); return; }
    submitBtn.disabled = true;
    const label = submitBtn.textContent;
    submitBtn.textContent = 'Saving…';
    try {
      delete v.__hasFile;
      await onSubmit(v, form);
    } catch (err) {
      if (err instanceof ApiError && err.details && Object.keys(err.details).length) {
        showErrors(err.details);
        const unknown = Object.entries(err.details).filter(([k]) => !errors[k]).map(([, m]) => m);
        general.textContent = unknown.length ? `${err.message}: ${unknown.slice(0, 5).join(' · ')}` : err.message;
        general.hidden = false;
      } else {
        general.textContent = err?.message || 'Something went wrong';
        general.hidden = false;
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = label;
    }
  });
  return { form, controls, values, showErrors };
}

/** Modal with a form. onSubmit(values) may throw ApiError to show field errors; resolves → modal closes. */
export function formModal({ title, description, fields, submitText = 'Save', onSubmit, successMessage, id, wide }) {
  let m;
  const cancel = h('button', { type: 'button', class: 'btn-secondary', onclick: () => m.close() }, 'Cancel');
  const { form } = buildForm(fields, {
    submitText, id, cancel,
    onSubmit: async (values, f) => {
      const res = await onSubmit(values, f);
      m.close();
      if (successMessage !== false) toast(successMessage || 'Saved successfully');
      return res;
    },
  });
  m = openModal({ title, description, content: form, id: id ? `${id}-modal` : undefined, wide });
  return m;
}

export function toFormData(values) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => fd.append(`${k}[]`, x));
    else fd.append(k, v instanceof Blob ? v : String(v));
  }
  return fd;
}

export function options(items, valueKey = 'id', labelFn = (x) => x.name) {
  return items.map((x) => ({ value: x[valueKey], label: labelFn(x) }));
}

/* ───────────── Re-rendering ───────────── */
/** A detached container whose append() skips null/false (same contract as section roots). */
export function scratchRoot() {
  const el = document.createElement('div');
  el.append = (...nodes) => Element.prototype.append.apply(el, nodes.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false));
  return el;
}

/**
 * Re-render a screen in place. `render(container, host)` builds into a scratch container while
 * every handler keeps `host` (the live, attached element) as its refresh target — so the second,
 * third… action after a refresh still updates the visible page.
 */
export async function rerenderInto(host, render) {
  const fresh = scratchRoot();
  await render(fresh, host);
  host.replaceChildren(...fresh.childNodes);
}
