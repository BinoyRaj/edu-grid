/**
 * Admin › Classes — organised School → Grade → Section (address: #/classes?grade=…&section=…&tab=…),
 * plus the setup-check list (?view=health) and the flat class list (?view=list).
 * Admin › Timetable — lenses by section / teacher / room, free-teacher finder, bell schedules.
 */
import { get, post, patch, del } from '../api.js';
import { h, icon, card, stat, badge, dataTable, emptyState, formModal, buildForm, openModal, confirmDialog, toast, options, segmented } from '../ui.js';
import { weekEditor, periodsFrom } from '../timetable-editor.js';

const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];
const DAY_LABEL = { MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday', THURSDAY: 'Thursday', FRIDAY: 'Friday', SATURDAY: 'Saturday' };
const STAGE_LABEL = { PRE_PRIMARY: 'Pre-Primary', PRIMARY: 'Primary', MIDDLE: 'Middle School', SECONDARY: 'Secondary', SENIOR_SECONDARY: 'Senior Secondary' };
const ISSUE = {
  NO_CLASS_TEACHER: 'No class teacher', NO_HOME_ROOM: 'No home room', NO_STREAM: 'No stream', NO_SUBJECTS: 'No subjects',
  SUBJECT_WITHOUT_TEACHER: 'Subject without teacher', SUBJECT_NOT_SCHEDULED: 'Subject not timetabled',
};
const SEVERITY = { high: ['Clash', 'red'], medium: ['Needs attention', 'amber'], low: ['Check', 'slate'] };

/* ───────────── Routing & shared lookups ───────────── */
const params = () => new URLSearchParams(window.location.hash.split('?')[1] || '');
const href = (section, p = {}) => {
  const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  return `#/${section}${[...s].length ? `?${s}` : ''}`;
};
const go = (section, p) => { window.location.hash = href(section, p); };

let facultyCache = null;
/** Every teacher (the users API pages at 100). */
async function loadFaculty() {
  if (facultyCache) return facultyCache;
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const r = await get('admin/users', { role: 'FACULTY', limit: 100, page });
    all.push(...r.items.filter((u) => u.faculty_profile));
    if (r.items.length < 100) break;
  }
  facultyCache = all.map((u) => ({ id: u.faculty_profile.id, name: u.name, email: u.email })).sort((a, b) => a.name.localeCompare(b.name));
  return facultyCache;
}
const facultyOptions = (list) => list.map((f) => ({ value: f.id, label: f.name }));
const invalidateFaculty = () => { facultyCache = null; };

function crumbs(items) {
  return h('nav', { 'aria-label': 'Breadcrumb', id: 'classes-breadcrumb', class: 'min-w-0' },
    h('ol', { class: 'flex flex-wrap items-center gap-1 text-sm' }, items.map((it, i) => h('li', { class: 'flex items-center gap-1' },
      i ? h('span', { class: 'text-slate-300', 'aria-hidden': 'true' }, '›') : null,
      it.href && i < items.length - 1
        ? h('a', { href: it.href, class: 'rounded-lg px-1.5 py-1 font-medium text-brand-700 hover:bg-brand-50' }, it.label)
        : h('span', { class: 'px-1.5 py-1 font-semibold text-slate-900', 'aria-current': i === items.length - 1 ? 'page' : null }, it.label)))));
}

/** Search box: sections (by label / room / class teacher) and teachers (→ their timetable). */
function searchBox(env) {
  const input = h('input', { id: 'classes-search', type: 'search', class: 'input w-full sm:w-64', placeholder: 'Find a section, teacher or room…', 'aria-label': 'Find a section, teacher or room', autocomplete: 'off' });
  const results = h('div', { id: 'classes-search-results', class: 'absolute right-0 z-30 mt-2 w-full min-w-[18rem] rounded-2xl bg-white p-1 shadow-lg ring-1 ring-slate-100', hidden: true });
  let timer;
  const close = () => { results.hidden = true; };
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { close(); return; }
    timer = setTimeout(async () => {
      const [secs, fac] = await Promise.all([get('admin/sections', { q, academic_year_id: env.yearId }), loadFaculty()]);
      const teachers = fac.filter((f) => f.name.toLowerCase().includes(q.toLowerCase())).slice(0, 4);
      const row = (label, sub, to) => h('a', { href: to, class: 'flex flex-col rounded-xl px-3 py-2 hover:bg-slate-50', onclick: close },
        h('span', { class: 'text-sm font-medium text-slate-900' }, label), h('span', { class: 'text-xs text-slate-500' }, sub));
      const items = [
        ...secs.items.slice(0, 6).map((s) => row(s.label, [s.class_teacher_name, s.home_room].filter(Boolean).join(' · ') || s.grade_name,
          href('classes', { year: env.yearParam, grade: s.department_id, section: s.id }))),
        ...teachers.map((t) => row(t.name, 'Teacher · open timetable', href('timetable', { lens: 'teacher', id: t.id }))),
      ];
      results.replaceChildren(...(items.length ? items : [h('p', { class: 'px-3 py-2 text-sm text-slate-500' }, 'No matches')]));
      results.hidden = false;
    }, 250);
  });
  input.addEventListener('blur', () => setTimeout(close, 200));
  return h('div', { class: 'relative' }, input, results);
}

function header(env, trail, actions = []) {
  const yearSel = h('select', { id: 'classes-year', class: 'input w-auto', 'aria-label': 'Academic year' },
    env.years.map((y) => h('option', { value: y.id, selected: y.id === env.yearId }, `${y.name}${y.is_active ? ' (active)' : ''}`)));
  yearSel.addEventListener('change', () => go('classes', { year: yearSel.value }));
  return h('div', { class: 'space-y-3' },
    h('div', { class: 'flex flex-wrap items-center justify-between gap-3' }, crumbs(trail), h('div', { class: 'flex flex-wrap items-center gap-2' }, searchBox(env), yearSel)),
    actions.length ? h('div', { class: 'flex flex-wrap gap-2' }, actions) : null,
    env.yearActive ? null : h('p', { class: 'alert-info' }, 'This is a past academic year — shown for reference.'));
}

const btn = (label, onclick, { id, kind = 'btn-secondary', iconName } = {}) => h('button', { type: 'button', class: kind, id, onclick }, iconName ? icon(iconName) : null, label);

/* ═══════════════════ Classes area ═══════════════════ */
export async function renderClassesArea(root, ctx) {
  invalidateFaculty(); // pick up teachers added elsewhere since the last visit
  const p = params();
  const years = (await get('admin/academic-years')).items;
  const active = years.find((y) => y.is_active);
  const yearId = p.get('year') || active?.id || years[0]?.id;
  if (!yearId) { root.append(card({ body: emptyState('Create an academic year first (Academic Years).', 'calendar') })); return; }
  const env = { ctx, years, yearId, yearParam: p.get('year') || '', yearActive: (years.find((y) => y.id === yearId) || {}).is_active, p };
  const view = p.get('view') || (p.get('section') ? 'section' : p.get('grade') ? 'grade' : 'overview');
  if (view === 'health') return healthView(root, env);
  if (view === 'list') return listView(root, env);
  if (view === 'section') return sectionView(root, env, p.get('grade'), p.get('section'));
  if (view === 'grade') return gradeView(root, env, p.get('grade'));
  return overview(root, env);
}

