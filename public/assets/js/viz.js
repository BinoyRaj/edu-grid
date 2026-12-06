/**
 * Dashboard visuals (vanilla, SVG built with createElementNS — no innerHTML, no libs).
 * Design language borrowed from the "Corbel" dashboard: arc gauge, donut with legend focus,
 * monthly-style bars with a hover lens + tooltip, heat grid. Colours are the app's own palette.
 */
import { h } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  kids.flat().forEach((c) => c && el.append(c));
  return el;
};
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Animate a number inside an element (textContent only). */
export function countUp(el, to, { format = (n) => String(Math.round(n)), ms = 1000 } = {}) {
  if (reduced() || !Number.isFinite(to)) { el.textContent = format(to); return el; }
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    el.textContent = format(to * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return el;
}

/** Semi-circle score gauge with tick marks. `value` 0–100. */
export function gauge(value, { label = 'of 100', tone = 'brand', id, ariaLabel } = {}) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const arc = 'M30 125 A90 90 0 0 1 210 125';
  const stroke = { brand: '#4f46e5', green: '#10b981', red: '#f43f5e', amber: '#f59e0b' }[tone] || '#4f46e5';
  const ticks = Array.from({ length: 31 }, (_, i) => {
    const a = Math.PI - (i / 30) * Math.PI, r2 = i % 5 === 0 ? 113 : 109;
    return sv('line', {
      x1: 120 + 104 * Math.cos(a), y1: 125 - 104 * Math.sin(a), x2: 120 + r2 * Math.cos(a), y2: 125 - r2 * Math.sin(a),
      stroke: i / 30 * 100 <= v ? stroke : '#0f172a', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: i / 30 * 100 <= v ? .85 : .14,
    });
  });
  const fill = sv('path', { d: arc, fill: 'none', stroke, 'stroke-width': 16, 'stroke-linecap': 'round', pathLength: 100, 'stroke-dasharray': `${reduced() ? v : 0} 100`, style: 'transition:stroke-dasharray 1.4s cubic-bezier(.65,0,.35,1)' });
  requestAnimationFrame(() => requestAnimationFrame(() => fill.setAttribute('stroke-dasharray', `${v} 100`)));
  const num = h('b', { class: 'text-4xl font-bold leading-none tracking-tight text-slate-900', 'data-value': '' }, '0');
  countUp(num, v, { format: (n) => `${Math.round(n)}`, ms: 1400 });
  return h('div', { id, class: 'relative mx-auto w-full max-w-[280px]' },
    sv('svg', { viewBox: '0 0 240 136', class: 'block h-auto w-full overflow-visible', role: 'img', 'aria-label': ariaLabel || `Score ${Math.round(v)} of 100` },
      ticks, sv('path', { d: arc, fill: 'none', class: 'viz-track', 'stroke-width': 16, 'stroke-linecap': 'round' }), fill),
    h('div', { class: 'absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5' }, num, h('small', { class: 'text-xs text-slate-500' }, label)));
}

/** Donut with a legend; hover/focus a row to spotlight its segment. parts: [{label, value, color}] */
export function donut(parts, { centerLabel, id } = {}) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const R = 62, C = 2 * Math.PI * R, GAP = 1.4;
  let acc = 0;
  const segs = parts.map((p, i) => {
    const len = (p.value / total) * 100, start = acc; acc += len;
    const c = sv('circle', {
      cx: 80, cy: 80, r: R, fill: 'none', stroke: p.color, 'stroke-width': 20, pathLength: 100, tabindex: -1,
      'stroke-dasharray': `${Math.max(0, len - GAP)} ${100 - Math.max(0, len - GAP)}`, 'stroke-dashoffset': -(start + GAP / 2),
      transform: 'rotate(-90 80 80)', style: 'transition:opacity .25s, stroke-width .25s',
    });
    return c;
  });
  const big = h('b', { class: 'text-2xl font-bold tracking-tight text-slate-900' });
  const small = h('small', { class: 'text-xs text-slate-500' });
  const focus = (k) => {
    const i = k < 0 ? parts.reduce((b, p, j) => (p.value > parts[b].value ? j : b), 0) : k;
    big.textContent = `${Math.round((parts[i].value / total) * 100)}%`;
    small.textContent = parts[i].label;
    segs.forEach((s, j) => { s.style.opacity = k < 0 || k === j ? '1' : '.3'; s.setAttribute('stroke-width', k === j ? 24 : 20); });
    rows.forEach((r, j) => { r.style.opacity = k < 0 || k === j ? '1' : '.45'; });
  };
  const rows = parts.map((p, i) => h('li', {},
    h('button', {
      type: 'button', class: 'viz-legend-row', 'aria-label': `${p.label}: ${p.value}`,
      onpointerenter: () => focus(i), onpointerleave: () => focus(-1), onfocus: () => focus(i), onblur: () => focus(-1),
    }, h('i', { class: 'h-2.5 w-2.5 shrink-0 rounded-[3px]', style: { background: p.color } }),
    h('span', { class: 'flex-1 text-slate-600' }, p.label), h('b', { class: 'font-semibold text-slate-900' }, p.value))));
  segs.forEach((s, i) => { s.addEventListener('pointerenter', () => focus(i)); s.addEventListener('pointerleave', () => focus(-1)); });
  focus(-1);
  void C;
  return h('div', { id, class: 'grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_160px]' },
    h('ul', { class: 'order-2 space-y-0.5 sm:order-1' }, rows),
    h('div', { class: 'relative order-1 mx-auto aspect-square w-40 sm:order-2' },
      sv('svg', { viewBox: '0 0 160 160', class: 'block h-full w-full overflow-visible', role: 'img', 'aria-label': centerLabel || 'Breakdown' },
        sv('circle', { cx: 80, cy: 80, r: R, fill: 'none', class: 'viz-track', 'stroke-width': 20 }), segs),
      h('div', { class: 'pointer-events-none absolute inset-0 grid place-content-center text-center' }, big, small)));
}

