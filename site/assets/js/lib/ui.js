// Shared UI bits: icons, tiles, toasts, modals, loaders and the game finder box.

import { html, raw, esc, on } from './util.js';
import { short, growth, growthClass, likeRatio, pct } from './format.js';
import { resolveGame } from './roblox.js';

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  game: '<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4"/><circle cx="16" cy="11" r="1"/><circle cx="18" cy="13" r="1"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  build: '<path d="M14.7 6.3a4 4 0 0 0 5 5L22 14l-8 8-2.3-2.3a4 4 0 0 0-5-5L2 10l8-8z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="m3 6 1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  doctor: '<path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6 6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6 6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
  wand: '<path d="m15 4 5 5L9 20l-5-5z"/><path d="M14 2v2M20 8h2M18 4l1-1"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  thumb: '<path d="M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.6 21H7"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  github: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
  bug: '<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M12 20v-9M4 13h4M16 13h4M5 7l3 2M19 7l-3 2M5 19l3-2M19 19l-3-2M9 6a3 3 0 0 1 6 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  text: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>',
  person: '<circle cx="12" cy="7" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  monitor: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2 0 0 0-2.5-1.5c-1.4 0-2.5.7-2.5 2s1.1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.5 2 0 0 1 9.5 15M12 6v1.5M12 16.5V18"/>',
  save: '<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M8 3v5h7M8 21v-7h8v7"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  rocket: '<path d="M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1z"/><path d="m12 15-3-3a22 22 0 0 1 2-4 12.9 12.9 0 0 1 11-6c0 2.7-.8 7.5-6 11a22 22 0 0 1-4 2z"/><path d="M9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5"/>',
};