/* ───────────── Overview: stages → grade cards ───────────── */
async function overview(root, env) {
  const [sum, health] = await Promise.all([
    get('admin/sections', { summary: 1, academic_year_id: env.yearId }),
    get('admin/sections', { health: 1, academic_year_id: env.yearId }),
  ]);
  const t = sum.totals;
  root.append(
    header(env, [{ label: 'Classes' }], [
      btn('Add grade', () => addGradeModal(env), { id: 'grade-add-btn', kind: 'btn-primary', iconName: 'plus' }),
      btn('Streams', () => streamsModal(env), { id: 'streams-btn', iconName: 'layers' }),
      btn('All classes', () => go('classes', { year: env.yearParam, view: 'list' }), { id: 'class-list-btn', iconName: 'clipboard' }),
      btn('Timetable', () => go('timetable'), { iconName: 'clock' }),
    ]),
    h('div', { class: 'grid grid-cols-2 gap-4 lg:grid-cols-5', id: 'classes-stats' },
      stat('Grades', t.grades, { iconName: 'layers', tone: 'brand' }),
      stat('Sections', t.sections, { iconName: 'building', tone: 'sky' }),
      stat('Students', t.students, { iconName: 'users', tone: 'violet' }),
      stat('Subject classes', t.classes, { iconName: 'book', tone: 'green' }),
      stat('Setup checks', health.total, { iconName: 'alert', tone: health.by_severity.high ? 'red' : health.total ? 'amber' : 'green', id: 'stat-issues', hint: health.by_severity.high ? `${health.by_severity.high} clash(es)` : null })),
    sum.unorganised_classes ? h('div', { class: 'alert-info flex flex-wrap items-center justify-between gap-3', id: 'unorganised-alert' },
      h('span', {}, `${sum.unorganised_classes} subject class(es) are not in a section yet.`),
      btn('Organise them', () => go('classes', { year: env.yearParam, view: 'list', filter: 'none' }), { id: 'unorganised-btn' })) : null,
    health.total ? card({
      id: 'health-card', title: 'Setup checks', subtitle: `${health.total} item(s) — clashes first`,
      actions: [btn(`See all ${health.total}`, () => go('classes', { year: env.yearParam, view: 'health' }), { id: 'health-open' })],
      body: h('ul', { class: 'space-y-2' }, health.issues.slice(0, 5).map((i) => issueRow(env, i))),
    }) : null,
  );
  if (!sum.stages.length) {
    root.append(card({ body: h('div', { class: 'space-y-3 text-center' }, emptyState('No grades yet. Add your grades (LKG, UKG, Grade 1 … 12) to start organising classes.', 'layers'),
      btn('Add grade', () => addGradeModal(env), { kind: 'btn-primary', iconName: 'plus' })) }));
    return;
  }
  for (const s of sum.stages) {
    const secs = s.grades.reduce((a, g) => a + g.section_count, 0);
    root.append(card({
      id: `stage-${s.stage}`, title: s.label, subtitle: `${s.grades.length} grade(s) · ${secs} section(s)`,
      body: h('div', { class: 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' }, s.grades.map((g) => gradeCard(env, g))),
    }));
  }
}

function gradeCard(env, g) {
  const status = !g.section_count ? badge('No sections yet', 'slate') : g.sections_with_issues ? badge(`${g.sections_with_issues} to check`, 'amber') : badge('All set', 'green');
  return h('a', {
    href: href('classes', { year: env.yearParam, grade: g.id }), id: `grade-card-${g.code}`,
    class: 'group flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-inset ring-slate-100 transition hover:ring-brand-300', style: { boxShadow: 'var(--neu-raised-sm)' },
  },
  h('div', { class: 'grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-base font-bold text-brand-700' }, g.short),
  h('div', { class: 'min-w-0 flex-1' },
    h('div', { class: 'truncate text-sm font-semibold text-slate-900' }, g.name),
    h('div', { class: 'text-xs text-slate-500' }, `${g.section_count} section(s) · ${g.student_count} student(s)`),
    h('div', { class: 'mt-1.5 flex flex-wrap gap-1' }, status, (g.streams || []).map((st) => badge(st, 'blue')))),
  h('span', { class: 'text-slate-300 group-hover:text-brand-500', 'aria-hidden': 'true' }, '›'));
}

function issueRow(env, i) {
  const [label, tone] = SEVERITY[i.severity];
  const l = i.link || {};
  const to = l.view === 'timetable' ? href('timetable', { lens: l.lens, id: l.id })
    : l.view === 'list' ? href('classes', { year: env.yearParam, view: 'list', filter: 'none' })
      : href('classes', { year: env.yearParam, grade: l.grade, section: l.section, tab: l.tab });
  return h('li', { class: 'flex flex-wrap items-center gap-3 rounded-xl bg-slate-50/70 px-3 py-2', 'data-issue': i.type },
    badge(label, tone), h('span', { class: 'min-w-0 flex-1 text-sm text-slate-700' }, i.title),
    h('a', { href: to, class: 'btn-ghost !min-h-[36px] text-brand-700' }, 'Open'));
}

/* ───────────── Grade: section tiles + subject × section matrix ───────────── */
async function gradeView(root, env, gradeId) {
  const [grades, secs, classes, template, streams, subjects, faculty] = await Promise.all([
    get('admin/departments', { kind: 'GRADE' }), get('admin/sections', { department_id: gradeId, academic_year_id: env.yearId }),
    get('admin/classes', { department_id: gradeId, academic_year_id: env.yearId }), get('admin/grade-subjects', { department_id: gradeId }),
    get('admin/streams'), get('admin/subjects'), loadFaculty(),
  ]);
  const g = grades.items.find((x) => x.id === gradeId);
  if (!g) { root.append(card({ body: emptyState('Grade not found.', 'layers') })); return; }
  const senior = g.stage === 'SENIOR_SECONDARY';
  const ctxG = { env, g, senior, streams: streams.items, subjects: subjects.items, faculty, template: template.items, sections: secs.items };
  root.append(header(env, [{ label: 'Classes', href: href('classes', { year: env.yearParam }) }, { label: STAGE_LABEL[g.stage] || 'Grades', href: href('classes', { year: env.yearParam }) }, { label: g.name }],
    env.yearActive ? [
      btn('Add section', () => sectionModal(ctxG, null), { id: 'section-add-btn', kind: 'btn-primary', iconName: 'plus' }),
      btn('Add several sections', () => generateModal(ctxG), { id: 'section-generate-btn', iconName: 'layers' }),
      btn('Subject template', () => templateModal(ctxG), { id: 'template-btn', iconName: 'book' }),
    ] : []));

  root.append(card({
    id: 'section-tiles', title: `${g.name} · sections`, subtitle: `${secs.items.length} section(s) · ${secs.items.reduce((a, s) => a + s.student_count, 0)} student(s)`,
    body: secs.items.length ? h('div', { class: 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' }, secs.items.map((s) => sectionTile(env, s)))
      : emptyState(`No sections in ${g.name} yet — use “Add several sections” to create A, B, C… in one go.`, 'building'),
  }));
  if (secs.items.length) root.append(subjectMatrix(ctxG, classes.items));
}

function sectionTile(env, s) {
  return h('a', {
    href: href('classes', { year: env.yearParam, grade: s.department_id, section: s.id }), id: `section-tile-${s.label}`,
    class: 'flex flex-col gap-2 rounded-2xl bg-white p-4 ring-1 ring-inset ring-slate-100 transition hover:ring-brand-300', style: { boxShadow: 'var(--neu-raised-sm)' },
  },
  h('div', { class: 'flex items-center justify-between gap-2' },
    h('span', { class: 'text-lg font-bold text-slate-900' }, s.label),
    h('span', { class: 'flex gap-1' }, s.stream_name ? badge(s.stream_name, 'blue') : null, s.issues.length ? badge(`${s.issues.length} to check`, 'amber') : badge('All set', 'green'))),
  h('dl', { class: 'grid grid-cols-2 gap-x-3 gap-y-1 text-xs' },
    h('dt', { class: 'text-slate-500' }, 'Class teacher'), h('dd', { class: 'truncate font-medium text-slate-800' }, s.class_teacher_name || '—'),
    h('dt', { class: 'text-slate-500' }, 'Home room'), h('dd', { class: 'truncate font-medium text-slate-800' }, s.home_room || '—'),
    h('dt', { class: 'text-slate-500' }, 'Students'), h('dd', { class: 'font-medium text-slate-800' }, `${s.student_count}${s.capacity ? ` / ${s.capacity}` : ''}`),
    h('dt', { class: 'text-slate-500' }, 'Subjects'), h('dd', { class: 'font-medium text-slate-800' }, `${s.class_count}${s.unassigned_count ? ` (${s.unassigned_count} no teacher)` : ''}`)));
}

/** Subjects down, sections across, teacher in each cell — gaps stand out. */
function subjectMatrix(ctxG, classes) {
  const { env, sections, template } = ctxG;
  const inSection = classes.filter((c) => c.section_id);
  const subjectIds = [...new Set([...template.map((t) => t.subject_id), ...inSection.map((c) => c.subject_id)])];
  const subj = (id) => ctxG.subjects.find((s) => s.id === id) || { id, name: inSection.find((c) => c.subject_id === id)?.subject_name || '?', code: '' };
  const rows = subjectIds.map(subj).sort((a, b) => a.name.localeCompare(b.name));
  const applies = (sec, subjectId) => template.some((t) => t.subject_id === subjectId && (!t.stream_id || t.stream_id === sec.stream_id));
  const refresh = () => env.ctx.rerender();

  const head = h('tr', {}, h('th', { scope: 'col', class: 'sticky left-0 z-10 min-w-[11rem] bg-slate-50 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500' }, 'Subject'),
    sections.map((s) => h('th', { scope: 'col', class: 'min-w-[9rem] px-3 py-3 text-left' },
      h('a', { href: href('classes', { year: env.yearParam, grade: s.department_id, section: s.id }), class: 'text-sm font-semibold text-brand-700 hover:underline' }, s.label),
      s.stream_name ? h('div', { class: 'text-xs text-slate-500' }, s.stream_name) : null)));
  const body = rows.map((sub) => {
    const rowClasses = inSection.filter((c) => c.subject_id === sub.id);
    return h('tr', { class: 'border-t border-slate-100', 'data-subject': sub.code },
      h('th', { scope: 'row', class: 'sticky left-0 z-10 bg-white px-4 py-2 text-left align-middle' },
        h('div', { class: 'text-sm font-semibold text-slate-900' }, sub.name),
        env.yearActive && rowClasses.length > 1 ? h('button', { type: 'button', class: 'mt-0.5 text-xs font-medium text-brand-700 hover:underline', onclick: () => rowTeacherModal(ctxG, sub, rowClasses) }, 'One teacher for the row') : null),
      sections.map((sec) => {
        const c = rowClasses.find((x) => x.section_id === sec.id);
        const cellId = `${sec.label}|${sub.code}`;
        if (c) {
          return h('td', { class: 'px-2 py-2', 'data-cell': cellId },
            h('button', { type: 'button', class: `w-full rounded-xl px-3 py-2 text-left text-sm ring-1 ring-inset ${c.faculty_name ? 'bg-white text-slate-800 ring-slate-100' : 'bg-amber-50 text-amber-800 ring-amber-200'}`, disabled: !env.yearActive, onclick: () => assignTeacherModal(ctxG.faculty, c, refresh) },
              c.faculty_name || 'Assign teacher'));
        }
        const fits = applies(sec, sub.id);
        return h('td', { class: 'px-2 py-2', 'data-cell': cellId },
          env.yearActive ? h('button', {
            type: 'button', class: `w-full rounded-xl border border-dashed px-3 py-2 text-left text-xs ${fits ? 'border-rose-300 text-rose-600' : 'border-slate-200 text-slate-400'}`,
            title: fits ? 'In the template but not added yet' : 'Not in this section’s template',
            onclick: async () => { await post('admin/classes', { section_id: sec.id, subject_id: sub.id }); toast(`${sub.name} added to ${sec.label}`); refresh(); },
          }, fits ? '+ Add (missing)' : '+ Add') : h('span', { class: 'text-xs text-slate-300' }, '—'));
      }));
  });
  return card({
    id: 'subject-matrix', title: 'Subjects × sections', subtitle: 'Each cell is that subject’s teacher in that section. Amber = no teacher yet, red outline = in the template but missing.', bodyClass: 'p-0',
    body: rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'w-full border-collapse text-left', id: 'subject-matrix-table' }, h('thead', { class: 'bg-slate-50' }, head), h('tbody', {}, body)))
      : h('div', { class: 'card-body' }, emptyState('No subjects yet — set up the subject template for this grade.', 'book')),
  });
}

function assignTeacherModal(faculty, c, done) {
  formModal({
    title: `${c.subject_name} · ${c.section_label || c.name}`, id: 'assign-teacher-form', submitText: 'Save', successMessage: 'Teacher updated',
    description: 'A teacher who is already busy at one of this class’s timetable slots can’t be assigned.',
    fields: [{ name: 'faculty_id', label: 'Teacher', type: 'select', placeholder: 'No teacher', value: c.faculty_id || '', options: facultyOptions(faculty), full: true }],
    onSubmit: async (v) => { await patch('admin/classes', { id: c.id, faculty_id: v.faculty_id || null }); done(); },
  });
}

function rowTeacherModal(ctxG, sub, rowClasses) {
  formModal({
    title: `${sub.name} in every ${ctxG.g.name} section`, id: 'row-teacher-form', submitText: 'Assign', successMessage: false,
    fields: [
      { name: 'faculty_id', label: 'Teacher', type: 'select', required: true, placeholder: 'Choose…', options: facultyOptions(ctxG.faculty), full: true },
      { name: 'class_ids', label: 'Sections', type: 'checklist', value: rowClasses.map((c) => c.id), options: rowClasses.map((c) => ({ value: c.id, label: `${c.section_label}${c.faculty_name ? ` (now ${c.faculty_name})` : ''}` })), full: true },
    ],
    onSubmit: async (v) => {
      const r = await patch('admin/classes', { class_ids: v.class_ids, faculty_id: v.faculty_id });
      toast(`${r.updated.length} section(s) updated`);
      r.skipped.forEach((s) => toast(`Skipped — ${s.reason}`, 'info'));
      ctxG.env.ctx.rerender();
    },
  });
}

/* Add / edit one section */
function sectionModal(ctxG, s) {
  const { g, senior, faculty, streams, env } = ctxG;
  const fields = [
    { name: 'name', label: 'Section', required: true, value: s?.name || '', placeholder: 'A', hint: 'A short name: A, B, C… or a house name' },
    { name: 'capacity', label: 'Capacity', type: 'number', min: 1, max: 200, value: s?.capacity ?? 40 },
    { name: 'class_teacher_id', label: 'Class teacher', type: 'select', required: true, placeholder: 'Choose…', value: s?.class_teacher_id || '', options: facultyOptions(faculty), full: true },
    { name: 'home_room', label: 'Home room', required: true, value: s?.home_room || '', placeholder: `Room ${g.short}${s?.name || 'A'}`, full: true },
    senior ? { name: 'stream_id', label: 'Stream', type: 'select', required: true, placeholder: 'Choose…', value: s?.stream_id || '', options: options(streams), full: true } : null,
    s ? null : { name: 'apply_template', label: 'Add this grade’s template subjects', type: 'checkbox', value: true },
  ].filter(Boolean);
  formModal({
    title: s ? `Edit ${s.label}` : `Add a section to ${g.name}`, id: 'section-form', successMessage: false, fields,
    onSubmit: async (v) => {
      const body = { name: v.name, class_teacher_id: v.class_teacher_id, home_room: v.home_room, capacity: v.capacity || undefined, ...(senior ? { stream_id: v.stream_id } : {}) };
      const r = s ? await patch('admin/sections', { id: s.id, ...body })
        : await post('admin/sections', { action: 'generate', department_id: g.id, apply_template: v.apply_template, sections: [body] });
      toast(s ? 'Section updated' : `Section created${r.classes ? ` with ${r.classes} subject(s)` : ''}`);
      (r.warnings || []).forEach((w) => toast(w, 'info'));
      env.ctx.rerender();
    },
  });
}

/* Create several sections in one go */
function generateModal(ctxG) {
  const { g, senior, faculty, streams, sections, env } = ctxG;
  const used = new Set(sections.map((s) => s.name));
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const count = h('input', { id: 'gen-count', type: 'number', min: 1, max: 26, value: Math.max(1, 3), class: 'input w-24' });
  const roomPrefix = h('input', { id: 'gen-room-prefix', class: 'input', value: `Room ${g.short}` });
  const applyTpl = h('input', { id: 'gen-template', type: 'checkbox', class: 'checkbox', checked: true });
  const rowsBox = h('div', { id: 'gen-rows', class: 'space-y-2' });
  const err = h('div', { class: 'alert-error', role: 'alert', hidden: true });
  const teacherSel = () => h('select', { class: 'input', 'data-f': 'class_teacher_id', 'aria-label': 'Class teacher' }, h('option', { value: '' }, 'Class teacher…'), faculty.map((f) => h('option', { value: f.id }, f.name)));
  const draw = () => {
    const n = Math.min(26, Math.max(1, Number(count.value) || 1));
    const free = letters.filter((l) => !used.has(l)).slice(0, n);
    rowsBox.replaceChildren(...free.map((l) => h('div', { class: 'grid grid-cols-[3.5rem_1fr_1fr] gap-2 sm:grid-cols-[3.5rem_1fr_1fr_1fr]', 'data-gen-row': l },
      h('input', { class: 'input text-center font-semibold', value: l, 'data-f': 'name', 'aria-label': 'Section' }),
      teacherSel(),
      h('input', { class: 'input', value: `${roomPrefix.value}${l}`, 'data-f': 'home_room', 'aria-label': 'Home room' }),
      senior ? h('select', { class: 'input', 'data-f': 'stream_id', 'aria-label': 'Stream' }, h('option', { value: '' }, 'Stream…'), streams.map((st) => h('option', { value: st.id }, st.name))) : h('span', { class: 'hidden sm:block' }))));
  };
  count.addEventListener('input', draw);
  roomPrefix.addEventListener('input', () => rowsBox.querySelectorAll('[data-gen-row]').forEach((r) => { r.querySelector('[data-f="home_room"]').value = `${roomPrefix.value}${r.querySelector('[data-f="name"]').value}`; }));
  draw();
  const submit = h('button', { type: 'button', class: 'btn-primary', id: 'gen-submit' }, 'Create sections');
  const m = openModal({
    title: `Add sections to ${g.name}`, wide: true, id: 'generate-modal',
    description: 'Every section needs a class teacher and its own home room. Template subjects are added automatically.',
    content: h('div', { class: 'space-y-4' }, err,
      h('div', { class: 'flex flex-wrap items-end gap-4' },
        h('div', {}, h('label', { class: 'label', for: 'gen-count' }, 'How many'), count),
        h('div', { class: 'flex-1' }, h('label', { class: 'label', for: 'gen-room-prefix' }, 'Home room prefix'), roomPrefix),
        h('label', { class: 'flex min-h-[44px] items-center gap-2 text-sm', for: 'gen-template' }, applyTpl, 'Add template subjects')),
      rowsBox),
    footer: [h('button', { type: 'button', class: 'btn-secondary', onclick: () => m.close() }, 'Cancel'), submit],
  });
  submit.addEventListener('click', async () => {
    err.hidden = true;
    const rows = [...rowsBox.querySelectorAll('[data-gen-row]')].map((r) => Object.fromEntries([...r.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value.trim()])));
    submit.disabled = true;
    try {
      const r = await post('admin/sections', { action: 'generate', department_id: g.id, apply_template: applyTpl.checked, sections: rows.map((x) => ({ ...x, stream_id: x.stream_id || undefined, capacity: 40 })) });
      m.close();
      toast(`${r.sections.length} section(s) created with ${r.classes} subject class(es)`);
      (r.warnings || []).slice(0, 3).forEach((w) => toast(w, 'info'));
      env.ctx.rerender();
    } catch (e) {
      err.textContent = [e.message, ...Object.values(e.details || {})].join(' — ');
      err.hidden = false;
    } finally { submit.disabled = false; }
  });
}

