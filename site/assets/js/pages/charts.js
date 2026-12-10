import { html, raw, on, debounce } from '../lib/util.js';
import { short, pct, usd, age, likeRatio, growth, daysSince } from '../lib/format.js';
import { loadLatest, sortGames, onStatus } from '../lib/data.js';
import { estimate } from '../lib/earnings.js';
import { sparkline } from '../lib/charts.js';
import { img, loading, pageHead, dataBadge, empty } from '../lib/ui.js';
import { copyOf } from '../lib/breakouts.js';
import { copyTag } from './breakouts.js';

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
  { k: 'pace', label: 'Per day', r: true, get: (g) => pace(g) ?? -1 },
];

const AGES = [[0, 'Any age'], [30, 'Under 1 month'], [60, 'Under 2 months'], [180, 'Under 6 months']];
// Players right now per day since it came out. Only means something for young games.
const pace = (g) => { const d = daysSince(g.created); return d == null ? null : g.playing / Math.max(1, d); };

const gcell = (x) => (x == null ? html`<span class="faint">—</span>` : html`<span class="${x > 0.005 ? 'up' : x < -0.005 ? 'down' : 'muted'}">${growth(x)}</span>`);

export async function render(el, parts) {
  let sortId = parts[0] || sessionStorage.getItem('sp:chart') || 'top-playing-now';
  let col = 'rank', dir = 1, filter = '', genre = '';
  let maxAge = Number(sessionStorage.getItem('sp:chart-age')) || 0;
  if (!AGES.some(([d]) => d === maxAge)) maxAge = 0;
  if (maxAge) col = 'pace';

  el.innerHTML = html`${pageHead({ eyebrow: 'Charts', title: 'Roblox charts', lede: 'Players, growth over a day and a week, and a rough earnings estimate for every game on the charts, plus every game with 1K+ playing they leave out.' })}
    <div class="tabs" id="tabs"></div>
    <div class="spread wrap-ok" style="margin-bottom:14px;flex-wrap:wrap">
      <div class="row wrap-ok"><input class="input" id="filter" placeholder="Filter games…" style="width:220px;height:36px"><select class="select" id="genre" style="width:190px;height:36px"><option value="">All genres</option></select>
        <select class="select" id="age" style="width:160px;height:36px">${AGES.map(([d, l]) => html`<option value="${d}" ${d === maxAge ? 'selected' : ''}>${l}</option>`)}</select></div>
      <span id="badge"></span>
    </div>
    <div class="card flush" id="table">${loading('Loading charts…')}</div>
    <p class="hint" style="margin-top:12px" id="hint"></p>`.s;
  const hint = () => {
    el.querySelector('#hint').innerHTML = html`${maxAge ? 'Per day is players right now divided by days since it came out, so a 5 day old game at 20K ranks above a 50 day old one at 60K. ' : ''}Earnings are rough estimates from average players. Change the rate in <a class="accent" href="#/settings">Settings</a>.`.s;
  };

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
    if (maxAge) games = games.filter(({ g }) => (daysSince(g.created) ?? 9999) <= maxAge);
    if (!maxAge && col === 'pace') col = 'rank';
    hint();
    const c = COLS.find((x) => x.k === col);
    games.sort((a, b) => (col === 'rank' ? (a.i - b.i) * dir : (c.get(b.g, b.i) - c.get(a.g, a.i)) * dir));
    if (!games.length) { tableEl.innerHTML = empty('No games match', maxAge ? 'Nothing this young on this chart. Try an older age or another chart.' : '').s; return; }
    const th = (k, label, cls = '') => html`<th class="sortable ${cls} ${col === k ? 'sorted' : ''}" data-col="${k}">${label}${col === k ? (dir === 1 ? ' ↓' : ' ↑') : ''}</th>`;
    // Growth columns only once the hourly history has something to show.
    const h24 = games.some(({ g }) => g.g24 != null), h7 = games.some(({ g }) => g.g7 != null);
    const spark = games.some(({ g }) => g.spark?.length >= 2);
    tableEl.innerHTML = html`<div class="table-wrap"><table class="t">
      <thead><tr>${th('rank', '#')}<th>Game</th>${th('playing', 'Playing', 'r')}${h24 ? th('g24', '24h', 'r') : ''}${h7 ? th('g7', '7 days', 'r') : ''}${spark ? html`<th class="r hide-sm">Trend</th>` : ''}${th('likes', 'Likes', 'r hide-sm')}${th('visits', 'Visits', 'r hide-sm')}${th('earn', 'Est. / month', 'r')}${maxAge ? th('pace', 'Per day', 'r') : ''}${th('age', 'Age', 'r hide-sm')}</tr></thead>
      <tbody>${games.slice(0, 250).map(({ g, i }) => { const lr = likeRatio(g); return html`<tr class="click" data-id="${g.id}">
        <td class="rank">${i}</td>
        <td><div class="row">${img(g.icon)}<div style="min-width:0"><span class="gname">${g.name}</span><span class="gsub">${g.creator?.name || ''}${copyTag(copyOf(latest, g))}${g.g2 ? ' · ' + g.g2 : ''}</span></div></div></td>
        <td class="r num"><b>${short(g.playing)}</b></td>
        ${h24 ? html`<td class="r num">${gcell(g.g24)}</td>` : ''}
        ${h7 ? html`<td class="r num">${gcell(g.g7)}</td>` : ''}
        ${spark ? html`<td class="r hide-sm"><span style="display:inline-block">${raw(sparkline(g.spark, { w: 80, h: 24 }))}</span></td>` : ''}
        <td class="r num hide-sm">${lr == null ? '—' : pct(lr)}</td>
        <td class="r num hide-sm muted">${short(g.visits)}</td>
        <td class="r num">${usd(estimate(g).usdMonth)}</td>
        ${maxAge ? html`<td class="r num muted">${pace(g) == null ? '—' : short(Math.round(pace(g)))}</td>` : ''}
        <td class="r hide-sm muted">${age(g.created)}</td></tr>`; })}</tbody></table></div>`.s;
  };

  on(el, 'click', '.tab[data-sort]', (e, b) => { sortId = b.dataset.sort; sessionStorage.setItem('sp:chart', sortId); col = maxAge ? 'pace' : 'rank'; dir = 1; history.replaceState(null, '', `#/charts/${sortId}`); draw(); });
  on(el, 'click', 'th[data-col]', (e, t) => { if (col === t.dataset.col) dir = -dir; else { col = t.dataset.col; dir = 1; } draw(); });
  on(el, 'click', 'tr[data-id]', (e, tr) => { location.hash = `#/game/${tr.dataset.id}`; });
  el.querySelector('#filter').addEventListener('input', debounce((e) => { filter = e.target.value.trim().toLowerCase(); draw(); }, 150));
  el.querySelector('#genre').addEventListener('change', (e) => { genre = e.target.value; draw(); });
  el.querySelector('#age').addEventListener('change', (e) => {
    maxAge = Number(e.target.value) || 0;
    sessionStorage.setItem('sp:chart-age', String(maxAge));
    if (maxAge && col === 'rank') { col = 'pace'; dir = 1; }
    draw();
  });
  draw();
}
