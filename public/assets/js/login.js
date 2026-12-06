/** Login page: inline errors (401 / 429), redirect to the role dashboard on success. */
import { api, ApiError } from './api.js';

const form = document.getElementById('login-form');
const errorEl = document.getElementById('login-error');
const btn = document.getElementById('login-btn');
const pw = document.getElementById('password');

// Already signed in? Go straight to the dashboard.
api('/api/auth/me.php', { redirectOn401: false }).then((me) => window.location.replace(me.dashboard)).catch(() => {});

document.getElementById('toggle-password').addEventListener('click', (e) => {
  const show = pw.type === 'password';
  pw.type = show ? 'text' : 'password';
  e.currentTarget.textContent = show ? 'Hide' : 'Show';
  e.currentTarget.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});

const showError = (msg) => { errorEl.textContent = msg; errorEl.hidden = false; };

async function signIn(email, password) {
  errorEl.hidden = true;
  btn.disabled = true;
  btn.textContent = 'Signing in…';
  try {
    const data = await api('/api/auth/login.php', { method: 'POST', body: { email, password }, redirectOn401: false });
    window.location.replace(data.redirect);
  } catch (err) {
    if (err instanceof ApiError && err.status === 429) showError(err.message);
    else if (err instanceof ApiError && err.status === 401) showError('Invalid email or password.');
    else if (err instanceof ApiError && err.details?.email) showError('Please enter a valid email address.');
    else showError(err.message || 'Could not sign in. Please try again.');
    btn.disabled = false;
    btn.textContent = 'Sign in';
  }
}

/* Quick-login buttons (dev / staging only). The endpoint 404s in production, so nothing renders there. */
(async function quickLogin() {
  let info;
  try { info = await api('/api/auth/quick-accounts.php', { redirectOn401: false }); } catch { return; }
  if (!info?.accounts?.length) return;
  const panel = document.getElementById('quick-login');
  const host = document.getElementById('quick-login-groups');
  document.getElementById('quick-login-env').textContent = info.env;
  const groups = new Map();
  for (const a of info.accounts) {
    if (!groups.has(a.group)) groups.set(a.group, []);
    groups.get(a.group).push(a);
  }
  for (const [name, list] of groups) {
    const wrap = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800';
    title.textContent = name;
    const row = document.createElement('div');
    row.className = 'flex flex-wrap gap-1.5';
    for (const a of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-amber-200 hover:bg-amber-100 hover:text-slate-900';
      b.textContent = a.label;
      b.title = a.email;
      b.dataset.quickLogin = a.email;
      b.addEventListener('click', () => {
        document.getElementById('email').value = a.email;
        pw.value = info.password;
        signIn(a.email, info.password);
      });
      row.appendChild(b);
    }
    wrap.append(title, row);
    host.appendChild(wrap);
  }
  panel.classList.remove('hidden');
})();

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorEl.hidden = true;
  const email = document.getElementById('email').value.trim();
  const password = pw.value;
  if (!email || !password) { showError('Please enter your email and password.'); return; }
  btn.disabled = true;
  btn.textContent = 'Signing in…';
  try {
    const data = await api('/api/auth/login.php', { method: 'POST', body: { email, password }, redirectOn401: false });
    window.location.replace(data.redirect);
  } catch (err) {
    if (err instanceof ApiError && err.status === 429) showError(err.message);
    else if (err instanceof ApiError && err.status === 401) showError('Invalid email or password.');
    else if (err instanceof ApiError && err.details?.email) showError('Please enter a valid email address.');
    else showError(err.message || 'Could not sign in. Please try again.');
    btn.disabled = false;
    btn.textContent = 'Sign in';
  }
});