/* Subject template of a grade (per stream for 11–12) */
function templateModal(ctxG) {
  const { g, senior, streams, subjects, env } = ctxG;
  const box = h('div', { class: 'space-y-4', id: 'template-editor' });
  let changed = false;
  const draw = async () => {
    const items = (await get('admin/grade-subjects', { department_id: g.id })).items;
    const groups = senior ? [{ id: null, name: 'All streams' }, ...streams] : [{ id: null, name: 'Every section' }];
    const { form } = buildForm([
      { name: 'subject_id', label: 'Subject', type: 'select', required: true, placeholder: 'Choose…', options: options(subjects, 'id', (s) => `${s.name} (${s.code})`) },
      { name: 'periods_per_week', label: 'Periods a week', type: 'number', min: 1, max: 20, value: 4, required: true },
      senior ? { name: 'stream_id', label: 'Stream', type: 'select', placeholder: 'All streams', options: options(streams), full: true } : null,
    ].filter(Boolean), {
      id: 'template-add-form', submitText: 'Add subject',
      onSubmit: async (v) => { await post('admin/grade-subjects', { department_id: g.id, ...v, stream_id: v.stream_id || undefined }); changed = true; draw(); },
    });
    box.replaceChildren(
      ...groups.map((grp) => {
        const rows = items.filter((i) => (i.stream_id || null) === grp.id);
        if (!rows.length && grp.id) return null;
        return h('div', { class: 'rounded-2xl bg-slate-50/70 p-3' },
          h('div', { class: 'mb-2 flex justify-between text-sm font-semibold text-slate-900' }, h('span', {}, grp.name), h('span', { class: 'text-slate-500' }, `${rows.reduce((a, r) => a + r.periods_per_week, 0)} periods/week`)),
          rows.length ? h('ul', { class: 'space-y-1' }, rows.map((r) => {
            const n = h('input', { type: 'number', min: 1, max: 20, value: r.periods_per_week, class: 'input w-20', 'aria-label': `${r.subject_name} periods a week` });
            n.addEventListener('change', async () => { await patch('admin/grade-subjects', { id: r.id, periods_per_week: Number(n.value) }); changed = true; toast('Saved'); });
            return h('li', { class: 'flex items-center gap-3 rounded-xl bg-white px-3 py-1.5', 'data-template-subject': r.subject_code },
              h('span', { class: 'flex-1 text-sm' }, r.subject_name), n,
              h('button', { type: 'button', class: 'btn-ghost text-rose-600', 'aria-label': `Remove ${r.subject_name}`, onclick: async () => { await del('admin/grade-subjects', { id: r.id }); changed = true; draw(); } }, icon('trash', 'h-4 w-4')));
          })) : h('p', { class: 'text-sm text-slate-500' }, 'No subjects yet.'));
      }),
      form);
  };
  const m = openModal({ title: `${g.name} · subject template`, description: 'The subjects each section studies and how many periods a week. Used when sections are created and by the setup checks.', wide: true, content: box,
    footer: [h('button', { type: 'button', class: 'btn-primary', onclick: () => { m.close(); if (changed) env.ctx.rerender(); } }, 'Done')] });
  draw();
}

