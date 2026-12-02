import { html, raw, on, debounce } from '../lib/util.js';
import { short, pct, usd, age, likeRatio, growth } from '../lib/format.js';
import { loadLatest, sortGames, onStatus } from '../lib/data.js';
import { estimate } from '../lib/earnings.js';
import { sparkline } from '../lib/charts.js';
import { img, loading, pageHead, dataBadge, empty } from '../lib/ui.js';

const PREFERRED = ['top-playing-now', 'up-and-coming', 'top-trending', 'top-earning', 'top-revisited', 'top-rated', 'fun-with-friends'];

const COLS = [
  { k: 'rank', label: '#', get: (g, i) => i },
  { k: 'playing', label: 'Playing', r: true, get: (g) => g.playing },
  { k: 'g24', label: '24h', r: true, get: (g) => g.g24 ?? -Infinity },
  { k: 'g7', label: '7 days', r: true, get: (g) => g.g7 ?? -Infinity },
  { k: 'likes', label: 'Likes', r: true, sm: true, get: (g) => likeRatio(g) ?? -1 },
  { k: 'visits', label: 'Visits', r: true, sm: true, get: (g) => g.visits ?? -1 },
  { k: 'earn', label: 'Est. / month', r: true, get: (g) => estimate(g).usdMonth },
  { k: 'age', label: 'Age', r: true, sm: true, get: (g) => new Date(g.created).getTime() || 0 }, // newest first
];

const gcell = (x) => (x == null ? html`<span class="faint">—</span>` : html`<span class="${x > 0.005 ? 'up' : x < -0.005 ? 'down' : 'muted'}">${growth(x)}</span>`);

export async function render(el, parts) {
  let sortId = parts[0] || sessionStorage.getItem('sp:chart') || 'top-playing-now';
  let col = 'rank', dir = 1, filter = '', genre = '';

  el.innerHTML = html`${pageHead({ eyebrow: 'Charts', title: 'Roblox charts', lede: 'Players, growth over a day and a week, and a rough earnings estimate for every game on the charts.' })}
    <div class="tabs" id="tabs"></div>
    <div class="spread wrap-ok" style="margin-bottom:14px;flex-wrap:wrap">
      <div class="row wrap-ok"><input class="input" id="filter" placeholder="Filter games…" style="width:220px;height:36px"><select class="select" id="genre" style="width:190px;height:36px"><option value="">All genres</option></select></div>
      <span id="badge"></span>
    </div>
    <div class="card flush" id="table">${loading('Loading charts…')}</div>
    <p class="hint" style="margin-top:12px">Earnings are rough estimates from average players. Change the rate in <a class="accent" href="#/settings">Settings</a>.</p>`.s;

  const tableEl = el.querySelector('#table');
  const off = onStatus((s) => { const t = tableEl.querySelector('.loading-text'); if (t && s) t.textContent = s; });
  let latest;
  try { latest = await loadLatest(); } catch (e) { off(); tableEl.innerHTML = empty('Could not load Roblox data', e.message).s; return; }
  off();
  el.querySelector('#badge').innerHTML = dataBadge(latest).s;

  const sorts = [...latest.sorts].sort((a, b) => {
    const ia = PREFERRED.indexOf(a.id), ib = PREFERRED.indexOf(b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  if (!latest.sortById.has(sortId)) sortId = sorts[0]?.id;
  const genres = [...new Set(latest.games.map((g) => g.g2 || g.g1).filter((x) => x && x !== 'All'))].sort();
  el.querySelector('#genre').innerHTML += genres.map((g) => html`<option>${g}</option>`.s).join('');

  const draw = () => {
    el.querySelector('#tabs').innerHTML = html`${sorts.map((s) => html`<button class="tab ${s.id === sortId ? 'on' : ''}" data-sort="${s.id}">${s.name}</button>`)}`.s;
    let games = sortGames(latest, sortId).map((g, i) => ({ g, i: i + 1 }));
    if (filter) games = games.filter(({ g }) => (g.name || '').toLowerCase().includes(filter) || (g.creator?.name || '').toLowerCase().includes(filter));
    if (genre) games = games.filter(({ g }) => (g.g2 || g.g1) === genre);
    const c = COLS.find((x) => x.k === col);
    games.sort((a, b) => (col === 'rank' ? (a.i - b.i) * dir : (c.get(b.g, b.i) - c.get(a.g, a.i)) * dir));
    if (!games.length) { tableEl.innerHTML = empty('No games match').s; return; }
    const th = (k, label, cls = '') => html`<th class="sortable ${cls} ${col === k ? 'sorted' : ''}" data-col="${k}">${label}${col === k ? (dir === 1 ? ' ↓' : ' ↑') : ''}</th>`;
    // Growth columns only once the hourly history has something to show.
    const h24 = games.some(({ g }) => g.g24 != null), h7 = games.some(({ g }) => g.g7 != null);
    const spark = games.some(({ g }) => g.spark?.length >= 2);
    tableEl.innerHTML = html`<div class="table-wrap"><table class="t">
      <thead><tr>${th('rank', '#')}<th>Game</th>${th('playing', 'Playing', 'r')}${h24 ? th('g24', '24h', 'r') : ''}${h7 ? th('g7', '7 days', 'r') : ''}${spark ? html`<th class="r hide-sm">Trend</th>` : ''}${th('likes', 'Likes', 'r hide-sm')}${th('visits', 'Visits', 'r hide-sm')}${th('earn', 'Est. / month', 'r')}${th('age', 'Age', 'r hide-sm')}</tr></thead>
      <tbody>${games.slice(0, 250).map(({ g, i }) => { const lr = likeRatio(g); return html`<tr class="click" data-id="${g.id}">
        <td class="rank">${i}</td>
        <td><div class="row">${img(g.icon)}<div style="min-width:0"><span class="gname">${g.name}</span><span class="gsub">${g.creator?.name || ''}${g.g2 ? ' · ' + g.g2 : ''}</span></div></div></td>
        <td class="r num"><b>${short(g.playing)}</b></td>
        ${h24 ? html`<td class="r num">${gcell(g.g24)}</td>` : ''}
        ${h7 ? html`<td class="r num">${gcell(g.g7)}</td>` : ''}
        ${spark ? html`<td class="r hide-sm"><span style="display:inline-block">${raw(sparkline(g.spark, { w: 80, h: 24 }))}</span></td>` : ''}
        <td class="r num hide-sm">${lr == null ? '—' : pct(lr)}</td>
        <td class="r num hide-sm muted">${short(g.visits)}</td>
        <td class="r num">${usd(estimate(g).usdMonth)}</td>
        <td class="r hide-sm muted">${age(g.created)}</td></tr>`; })}</tbody></table></div>`.s;
  };

  on(el, 'click', '.tab[data-sort]', (e, b) => { sortId = b.dataset.sort; sessionStorage.setItem('sp:chart', sortId); col = 'rank'; dir = 1; history.replaceState(null, '', `#/charts/${sortId}`); draw(); });
  on(el, 'click', 'th[data-col]', (e, t) => { if (col === t.dataset.col) dir = -dir; else { col = t.dataset.col; dir = 1; } draw(); });
  on(el, 'click', 'tr[data-id]', (e, tr) => { location.hash = `#/game/${tr.dataset.id}`; });
  el.querySelector('#filter').addEventListener('input', debounce((e) => { filter = e.target.value.trim().toLowerCase(); draw(); }, 150));
  el.querySelector('#genre').addEventListener('change', (e) => { genre = e.target.value; draw(); });
  draw();
}
