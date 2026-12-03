// App shell: nav, theme, quick search and a hash router with lazy-loaded pages.

import { html, $, repoInfo } from './lib/util.js';
import { icon, toast } from './lib/ui.js';
import { getSettings, setSettings } from './lib/store.js';
import { parseInput, resolveGame } from './lib/roblox.js';

const NAV = [
  { label: 'Home', href: '#/', match: [''] },
  { label: 'My Games', href: '#/mygame', match: ['mygame'] },
  {
    label: 'Find', match: ['breakouts', 'find', 'trend', 'charts', 'game'], items: [
      { href: '#/breakouts', ic: 'rocket', title: 'Breakouts', text: 'New games pulling players, and copycat waves' },
      { href: '#/find', ic: 'trend', title: 'Trend Finder', text: 'Game types growing or with few new rivals' },
      { href: '#/charts', ic: 'chart', title: 'Charts', text: 'Every Roblox chart, with growth and earnings' },
    ],
  },
  {
    label: 'Make', match: ['ideas', 'make', 'plans', 'plan', 'icons'], items: [
      { href: '#/ideas', ic: 'spark', title: 'Game Ideas', text: 'What to make next, and if you\'d be early or late' },
      { href: '#/make', ic: 'build', title: 'Game Builder', text: 'Pick a trend, get a full build plan' },
      { href: '#/plans', ic: 'list', title: 'My plans', text: 'Saved plans with build steps to tick off' },
      { href: '#/icons', ic: 'image', title: 'Icon Maker', text: 'AI icons and thumbnails, plus a studio' },
    ],
  },
  {
    label: 'Grow', match: ['doctor', 'fpt'], items: [
      { href: '#/doctor', ic: 'doctor', title: 'Game Doctor', text: 'Why doesn\'t my game have players?' },
      { href: '#/fpt', ic: 'eye', title: 'Front Page Test', text: 'Does your icon stand out in a real row?' },
    ],
  },
];

const ROUTES = {
  '': 'home', search: 'search', mygame: 'mygame', breakouts: 'breakouts', find: 'find', trend: 'trend', charts: 'charts', game: 'game',
  ideas: 'ideas', make: 'make', plans: 'plans', plan: 'plan', icons: 'icons', fpt: 'fpt', doctor: 'doctor', settings: 'settings',
};

function renderNav() {
  $('#nav').innerHTML = NAV.map((n) => n.items
    ? html`<div class="nav-item"><button class="nav-link" data-match="${n.match.join(' ')}" aria-haspopup="true">${n.label} ${icon('chev')}</button>
        <div class="menu">${n.items.map((it) => html`<a href="${it.href}"><span class="mi-icon">${icon(it.ic)}</span><span><strong>${it.title}</strong><small>${it.text}</small></span></a>`)}</div></div>`
    : html`<div class="nav-item"><a class="nav-link" href="${n.href}" data-match="${n.match.join(' ')}">${n.label}</a></div>`).join('');
}

function setActive(top) {
  document.querySelectorAll('.nav-link').forEach((a) => a.classList.toggle('active', a.dataset.match.split(' ').includes(top)));
  document.querySelectorAll('.topbar a.icon-btn').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#/${top}`));
}

function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $('#theme-btn').innerHTML = icon(t === 'dark' ? 'sun' : 'moon').s;
}

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { top: parts[0] || '', parts, query: new URLSearchParams(qs || '') };
}

let cleanup = null;
let navToken = 0;

async function route() {
  const { top, parts, query } = parseHash();
  const name = ROUTES[top];
  const view = $('#view');
  document.body.classList.remove('nav-open');
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;
  setActive(top);
  const token = ++navToken;
  if (!name) {
    view.innerHTML = html`<div class="page wrap"><div class="empty"><h3 class="h3">Page not found</h3><p style="margin:0">There's nothing at this address.</p><a class="btn primary" href="#/">Go home</a></div></div>`;
    return;
  }
  try {
    const mod = await import(`./pages/${name}.js`);
    if (token !== navToken) return;
    view.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'page wrap';
    view.appendChild(el);
    window.scrollTo(0, 0);
    const res = await mod.render(el, parts.slice(1), query);
    if (token !== navToken) { if (typeof res === 'function') res(); return; }
    cleanup = res;
  } catch (e) {
    console.error(e);
    if (token !== navToken) return;
    view.innerHTML = html`<div class="page wrap"><div class="empty"><h3 class="h3">Something broke</h3><p style="margin:0">${e.message}</p><button class="btn" onclick="location.reload()">Reload</button></div></div>`;
  }
}

function init() {
  renderNav();
  const s = getSettings();
  applyTheme(document.documentElement.dataset.theme || s.theme || 'dark');
  $('#theme-btn').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    setSettings({ theme: t });
    applyTheme(t);
  });
  $('#burger').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  $('#nav').addEventListener('click', (e) => {
    if (e.target.closest('.menu a, a.nav-link')) {
      document.body.classList.remove('nav-open');
      document.activeElement?.blur?.();
    }
  });

  $('#quick').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#quick-input');
    const q = input.value.trim();
    if (!q) return;
    const p = parseInput(q);
    if (p?.type === 'search') { location.hash = `#/search?q=${encodeURIComponent(q)}`; input.value = ''; return; }
    try {
      const r = await resolveGame(q);
      input.value = '';
      location.hash = r.id ? `#/game/${r.id}` : `#/search?q=${encodeURIComponent(q)}`;
    } catch (err) { toast(err.message, { error: true }); }
  });

  const repo = repoInfo();
  if (repo) {
    $('#repo-link').href = repo.url;
    $('#repo-link').target = '_blank';
    $('#repo-link').rel = 'noopener';
    $('#repo-link').hidden = false;
  }

  window.addEventListener('hashchange', route);
  route();
}

init();