/* ───────────── Section: summary + tabs ───────────── */
async function sectionView(root, env, gradeId, sectionId) {
  let d;
  try { d = await get('admin/sections', { id: sectionId }); } catch { root.append(card({ body: emptyState('Section not found.', 'building') })); return; }
  const s = d.section;
  const [grades, faculty, streams] = await Promise.all([get('admin/departments', { kind: 'GRADE' }), loadFaculty(), get('admin/streams')]);
  const g = grades.items.find((x) => x.id === s.department_id) || { id: s.department_id, name: s.grade_name, short: '', stage: s.stage };
  const ctxG = { env, g, senior: s.stage === 'SENIOR_SECONDARY', faculty, streams: streams.items, sections: [] };
  const tab = env.p.get('tab') || 'subjects';
  root.append(header(env, [
    { label: 'Classes', href: href('classes', { year: env.yearParam }) },
    { label: STAGE_LABEL[s.stage] || 'Grades', href: href('classes', { year: env.yearParam }) },
    { label: s.grade_name, href: href('classes', { year: env.yearParam, grade: s.department_id }) },
    { label: s.label },
  ]));
  root.append(card({
    id: 'section-summary', title: `${s.label}${s.stream_name ? ` · ${s.stream_name}` : ''}`, subtitle: s.grade_name,
    actions: env.yearActive ? [
      btn('Edit', () => sectionModal(ctxG, s), { id: 'section-edit-btn' }),
      btn('Add template subjects', async () => {
        try { const r = await post('admin/sections', { action: 'apply_template', id: s.id }); toast(r.created ? `${r.created} subject(s) added` : 'Already has every template subject'); env.ctx.rerender(); } catch (e) { toast(e.message, 'error'); }
      }, { id: 'apply-template-btn' }),
      s.class_count ? null : btn('Delete', async () => {
        if (!await confirmDialog(`Delete section ${s.label}?`, { confirmText: 'Delete' })) return;
        await del('admin/sections', { id: s.id }); toast('Section deleted'); go('classes', { year: env.yearParam, grade: s.department_id });
      }, { id: 'section-delete-btn', kind: 'btn-ghost text-rose-600' }),
    ] : [],
    body: h('div', { class: 'space-y-3' },
      h('dl', { class: 'grid grid-cols-2 gap-4 sm:grid-cols-4' },
        [['Class teacher', s.class_teacher_name || '—'], ['Home room', s.home_room || '—'], ['Students', `${s.student_count}${s.capacity ? ` / ${s.capacity}` : ''}`], ['Timetable', `${s.slot_count} period(s) a week`]]
          .map(([k, v]) => h('div', {}, h('dt', { class: 'text-xs text-slate-500' }, k), h('dd', { class: 'text-sm font-semibold text-slate-900' }, v)))),
      s.issues.length ? h('div', { class: 'flex flex-wrap gap-1.5', id: 'section-issues' }, s.issues.map((i) => badge(ISSUE[i] || i, 'amber'))) : null),
  }));
  root.append(segmented([
    { id: 'sec-tab-subjects', value: 'subjects', label: `Subjects & teachers (${d.classes.length})` },
    { id: 'sec-tab-students', value: 'students', label: `Students (${d.students.length})` },
    { id: 'sec-tab-timetable', value: 'timetable', label: 'Timetable' },
  ], tab, (v) => go('classes', { year: env.yearParam, grade: s.department_id, section: s.id, tab: v }), { id: 'section-tabs' }));
  if (tab === 'students') root.append(studentsTab(env, s, d));
  else if (tab === 'timetable') root.append(await sectionTimetable(env, s, d.classes, { id: 'section-timetable' }));
  else root.append(await subjectsTab(env, s, d, faculty));
}

