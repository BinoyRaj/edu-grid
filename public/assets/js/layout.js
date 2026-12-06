/**
 * Shared app shell (LLD §9): MobileNavbar (institution name + hamburger) and a slide-in
 * Sidebar with backdrop (< 1024px) / fixed sidebar (>= 1024px), hash routing between
 * sections, logout, and the forced "change password" prompt for imported accounts.
 *
 * bootLayout({ roles, sections: [{ id, label, icon, module?, tier?, render(container, ctx) }] })
 */
import { api, post, setCsrf, goToLogin } from './api.js';
import { h, icon, fmt, ROLE_LABELS, skeleton, errorBox, buildForm, openModal, toast } from './ui.js';

const TIER_RANK = { STARTER: 1, GROWTH: 2, ENTERPRISE: 3 };

export function tierAtLeast(inst, tier) {
  return (TIER_RANK[inst?.plan_tier] || 0) >= (TIER_RANK[tier] || 99);
}

export async function bootLayout({ roles, sections, subtitle }) {
  const app = document.getElementById('app');
  let me;
  try {
    me = await api('/api/auth/me.php');
  } catch (err) {
    if (err.status !== 401) app.replaceChildren(h('div', { class: 'p-6' }, errorBox(err)));
    return null;
  }
  setCsrf(me.csrf_token);
  if (roles && !roles.includes(me.user.role)) {
    window.location.replace(me.dashboard);
    return null;
  }

  const inst = me.institution;
  const modules = inst?.modules || {};
  const visible = sections.filter((s) => (!s.module || modules[s.module]) && (!s.tier || tierAtLeast(inst, s.tier)) && (!s.when || s.when(me)));
  const instName = inst?.name || 'Edu-Grid Platform';
  document.title = `${instName} · Edu-Grid`;

  // ── Sidebar ──
  const navLinks = visible.map((s) => h('a', { href: `#/${s.id}`, id: `nav-${s.id}`, class: 'nav-link', 'data-section': s.id }, icon(s.icon || 'doc'), h('span', {}, s.label)));
  const logoutBtn = h('button', { type: 'button', id: 'logout-btn', class: 'btn-icon text-slate-400 hover:bg-white/10 hover:text-white', 'aria-label': 'Log out', title: 'Log out' }, icon('logout'));
  const sidebar = h('aside', { id: 'sidebar', class: 'flex flex-col bg-slate-900 text-white shadow-2xl lg:shadow-none', 'aria-label': 'Main navigation' },
    h('div', { class: 'flex items-center gap-3 px-5 pb-4 pt-5' },
      h('div', { class: 'grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-violet-500 text-sm font-bold shadow-lg shadow-brand-900/40' }, fmt.initials(instName)),
      h('div', { class: 'min-w-0' },
        h('div', { class: 'truncate text-sm font-semibold', id: 'sidebar-institution-name', title: instName }, instName),
        h('div', { class: 'text-xs text-slate-400' }, inst ? `${fmt.title(inst.plan_tier)} plan` : 'Edu-Grid LMS')),
      h('button', { type: 'button', id: 'sidebar-close', class: 'btn-icon ml-auto text-slate-400 hover:bg-white/10 hover:text-white lg:hidden', 'aria-label': 'Close menu' }, icon('x'))),
    h('nav', { id: 'sidebar-nav', class: 'flex-1 space-y-1 overflow-y-auto px-3 py-2' }, navLinks),
    h('div', { class: 'border-t border-white/10 p-3' },
      h('div', { class: 'flex items-center gap-3 rounded-xl bg-white/5 p-2.5' },
        h('div', { class: 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold' }, fmt.initials(me.user.name)),
        h('div', { class: 'min-w-0 flex-1' },
          h('div', { class: 'truncate text-sm font-medium', id: 'user-name' }, me.user.name),
          h('div', { class: 'truncate text-xs text-slate-400', id: 'user-role' }, ROLE_LABELS[me.user.role] || me.user.role)),
        logoutBtn)));

  const backdrop = h('div', { id: 'sidebar-backdrop', 'aria-hidden': 'true' });
  const menuToggle = h('button', { type: 'button', id: 'menu-toggle', class: 'btn-icon btn-ghost -ml-2', 'aria-label': 'Open menu', 'aria-controls': 'sidebar', 'aria-expanded': 'false' }, icon('menu', 'h-6 w-6'));
  const mobileNav = h('header', { id: 'mobile-navbar', class: 'flex h-16 items-center gap-3 border-b border-slate-200/70 bg-white/80 px-4 backdrop-blur-md' },
    menuToggle,
    h('span', { id: 'institution-name', class: 'flex-1 truncate text-base font-semibold text-slate-900' }, instName),
    h('div', { class: 'grid h-9 w-9 place-items-center rounded-full bg-brand-600 text-xs font-semibold text-white', 'aria-hidden': 'true' }, fmt.initials(me.user.name)));

  const pageTitle = h('h1', { id: 'page-title', class: 'text-xl font-bold tracking-tight text-slate-900 sm:text-2xl' });
  const pageSub = h('p', { class: 'text-sm text-slate-500' }, subtitle || greeting(me.user.name));
  const content = h('div', { id: 'content', class: 'space-y-6' });
  const main = h('div', { class: 'app-main' },
    mobileNav,
    h('main', { class: 'mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-10' },
      h('div', { class: 'mb-6 flex flex-wrap items-end justify-between gap-3' },
        h('div', {}, pageTitle, pageSub),
        h('div', { class: 'hidden items-center gap-2 rounded-full bg-white/70 px-3.5 py-1.5 text-sm font-medium text-slate-600 ring-1 ring-inset ring-white sm:inline-flex' }, h('span', { class: 'live-dot h-1.5 w-1.5 rounded-full bg-emerald-500 text-emerald-500', 'aria-hidden': 'true' }), new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))),
      content));

  const mesh = h('div', { class: 'mesh', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  app.replaceChildren(mesh, sidebar, backdrop, main);

  // ── Sidebar toggle (mobile) ──
  const setOpen = (open) => {
    sidebar.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open && window.innerWidth < 1024 ? 'hidden' : '';
    if (open) sidebar.querySelector('.nav-link.active, .nav-link')?.focus({ preventScroll: true });
  };
  menuToggle.addEventListener('click', () => setOpen(!sidebar.classList.contains('open')));
  backdrop.addEventListener('click', () => setOpen(false));
  sidebar.querySelector('#sidebar-close').addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });

  // ── Logout ──
  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try { await post('/api/auth/logout.php', {}); } catch { /* already logged out */ }
    window.location.replace('/login.html');
  });

  const ctx = {
    me, inst, modules, content,
    navigate: (id) => { window.location.hash = `#/${id}`; },
    setTitle: (t) => { pageTitle.textContent = t; },
    rerender: () => route(),
  };

  // ── Hash routing ──
  let renderSeq = 0;
  async function route() {
    const id = (window.location.hash.replace(/^#\/?/, '') || visible[0]?.id || '').split('?')[0];
    const section = visible.find((s) => s.id === id) || visible[0];
    if (!section) { content.replaceChildren(errorBox({ message: 'No sections available.' })); return; }
    navLinks.forEach((a) => {
      const active = a.dataset.section === section.id;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    setOpen(false); // close sidebar on route change
    pageTitle.textContent = section.title || section.label;
    const seq = ++renderSeq;
    content.replaceChildren(skeleton());
    const target = h('div', { class: 'space-y-6 animate-fade-in', id: `section-${section.id}` });
    // Sections append optional widgets (`cond ? node : null`); skip the nulls instead of rendering "null".
    target.append = (...nodes) => Element.prototype.append.apply(target, nodes.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false));
    try {
      await section.render(target, ctx);
      if (seq === renderSeq) content.replaceChildren(target);
    } catch (err) {
      if (seq === renderSeq && err.status !== 401) content.replaceChildren(errorBox(err));
    }
  }
  window.addEventListener('hashchange', route);
  await route();

  if (me.user.must_change_password) promptPasswordChange();
  return ctx;
}

function greeting(name) {
  const hr = new Date().getHours();
  const part = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  return `${part}, ${String(name).split(' ')[0]} 👋`;
}

/** Non-dismissible modal for CSV-imported / admin-created accounts (LLD §8.2.3). */
export function promptPasswordChange() {
  let m;
  const { form } = buildForm([
    { name: 'current_password', label: 'Current (temporary) password', type: 'password', required: true, full: true, autocomplete: 'current-password' },
    { name: 'new_password', label: 'New password', type: 'password', required: true, full: true, autocomplete: 'new-password', hint: 'At least 8 characters, including a letter and a number.' },
    { name: 'confirm_password', label: 'Confirm new password', type: 'password', required: true, full: true, autocomplete: 'new-password' },
  ], {
    id: 'change-password-form', submitText: 'Update password', layout: 'grid gap-4',
    onSubmit: async (v) => {
      if (v.new_password !== v.confirm_password) {
        const { ApiError } = await import('./api.js');
        throw new ApiError(400, 'VALIDATION_ERROR', 'Passwords do not match', { confirm_password: 'Passwords do not match' });
      }
      await post('/api/auth/change-password.php', { current_password: v.current_password, new_password: v.new_password });
      m.close();
      toast('Password updated — welcome aboard!');
    },
  });
  m = openModal({
    id: 'change-password-modal', dismissible: false, title: 'Set your personal password',
    description: 'Your account was created with a temporary password. Please choose a new one to continue.',
    content: form,
  });
}

export { goToLogin };