export const icon = (name, attrs = '') => raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${attrs}>${P[name] || ''}</svg>`);

export const PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#22262f"/><path d="M22 18h20l-4 28H18z" fill="#3a404c"/></svg>');

export const img = (src, cls = 'gicon', alt = '') => html`<img class="${cls}" src="${src || PLACEHOLDER}" alt="${alt}" loading="lazy" onerror="this.onerror=null;this.src='${raw(PLACEHOLDER)}'">`;

export function growthPill(x, { label = '' } = {}) {
  if (x == null) return html`<span class="pill">${label || 'new'}</span>`;
  const c = growthClass(x);
  return html`<span class="pill ${c === 'muted' || c === 'faint' ? '' : c}">${x > 0.005 ? '▲' : x < -0.005 ? '▼' : ''} ${growth(x)}</span>`;
}

export function gameTile(g, { badge, sub } = {}) {
  const lr = likeRatio(g);
  return html`<a class="tile" href="#/game/${g.id}">
    <div class="tile-img">${img(g.icon, '', g.name)}${badge ? html`<span class="tile-badge">${badge}</span>` : ''}</div>
    <div class="tile-name">${g.name}</div>
    <div class="tile-meta">${sub ?? html`<span class="row" style="gap:4px">${icon('thumb', 'width="12" height="12"')} ${lr == null ? '—' : pct(lr)}</span><span class="row" style="gap:5px"><i class="dot"></i>${short(g.playing)}</span>`}</div>
  </a>`;
}

export function pageHead({ eyebrow, title, lede, center = false, right = '' }) {
  return html`<div class="page-head ${center ? 'center' : ''}">
    ${right ? html`<div class="spread" style="align-items:end"><div>` : ''}
    ${eyebrow ? html`<div class="eyebrow">${eyebrow}</div>` : ''}
    <h1 class="h1">${title}</h1>
    ${lede ? html`<p class="lede">${lede}</p>` : ''}
    ${right ? html`</div><div>${right}</div></div>` : ''}
  </div>`;
}

export const loading = (text = 'Loading…') => html`<div class="loading"><div class="spinner"></div><span class="loading-text">${text}</span></div>`;

export function empty(title, text = '', action = '') {
  return html`<div class="empty"><h3 class="h3">${title}</h3>${text ? html`<p style="margin:0">${text}</p>` : ''}${action}</div>`;
}

export function notice(text, { kind = '', ic = 'info' } = {}) {
  return html`<div class="notice ${kind}">${icon(ic)}<div>${text}</div></div>`;
}

/** action: { label, fn } adds a button (like Undo) that closes the toast when clicked. */
export function toast(msg, { error = false, ms, action } = {}) {
  const box = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = 'toast' + (error ? ' err' : '') + (action ? ' has-act' : '');
  const text = document.createElement('span');
  text.textContent = msg;
  t.appendChild(text);
  const close = () => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 300); };
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-act';
    b.textContent = action.label;
    b.addEventListener('click', () => { action.fn(); clearTimeout(timer); t.remove(); });
    t.appendChild(b);
  }
  box.appendChild(t);
  const wait = ms ?? (action ? 8000 : 3200);
  let timer = setTimeout(close, wait);
  // Stays up while the mouse is on it, so there's time to hit Undo.
  t.addEventListener('mouseenter', () => clearTimeout(timer));
  t.addEventListener('mouseleave', () => { clearTimeout(timer); timer = setTimeout(close, 2500); });
}

export function modal(content, { onClose } = {}) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${content}</div>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); onClose?.(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', key);
  document.body.appendChild(bg);
  return { el: bg.querySelector('.modal'), close };
}

export function confirmBox(text, { yes = 'Delete', danger = true } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const m = modal(`<h3 class="h3" style="margin-bottom:8px">Are you sure?</h3><p class="muted" style="margin:0 0 18px">${esc(text)}</p>
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(yes)}</button></div>`,
    { onClose: () => { if (!answered) resolve(false); } });
    m.el.querySelector('[data-yes]').addEventListener('click', () => { answered = true; resolve(true); m.close(); });
  });
}

/**
 * Game finder: a search bar that takes a link, an id or a name.
 * Calls onPick(universeId). Shows search results to choose from.
 */
export function finder(el, { placeholder = 'Paste your game link or type its name', button = 'Check it', onPick, value = '' }) {
  el.innerHTML = html`<form class="searchbar">
      <input name="q" placeholder="${placeholder}" value="${value}" autocomplete="off" aria-label="Game link or name">
      <button class="btn primary lg" type="submit">${button} ${icon('arrow')}</button>
    </form>
    <div class="results"></div>`.s;
  const form = el.querySelector('form');
  const out = el.querySelector('.results');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = form.q.value.trim();
    if (!q) return;
    out.innerHTML = loading('Looking it up…').s;
    try {
      const r = await resolveGame(q);
      if (r.id) { out.innerHTML = ''; onPick(r.id); return; }
      if (!r.results.length) { out.innerHTML = html`<p class="muted" style="text-align:center">No games found for “${q}”. Try pasting the game's link instead.</p>`.s; return; }
      out.innerHTML = html`<div class="card tight">${r.results.slice(0, 8).map((g) => html`<div class="result" data-id="${g.id}">
        <div class="grow"><b>${g.name}</b><div class="faint" style="font-size:12.5px">${g.creator ? `${g.creator} · ` : ''}${short(g.playing)} playing</div></div>${icon('arrow', 'width="16" height="16" class="faint"')}</div>`)}
        <p class="hint" style="padding:0 12px">Can't find your game? Paste its link from the Roblox website, like roblox.com/games/123…</p></div>`.s;
    } catch (err) {
      out.innerHTML = html`<p class="down" style="text-align:center">${err.message}</p>`.s;
    }
  });
  on(out, 'click', '.result', (e, t) => { out.innerHTML = ''; onPick(Number(t.dataset.id)); });
  return { input: form.q, submit: () => form.requestSubmit() };
}

export function dataBadge(latest) {
  if (!latest) return '';
  if (latest.source === 'github') {
    return html`<span class="pill" title="Built by GitHub Actions every hour"><i class="dot live"></i> Updated ${agoShort(latest.updatedAt)}</span>`;
  }
  return html`<span class="pill warn" title="GitHub data is not there yet, so this was loaded live in your browser">Live from Roblox · no history yet</span>`;
}

function agoShort(d) {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

export function statBox(label, value, sub = '', ic = '') {
  return html`<div class="stat"><div class="stat-label">${ic ? icon(ic, 'width="13" height="13"') : ''}${label}</div><div class="stat-value">${value}</div>${sub ? html`<div class="stat-sub">${sub}</div>` : ''}</div>`;
}

export function roomMeter(t, label) {
  return html`<span class="room" title="${label.why || ''}"><span class="${label.cls}" style="font-size:13px;font-weight:600">${label.text}</span><span class="meter ${label.cls}"><i style="width:${Math.max(6, t.room)}%"></i></span></span>`;
}