async function subjectsTab(env, s, d, faculty) {
  const [template, subjects] = await Promise.all([get('admin/grade-subjects', { department_id: s.department_id, stream_id: s.stream_id || 'none' }), get('admin/subjects')]);
  const target = Object.fromEntries(template.items.map((t) => [t.subject_id, t.periods_per_week]));
  const refresh = () => env.ctx.rerender();
  const addSubject = () => formModal({
    title: `Add a subject to ${s.label}`, id: 'section-subject-form', successMessage: 'Subject added',
    fields: [
      { name: 'subject_id', label: 'Subject', type: 'select', required: true, placeholder: 'Choose…', options: options(subjects.items.filter((x) => !d.classes.some((c) => c.subject_id === x.id)), 'id', (x) => `${x.name} (${x.code})`), full: true },
      { name: 'faculty_id', label: 'Teacher', type: 'select', placeholder: 'Assign later', options: facultyOptions(faculty), full: true },
    ],
    onSubmit: async (v) => { await post('admin/classes', { section_id: s.id, subject_id: v.subject_id, faculty_id: v.faculty_id || undefined }); refresh(); },
  });
  return card({
    id: 'section-subjects', title: 'Subjects & teachers', bodyClass: '',
    actions: env.yearActive ? [btn('Add subject', addSubject, { id: 'section-subject-add', kind: 'btn-primary', iconName: 'plus' })] : [],
    body: dataTable({
      id: 'section-classes', rows: d.classes, empty: 'No subjects yet — add them, or apply the grade’s template.', emptyIcon: 'book',
      rowAttrs: (c) => ({ 'data-class-id': c.id, 'data-subject': c.subject_code }),
      columns: [
        { label: 'Subject', render: (c) => h('div', {}, h('div', { class: 'font-medium text-slate-900' }, c.subject_name), h('div', { class: 'text-xs text-slate-500' }, c.subject_code)) },
        { label: 'Teacher', render: (c) => c.faculty_name || badge('No teacher', 'amber') },
        { label: 'Periods / week', render: (c) => {
          const t = target[c.subject_id];
          const txt = t ? `${c.slot_count} of ${t}` : String(c.slot_count);
          return t && c.slot_count < t ? badge(txt, 'amber') : txt;
        } },
        { label: 'Students', key: 'student_count' },
        { label: '', render: (c) => env.yearActive ? h('div', { class: 'flex flex-wrap justify-end gap-2' },
          h('button', { type: 'button', class: 'btn-soft', onclick: () => assignTeacherModal(faculty, { ...c, section_label: s.label }, refresh) }, 'Teacher'),
          h('button', { type: 'button', class: 'btn-ghost text-rose-600', onclick: async () => {
            if (!await confirmDialog(`Take ${c.subject_name} out of ${s.label}? The class keeps its students, marks and timetable and moves to “All classes”.`, { confirmText: 'Take out', danger: false })) return;
            await patch('admin/classes', { id: c.id, section_id: null }); toast('Moved out of the section'); refresh();
          } }, 'Remove')) : '' },
      ],
    }),
  });
}

function studentsTab(env, s, d) {
  const refresh = () => env.ctx.rerender();
  const enroll = () => {
    if (!d.classes.length) { toast('Add subjects to the section first — students are enrolled in every subject.', 'error'); return; }
    const q = h('input', { type: 'search', class: 'input', id: 'enroll-search', placeholder: 'Search students by name or email…', 'aria-label': 'Search students' });
    const list = h('div', { id: 'enroll-results', class: 'max-h-72 space-y-1 overflow-y-auto rounded-xl p-1 ring-1 ring-inset ring-slate-200' }, h('p', { class: 'p-3 text-sm text-slate-500' }, 'Type to search.'));
    const have = new Set(d.students.map((x) => x.student_id));
    let timer;
    const search = async () => {
      const r = await get('admin/users', { role: 'STUDENT', q: q.value.trim(), limit: 50 });
      const rows = r.items.filter((u) => u.student_profile && !have.has(u.student_profile.id));
      list.replaceChildren(...(rows.length ? rows.map((u) => h('label', { class: 'flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-slate-50' },
        h('input', { type: 'checkbox', class: 'checkbox', name: 'enroll-student', value: u.student_profile.id }),
        h('span', { class: 'text-sm' }, `${u.name} (${u.student_profile.enrollment_number})`))) : [h('p', { class: 'p-3 text-sm text-slate-500' }, 'No students found.')]));
    };
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 250); });
    search();
    const ok = h('button', { type: 'button', class: 'btn-primary', id: 'enroll-submit' }, 'Enroll selected');
    const m = openModal({ title: `Enroll students in ${s.label}`, description: `They are enrolled in all ${d.classes.length} subject(s) of the section.`, wide: true,
      content: h('div', { class: 'space-y-3' }, q, list), footer: [h('button', { type: 'button', class: 'btn-secondary', onclick: () => m.close() }, 'Cancel'), ok] });
    ok.addEventListener('click', async () => {
      const ids = [...list.querySelectorAll('input:checked')].map((i) => i.value);
      if (!ids.length) { toast('Select at least one student', 'error'); return; }
      ok.disabled = true;
      try {
        for (const c of d.classes) await post('admin/enrollments', { class_id: c.id, student_ids: ids });
        m.close(); toast(`${ids.length} student(s) enrolled in ${s.label}`); refresh();
      } catch (e) { toast(e.message, 'error'); } finally { ok.disabled = false; }
    });
  };
  return card({
    id: 'section-students', title: `Students in ${s.label}`, subtitle: s.capacity ? `${d.students.length} of ${s.capacity} places` : null, bodyClass: '',
    actions: env.yearActive ? [btn('Enroll students', enroll, { id: 'section-enroll-btn', kind: 'btn-primary', iconName: 'plus' })] : [],
    body: dataTable({
      id: 'section-roster', rows: d.students, empty: 'No students in this section yet.', emptyIcon: 'users',
      columns: [
        { label: 'Student', key: 'name' }, { label: 'Enrollment no.', key: 'enrollment_number' },
        { label: '', render: (st) => env.yearActive ? h('button', { type: 'button', class: 'btn-ghost text-rose-600', onclick: async () => {
          if (!await confirmDialog(`Remove ${st.name} from every subject of ${s.label}? Past attendance and marks are kept.`, { confirmText: 'Remove' })) return;
          for (const c of d.classes) await del('admin/enrollments', { class_id: c.id, student_id: st.student_id }).catch(() => {});
          toast('Removed'); refresh();
        } }, 'Remove') : '' },
      ],
    }),
  });
}

/* ───────────── Section timetable (editable) — shared by Classes and Timetable ───────────── */
let setupCache = null;
async function timetableSetup(force = false) {
  if (!setupCache || force) setupCache = await get('admin/timetable-setup');
  return setupCache;
}