/**
 * Bars with a hover/focus tooltip and arrow-key navigation.
 * items: [{label, value, sub?, color?}], max defaults to 100 (percentages).
 */
export function barChart(items, { max = 100, unit = '%', height = 190, id, avgLine = true, ariaLabel = 'Bar chart' } = {}) {
  if (!items.length) return h('div', { id }, h('p', { class: 'py-8 text-center text-sm text-slate-500' }, 'No data yet.'));
  const avg = items.reduce((a, b) => a + b.value, 0) / items.length;
  const tip = h('div', { class: 'viz-tip', role: 'presentation' });
  const plot = h('div', { class: 'relative flex gap-1.5', style: { height: `${height}px` } });
  const fmtv = (v) => `${Math.round(v * 10) / 10}${unit}`;
  const show = (i, el) => {
    const it = items[i];
    tip.replaceChildren(h('div', { class: 'font-semibold' }, it.label), h('div', { class: 'opacity-80' }, fmtv(it.value)), it.sub ? h('div', { class: 'opacity-60' }, it.sub) : null);
    const pr = plot.getBoundingClientRect(), r = el.getBoundingClientRect();
    tip.style.left = `${Math.min(Math.max(r.left - pr.left + r.width / 2 - 60, 0), Math.max(0, pr.width - 130))}px`;
    tip.style.top = `${Math.max(0, (1 - Math.min(1, it.value / max)) * height - 62)}px`;
    tip.style.opacity = '1';
    cols.forEach((c) => c.removeAttribute('aria-current')); el.setAttribute('aria-current', 'true');
  };
  const cols = items.map((it, i) => {
    const btn = h('button', {
      type: 'button', class: 'viz-bar', 'aria-label': `${it.label}: ${fmtv(it.value)}`, tabindex: i === 0 ? 0 : -1,
      onpointerenter: (e) => show(i, e.currentTarget), onfocus: (e) => show(i, e.currentTarget),
      onpointerleave: () => { tip.style.opacity = '0'; }, onblur: () => { tip.style.opacity = '0'; },
      onkeydown: (e) => {
        const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
        if (n < 0 || n >= items.length) return;
        e.preventDefault(); cols.forEach((c, j) => c.setAttribute('tabindex', j === n ? '0' : '-1')); cols[n].focus();
      },
    }, h('span', { style: { height: `${Math.max(3, Math.min(100, (it.value / max) * 100))}%`, animationDelay: `${i * 45}ms`, ...(it.color ? { background: it.color } : {}) } }));
    return btn;
  });
  plot.append(...cols, tip);
  if (avgLine) plot.append(h('div', { class: 'pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-violet-400/70', style: { bottom: `${Math.min(100, (avg / max) * 100)}%` }, 'aria-hidden': 'true' },
    h('span', { class: 'absolute -top-5 right-0 rounded-md bg-violet-100 px-1.5 text-[11px] font-semibold text-violet-700' }, `avg ${fmtv(avg)}`)));
  return h('div', { id, role: 'group', 'aria-label': ariaLabel },
    plot,
    h('div', { class: 'mt-2 flex gap-1.5', 'aria-hidden': 'true' }, items.map((it) => h('span', { class: 'min-w-0 flex-1 truncate text-center text-[11px] text-slate-500' }, it.short || it.label))));
}

/** Heat grid. rows/cols are labels; cells[r][c] numeric. Level 0–4 uses the brand scale. */
export function heatGrid(rows, cols, cells, { unit = '', id } = {}) {
  const max = Math.max(1, ...cells.flat());
  const shades = ['bg-slate-100', 'bg-brand-100', 'bg-brand-200', 'bg-brand-400', 'bg-brand-700'];
  const lvl = (v) => (v <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 4)));
  return h('div', { id, class: 'grid items-center gap-[6px]', style: { gridTemplateColumns: `auto repeat(${cols.length}, minmax(0, 1fr))` }, role: 'img', 'aria-label': 'Heat map' },
    h('span', {}), cols.map((c) => h('span', { class: 'text-center text-[11px] text-slate-500' }, c)),
    rows.map((r, ri) => [
      h('span', { class: 'whitespace-nowrap pr-2 text-[11px] text-slate-500' }, r),
      cells[ri].map((v, ci) => h('span', { class: `heat-cell ${shades[lvl(v)]}`, title: `${r} · ${cols[ci]}: ${v}${unit}` })),
    ]));
}

/** Little pill delta chip: positive = green, negative = rose. */
export function delta(v, { suffix = '%' } = {}) {
  const down = v < 0;
  return h('span', { class: `delta ${down ? 'delta-down' : ''}` }, down ? '▼' : '▲', ` ${Math.abs(Math.round(v * 10) / 10)}${suffix}`);
}