async function sectionTimetable(env, s, classes, { id }) {
  const [setup, slots, template] = await Promise.all([
    timetableSetup(), get('admin/schedules', { section_id: s.id }), get('admin/grade-subjects', { department_id: s.department_id, stream_id: s.stream_id || 'none' }),
  ]);
  const stage = setup.stages.find((x) => x.stage === s.stage);
  const periods = periodsFrom(stage?.periods, slots.items);
  const days = setup.settings.include_saturday ? [...WEEKDAYS, 'SATURDAY'] : WEEKDAYS;
  const refresh = () => env.ctx.rerender();
  const editable = env.yearActive !== false;
  const editor = weekEditor({
    id, periods, days, slots: slots.items, editable,
    onAdd: (day, p) => slotModal({ s, classes, day, p, done: refresh }),
    onEdit: (slot, day, p) => slotModal({ s, classes, day, p, slot, done: refresh }),
  });
  const counts = {};
  slots.items.forEach((x) => { counts[x.subject_name] = (counts[x.subject_name] || 0) + 1; });
  const coverage = template.items.map((t) => {
    const n = counts[t.subject_name] || 0;
    return badge(`${t.subject_name} ${n}/${t.periods_per_week}`, n >= t.periods_per_week ? 'green' : 'amber');
  });
  return card({
    id: `${id}-card`, title: `${s.label} · weekly timetable`,
    subtitle: stage?.derived ? 'No bell schedule for this stage yet — periods are taken from existing slots.' : `${STAGE_LABEL[s.stage] || ''} bell schedule · ${periods.length} periods a day`,
    actions: editable ? [btn('Copy from another section', () => copyModal(env, s, refresh), { id: 'tt-copy-btn', iconName: 'repeat' })] : [],
    body: h('div', { class: 'space-y-4' }, coverage.length ? h('div', { class: 'flex flex-wrap gap-1.5', id: `${id}-coverage` }, coverage) : null, editor),
  });
}

function slotModal({ s, classes, day, p, slot, done }) {
  const opts = classes.map((c) => ({ value: c.id, label: `${c.subject_name} — ${c.faculty_name || 'no teacher yet'}` }));
  const free = h('div', { id: 'free-teachers-inline', class: 'space-y-1' });
  let m;
  const { form } = buildForm([
    { name: 'class_id', label: 'Subject', type: 'select', required: true, placeholder: 'Choose…', value: slot?.class_id || '', options: opts, full: true },
    { name: 'room', label: 'Room', value: slot?.room || s.home_room || '', hint: `Home room: ${s.home_room || '—'}`, full: true },
  ], {
    id: 'slot-form', submitText: slot ? 'Save' : 'Add to timetable',
    cancel: h('button', { type: 'button', class: 'btn-secondary', onclick: () => m.close() }, 'Cancel'),
    onSubmit: async (v) => {
      if (slot) await patch('admin/schedules', { id: slot.id, class_id: v.class_id, room: v.room || null });
      else await post('admin/schedules', { class_id: v.class_id, day_of_week: day, start_time: p.start_time, end_time: p.end_time, room: v.room || null });
      m.close(); toast(slot ? 'Slot updated' : 'Added to the timetable'); done();
    },
  });
  const extra = h('div', { class: 'mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4' },
    h('button', { type: 'button', class: 'btn-soft', id: 'free-teachers-btn', onclick: async () => {
      const subjectId = (classes.find((c) => c.id === form.querySelector('[name="class_id"]').value) || {}).subject_id;
      free.replaceChildren(await freeTeacherList(day, p.start_time, p.end_time, subjectId));
    } }, 'Who’s free now?'),
    slot ? h('button', { type: 'button', class: 'btn-ghost text-rose-600', id: 'slot-remove', onclick: async () => {
      await del('admin/schedules', { id: slot.id }); m.close(); toast('Removed from the timetable'); done();
    } }, 'Remove slot') : null);
  m = openModal({ title: `${s.label} · ${DAY_LABEL[day]} · ${p.label || `Period ${p.period_no}`}`, description: `${p.start_time} – ${p.end_time}`, content: h('div', {}, form, extra, free) });
}

async function freeTeacherList(day, start, end, subjectId) {
  const r = await get('admin/schedules', { free_teachers: 1, day_of_week: day, start_time: start, end_time: end, subject_id: subjectId || '' });
  if (!r.items.length) return h('p', { class: 'text-sm text-slate-500' }, 'Nobody is free then.');
  return h('ul', { class: 'mt-2 max-h-64 space-y-1 overflow-y-auto', id: 'free-teacher-list' }, r.items.slice(0, 30).map((t) => h('li', { class: 'flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm' },
    h('span', { class: 'flex-1 font-medium text-slate-800' }, t.name),
    t.teaches_subject ? badge('Teaches this subject', 'green') : null,
    h('span', { class: `text-xs ${t.at_limit ? 'text-rose-600' : 'text-slate-500'}` }, `${t.weekly_periods}/${r.max_teacher_periods} a week · ${t.periods_that_day} that day`))));
}

async function copyModal(env, s, done) {
  const all = (await get('admin/sections', { academic_year_id: env.yearId })).items.filter((x) => x.id !== s.id && x.slot_count > 0);
  formModal({
    title: `Copy a timetable into ${s.label}`, id: 'tt-copy-form', submitText: 'Copy', successMessage: false,
    description: 'Copies subject by subject into this section’s home room. Anything that would clash is skipped and listed.',
    fields: [
      { name: 'from', label: 'From section', type: 'select', required: true, placeholder: 'Choose…', options: all.map((x) => ({ value: x.id, label: `${x.label} (${x.slot_count} periods)` })), full: true },
      { name: 'replace', label: `Clear ${s.label}’s current timetable first`, type: 'checkbox', value: false },
    ],
    onSubmit: async (v) => {
      const r = await post('admin/schedules', { action: 'copy', from_section_id: v.from, to_section_id: s.id, replace: v.replace });
      toast(`${r.copied} period(s) copied`);
      r.skipped.slice(0, 4).forEach((x) => toast(x, 'info'));
      if (r.skipped.length > 4) toast(`…and ${r.skipped.length - 4} more skipped`, 'info');
      done();
    },
  });
}

/* ───────────── Setup checks ───────────── */
async function healthView(root, env) {
  const r = await get('admin/sections', { health: 1, academic_year_id: env.yearId });
  const sev = env.p.get('severity') || 'all';
  root.append(header(env, [{ label: 'Classes', href: href('classes', { year: env.yearParam }) }, { label: 'Setup checks' }]));
  root.append(segmented([
    { id: 'health-all', value: 'all', label: `All (${r.total})` },
    { id: 'health-high', value: 'high', label: `Clashes (${r.by_severity.high})` },
    { id: 'health-medium', value: 'medium', label: `Needs attention (${r.by_severity.medium})` },
    { id: 'health-low', value: 'low', label: `Checks (${r.by_severity.low})` },
  ], sev, (v) => go('classes', { year: env.yearParam, view: 'health', severity: v }), { id: 'health-filter' }));
  const list = r.issues.filter((i) => sev === 'all' || i.severity === sev);
  root.append(card({
    id: 'health-list', title: 'Setup checks', subtitle: 'Everything that keeps a section or timetable from being complete and clash-free.',
    body: list.length ? h('ul', { class: 'space-y-2' }, list.slice(0, 300).map((i) => issueRow(env, i))) : emptyState('Nothing to fix — everything is set up.', 'check'),
  }));
}

/* ───────────── All classes (flat list, incl. classes not in a section) ───────────── */
async function listView(root, env) {
  const filter = env.p.get('filter') || 'all';
  const [classes, sections, subjects, faculty] = await Promise.all([
    get('admin/classes', { academic_year_id: env.yearId, section_id: filter === 'none' ? 'none' : undefined }),
    get('admin/sections', { academic_year_id: env.yearId }), get('admin/subjects'), loadFaculty(),
  ]);
  const refresh = () => env.ctx.rerender();
  const secOpts = sections.items.map((s) => ({ value: s.id, label: s.label }));
  const addClass = () => formModal({
    title: 'Add a subject class', id: 'class-form', successMessage: 'Class created',
    fields: [
      { name: 'section_id', label: 'Section', type: 'select', required: true, placeholder: 'Choose…', options: secOpts, full: true },
      { name: 'subject_id', label: 'Subject', type: 'select', required: true, placeholder: 'Choose…', options: options(subjects.items, 'id', (s) => `${s.name} (${s.code})`) },
      { name: 'faculty_id', label: 'Teacher', type: 'select', placeholder: 'Assign later', options: facultyOptions(faculty) },
    ],
    onSubmit: async (v) => { await post('admin/classes', { ...v, faculty_id: v.faculty_id || undefined }); refresh(); },
  });
  const move = (c) => formModal({
    title: `Move ${c.name} · ${c.subject_name}`, id: 'class-move-form', successMessage: 'Class moved',
    description: 'Its students, attendance, marks and timetable come along.',
    fields: [{ name: 'section_id', label: 'Section', type: 'select', placeholder: 'Not in a section', value: c.section_id || '', options: secOpts, full: true }],
    onSubmit: async (v) => { await patch('admin/classes', { id: c.id, section_id: v.section_id || null }); refresh(); },
  });
  root.append(header(env, [{ label: 'Classes', href: href('classes', { year: env.yearParam }) }, { label: 'All classes' }]),
    segmented([{ id: 'list-all', value: 'all', label: 'All classes' }, { id: 'list-none', value: 'none', label: 'Not in a section' }], filter,
      (v) => go('classes', { year: env.yearParam, view: 'list', filter: v }), { id: 'list-filter' }),
    card({
      title: filter === 'none' ? 'Classes not in a section' : 'All subject classes', id: 'classes-card', bodyClass: '',
      actions: env.yearActive ? [h('button', { type: 'button', class: 'btn-primary', id: 'class-add-btn', onclick: addClass, disabled: !sections.items.length }, icon('plus'), 'Add class')] : [],
      body: dataTable({
        id: 'classes-table', rows: classes.items, empty: filter === 'none' ? 'Every class is in a section.' : 'No classes for this academic year.', emptyIcon: 'building',
        rowAttrs: (c) => ({ 'data-class-id': c.id }),
        columns: [
          { label: 'Class', render: (c) => h('div', { class: 'font-medium text-slate-900' }, c.name) },
          { label: 'Section', render: (c) => c.section_label ? h('a', { href: href('classes', { year: env.yearParam, grade: c.grade_id, section: c.section_id }), class: 'text-brand-700 hover:underline' }, c.section_label) : badge('Not in a section', 'amber') },
          { label: 'Subject', render: (c) => `${c.subject_name} (${c.subject_code})` },
          { label: 'Teacher', render: (c) => c.faculty_name || badge('No teacher', 'amber') },
          { label: 'Students', key: 'student_count' },
          { label: '', render: (c) => c.year_is_active ? h('div', { class: 'flex flex-wrap justify-end gap-2' },
            h('button', { type: 'button', class: 'btn-soft', onclick: () => move(c) }, c.section_id ? 'Move' : 'Put in a section'),
            h('button', { type: 'button', class: 'btn-ghost', onclick: () => assignTeacherModal(faculty, c, refresh) }, 'Teacher')) : '' },
        ],
      }),
    }));
}

/* Grades & streams */
function addGradeModal(env) {
  formModal({
    title: 'Add a grade', id: 'grade-form', successMessage: 'Grade added',
    description: 'Its place in the school (LKG … Grade 12) and stage are worked out from the name.',
    fields: [
      { name: 'name', label: 'Name', required: true, placeholder: 'Grade 7', full: true },
      { name: 'code', label: 'Code', required: true, placeholder: 'G7' },
      { name: 'sort_order', label: 'Order (only if the name isn’t a grade)', type: 'number', min: 1, max: 99, hint: 'LKG=1, UKG=2, Grade 1=3 … Grade 12=14' },
    ],
    onSubmit: async (v) => { await post('admin/departments', { name: v.name, code: v.code, kind: 'GRADE', ...(v.sort_order ? { sort_order: Number(v.sort_order) } : {}) }); env.ctx.rerender(); },
  });
}

function streamsModal(env) {
  const box = h('div', { class: 'space-y-4', id: 'streams-editor' });
  const draw = async () => {
    const items = (await get('admin/streams')).items;
    const { form } = buildForm([
      { name: 'name', label: 'Stream', required: true, placeholder: 'Science' },
      { name: 'code', label: 'Code', required: true, placeholder: 'SCI' },
    ], { id: 'stream-form', submitText: 'Add stream', onSubmit: async (v) => { await post('admin/streams', v); toast('Stream added'); draw(); } });
    box.replaceChildren(
      items.length ? h('ul', { class: 'space-y-1' }, items.map((st) => h('li', { class: 'flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2' },
        h('span', { class: 'flex-1 text-sm font-medium' }, `${st.name} (${st.code})`), h('span', { class: 'text-xs text-slate-500' }, `${st.section_count} section(s)`),
        h('button', { type: 'button', class: 'btn-ghost text-rose-600', 'aria-label': `Delete ${st.name}`, onclick: async () => {
          try { await del('admin/streams', { id: st.id }); draw(); } catch (e) { toast(e.message, 'error'); }
        } }, icon('trash', 'h-4 w-4'))))) : h('p', { class: 'text-sm text-slate-500' }, 'No streams yet.'),
      form);
  };
  const m = openModal({ title: 'Streams (Grade 11–12)', description: 'Each Grade 11–12 section follows one stream, and the grade’s subject template can differ per stream.', content: box,
    footer: [h('button', { type: 'button', class: 'btn-primary', onclick: () => { m.close(); env.ctx.rerender(); } }, 'Done')] });
  draw();
}

/* ═══════════════════ Timetable area ═══════════════════ */
export async function renderTimetableArea(root, ctx) {
  invalidateFaculty();
  const p = params();
  const lens = p.get('lens') || 'section';
  const env = { ctx, p, yearActive: true };
  root.append(segmented([
    { id: 'tt-lens-section', value: 'section', label: 'By section' },
    { id: 'tt-lens-teacher', value: 'teacher', label: 'By teacher' },
    { id: 'tt-lens-room', value: 'room', label: 'By room' },
    { id: 'tt-lens-free', value: 'free', label: 'Free teachers' },
    { id: 'tt-lens-bells', value: 'bells', label: 'Bell schedule' },
  ], lens, (v) => go('timetable', { lens: v }), { id: 'tt-lenses' }));
  if (lens === 'teacher') return teacherLens(root, env);
  if (lens === 'room') return roomLens(root, env);
  if (lens === 'free') return freeLens(root);
  if (lens === 'bells') return bellsLens(root, env);
  return sectionLens(root, env);
}

async function sectionLens(root, env) {
  const id = env.p.get('id');
  const secs = (await get('admin/sections')).items;
  const sel = h('select', { id: 'tt-section', class: 'input w-auto', 'aria-label': 'Section' }, h('option', { value: '' }, 'Choose a section…'));
  const byGrade = {};
  secs.forEach((s) => { (byGrade[s.grade_name] ??= []).push(s); });
  Object.entries(byGrade).forEach(([gname, list]) => sel.append(h('optgroup', { label: gname }, list.map((s) => h('option', { value: s.id, selected: s.id === id }, `${s.label}${s.class_teacher_name ? ` · ${s.class_teacher_name}` : ''}`)))));
  sel.addEventListener('change', () => go('timetable', { lens: 'section', id: sel.value }));
  root.append(card({ body: h('div', { class: 'flex flex-wrap items-center gap-3' }, h('label', { class: 'label !mb-0', for: 'tt-section' }, 'Section'), sel,
    id ? h('a', { href: href('classes', { grade: secs.find((s) => s.id === id)?.department_id, section: id }), class: 'btn-ghost text-brand-700' }, 'Open section') : null) }));
  if (!id) { root.append(card({ body: emptyState(secs.length ? 'Choose a section to see and edit its week.' : 'No sections yet — create them under Classes.', 'clock') })); return; }
  const d = await get('admin/sections', { id });
  root.append(await sectionTimetable(env, d.section, d.classes, { id: 'tt-editor' }));
}

async function readOnlyWeek(root, { id, title, subtitle, slots, line1, line2, stats }) {
  const setup = await timetableSetup();
  const days = setup.settings.include_saturday ? [...WEEKDAYS, 'SATURDAY'] : WEEKDAYS;
  root.append(card({
    id: `${id}-card`, title, subtitle,
    body: h('div', { class: 'space-y-4' }, stats || null, weekEditor({
      id, periods: periodsFrom(null, slots), days, slots, editable: true, line1, line2,
      onEdit: (s) => go('timetable', { lens: 'section', id: s.section_id }),
    })),
  }));
}

async function teacherLens(root, env) {
  const id = env.p.get('id');
  const fac = await loadFaculty();
  const sel = h('select', { id: 'tt-teacher', class: 'input w-auto', 'aria-label': 'Teacher' }, h('option', { value: '' }, 'Choose a teacher…'), fac.map((f) => h('option', { value: f.id, selected: f.id === id }, f.name)));
  sel.addEventListener('change', () => go('timetable', { lens: 'teacher', id: sel.value }));
  root.append(card({ body: h('div', { class: 'flex flex-wrap items-center gap-3' }, h('label', { class: 'label !mb-0', for: 'tt-teacher' }, 'Teacher'), sel) }));
  if (!id) { root.append(card({ body: emptyState('Choose a teacher to see their week, load and free periods.', 'user') })); return; }
  const [slots, setup] = await Promise.all([get('admin/schedules', { faculty_id: id }), timetableSetup()]);
  const max = setup.settings.max_teacher_periods;
  const perDay = WEEKDAYS.map((d) => [d, slots.items.filter((s) => s.day_of_week === d).length]);
  const t = fac.find((f) => f.id === id);
  await readOnlyWeek(root, {
    id: 'tt-teacher-week', title: `${t?.name || 'Teacher'} · week`, subtitle: 'Click a class to open that section’s timetable.',
    slots: slots.items, line1: (s) => `${s.class_name} · ${s.subject_name}`, line2: (s) => s.room || '',
    stats: h('div', { class: 'flex flex-wrap gap-2', id: 'tt-teacher-load' },
      badge(`${slots.items.length} of ${max} periods a week`, slots.items.length > max ? 'red' : 'green'),
      perDay.map(([d, n]) => badge(`${DAY_LABEL[d].slice(0, 3)} ${n}`, 'slate'))),
  });
}

async function roomLens(root, env) {
  const id = env.p.get('id');
  const rooms = (await get('admin/schedules', { rooms: 1 })).items;
  const sel = h('select', { id: 'tt-room', class: 'input w-auto', 'aria-label': 'Room' }, h('option', { value: '' }, 'Choose a room…'),
    rooms.map((r) => h('option', { value: r.room, selected: r.room.toLowerCase() === (id || '').toLowerCase() }, `${r.room}${r.is_home_room ? ' (home room)' : ''} · ${r.periods} period(s)`)));
  sel.addEventListener('change', () => go('timetable', { lens: 'room', id: sel.value }));
  root.append(card({ body: h('div', { class: 'flex flex-wrap items-center gap-3' }, h('label', { class: 'label !mb-0', for: 'tt-room' }, 'Room'), sel) }));
  if (!id) { root.append(card({ body: emptyState('Choose a room to see when it is in use.', 'building') })); return; }
  const slots = await get('admin/schedules', { room: id });
  await readOnlyWeek(root, {
    id: 'tt-room-week', title: `${id} · week`, subtitle: `${slots.items.length} period(s) a week in use`,
    slots: slots.items, line1: (s) => `${s.class_name} · ${s.subject_name}`, line2: (s) => s.faculty_name || '',
  });
}

async function freeLens(root) {
  const setup = await timetableSetup();
  const stages = setup.stages.filter((s) => s.periods.length);
  const day = h('select', { id: 'free-day', class: 'input w-auto', 'aria-label': 'Day' }, WEEKDAYS.map((d) => h('option', { value: d }, DAY_LABEL[d])));
  const stage = h('select', { id: 'free-stage', class: 'input w-auto', 'aria-label': 'Bell schedule' }, stages.map((s) => h('option', { value: s.stage }, s.label)));
  const period = h('select', { id: 'free-period', class: 'input w-auto', 'aria-label': 'Period' });
  const fillPeriods = () => {
    const st = stages.find((s) => s.stage === stage.value);
    period.replaceChildren(...(st?.periods || []).map((p, i) => h('option', { value: i }, `${p.label || `Period ${p.period_no}`} · ${p.start_time}–${p.end_time}`)));
  };
  stage.addEventListener('change', fillPeriods);
  fillPeriods();
  const out = h('div', { id: 'free-result' });
  const find = h('button', { type: 'button', class: 'btn-primary', id: 'free-find' }, 'Find free teachers');
  find.addEventListener('click', async () => {
    const p = stages.find((s) => s.stage === stage.value)?.periods[Number(period.value)];
    if (!p) return;
    out.replaceChildren(await freeTeacherList(day.value, p.start_time, p.end_time, ''));
  });
  root.append(card({
    id: 'free-card', title: 'Who is free?', subtitle: 'Teachers with no class at that time — handy for substitutions and extra periods.',
    body: stages.length ? h('div', { class: 'space-y-4' }, h('div', { class: 'flex flex-wrap items-center gap-2' }, day, stage, period, find), out)
      : emptyState('Set up a bell schedule first.', 'clock'),
  }));
}

async function bellsLens(root, env) {
  const setup = await timetableSetup(true);
  const s = setup.settings;
  const { form } = buildForm([
    { name: 'max_teacher_periods', label: 'Most periods a teacher should take each week', type: 'number', min: 1, max: 80, value: s.max_teacher_periods, required: true },
    { name: 'include_saturday', label: 'Timetables include Saturday', type: 'checkbox', value: s.include_saturday },
  ], {
    id: 'tt-settings-form', submitText: 'Save settings',
    onSubmit: async (v) => { await post('admin/timetable-setup', { settings: { max_teacher_periods: Number(v.max_teacher_periods), include_saturday: v.include_saturday } }); toast('Settings saved'); setupCache = null; },
  });
  root.append(card({ id: 'tt-settings', title: 'Timetable settings', body: form }));
  for (const st of setup.stages) root.append(bellEditor(env, st));
}

function bellEditor(env, st) {
  let rows = st.periods.map((p) => ({ ...p }));
  const list = h('div', { class: 'space-y-2' });
  const err = h('div', { class: 'alert-error', role: 'alert', hidden: true });
  const addMinutes = (t, m) => { const [hh, mm] = t.split(':').map(Number); const x = hh * 60 + mm + m; return `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
  const draw = () => {
    list.replaceChildren(...(rows.length ? rows.map((r, i) => {
      const start = h('input', { type: 'time', class: 'input w-32', value: r.start_time, 'aria-label': `Period ${i + 1} start` });
      const end = h('input', { type: 'time', class: 'input w-32', value: r.end_time, 'aria-label': `Period ${i + 1} end` });
      const label = h('input', { class: 'input', value: r.label || '', placeholder: `Period ${i + 1}`, 'aria-label': `Period ${i + 1} name` });
      start.addEventListener('change', () => { r.start_time = start.value; });
      end.addEventListener('change', () => { r.end_time = end.value; });
      label.addEventListener('input', () => { r.label = label.value; });
      return h('div', { class: 'flex flex-wrap items-center gap-2', 'data-bell-row': i + 1 },
        h('span', { class: 'w-8 text-sm font-semibold text-slate-500' }, i + 1), start, h('span', { class: 'text-slate-400' }, '–'), end, label,
        h('button', { type: 'button', class: 'btn-ghost text-rose-600', 'aria-label': `Remove period ${i + 1}`, onclick: () => { rows.splice(i, 1); draw(); } }, icon('trash', 'h-4 w-4')));
    }) : [h('p', { class: 'text-sm text-slate-500' }, 'No periods yet.')]));
  };
  draw();
  const add = h('button', { type: 'button', class: 'btn-secondary', id: `bell-add-${st.stage}` }, icon('plus'), 'Add period');
  add.addEventListener('click', () => {
    const last = rows[rows.length - 1];
    const start = last ? last.end_time : '08:30';
    rows.push({ start_time: start, end_time: addMinutes(start, 45), label: '' });
    draw();
  });
  const save = h('button', { type: 'button', class: 'btn-primary', id: `bell-save-${st.stage}` }, 'Save');
  save.addEventListener('click', async () => {
    err.hidden = true;
    save.disabled = true;
    try {
      await post('admin/timetable-setup', { stage: st.stage, periods: rows.map((r) => ({ start_time: r.start_time, end_time: r.end_time, label: r.label || undefined })) });
      setupCache = null;
      toast(`${st.label} bell schedule saved`);
    } catch (e) {
      err.textContent = [e.message, ...Object.values(e.details || {})].join(' — ');
      err.hidden = false;
    } finally { save.disabled = false; }
  });
  return card({
    id: `bell-${st.stage}`, title: `${st.label} bell schedule`,
    subtitle: st.derived ? (st.periods.length ? 'Not saved yet — these periods are read from existing timetable slots.' : 'No periods yet.') : `${st.periods.length} periods a day`,
    actions: [add, save], body: h('div', { class: 'space-y-3' }, err, list),
  });
}

