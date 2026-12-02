import { html, raw, on } from '../lib/util.js';
import { short, age, ago, growth } from '../lib/format.js';
import { loadLatest, onStatus } from '../lib/data.js';
import { breakouts, sortBreakouts, defaultBreakoutSort, BREAKOUT_SORTS, waves, historyHours } from '../lib/breakouts.js';
import { sparkline } from '../lib/charts.js';
import { img, loading, pageHead, dataBadge, growthPill, notice, empty } from '../lib/ui.js';

const AGES = [[14, '2 weeks'], [30, '1 month'], [90, '3 months']];
const PAGE = 60;
const BADGE_SORTS = ['up-and-coming', 'top-trending'];

/** One copycat wave as a card. Shared with the home page. */
export function waveCard(w) {
  const best = w.copies[0];
  return html`<a class="card wave" href="#/trend/${encodeURIComponent(w.t.key)}">
    <div class="spread"><span class="pill ${w.stage.cls}">${w.stage.text}</span><span class="faint wave-key" title="${w.labels.map((l) => `“${l}”`).join(', ')}">“${w.labels.slice(0, 2).join(' / ')}” games</span></div>
    <div class="wave-hit">${img(w.hit.icon)}
      <div style="min-width:0"><span class="gname">${w.hit.name}</span>
        <span class="gsub">${short(w.hit.playing)} playing · made ${w.hitAge == null ? '?' : age(w.hit.created)} ago${w.hitAge > 180 ? ', took off late' : ''}${w.hit.g7 != null ? ` · ${growth(w.hit.g7)} this week` : ''}</span></div></div>
    <div class="wave-nums">
      <div><b>${w.copies.length}</b><span>copies since</span></div>
      <div><b>${w.recent}</b><span>in the last 30d</span></div>
      <div><b>${short(w.copyPlaying)}</b><span>playing copies</span></div>
    </div>
    <div class="wave-foot"><span class="trend-icons">${w.copies.slice(0, 4).map((g) => img(g.icon))}</span>
      <span class="wave-best">Best copy: <b>${best.name}</b> · ${short(best.playing)}</span></div>
  </a>`;
}

export async function render(el, parts, query) {
  const ageQ = Number(query.get('age'));
  let maxAge = AGES.some(([d]) => d === ageQ) ? ageQ : Number(sessionStorage.getItem('sp:bo-age')) || 90;
  if (!AGES.some(([d]) => d === maxAge)) maxAge = 90;
  let sort = query.get('sort');
  let shown = PAGE;

  el.innerHTML = html`${pageHead({ eyebrow: 'Breakouts', title: 'New games pulling players', lede: 'Young games already getting real players, and fresh hits that other studios have started copying.' })}
    <div class="section-head" style="margin-bottom:12px"><div><h2 class="h2">Copycat waves</h2><p>A fresh hit, and games from other studios with the same words in the name made since it came out.</p></div><a class="link-more" href="#/ideas">Still worth copying? →</a></div>
    <div id="waves">${loading('Loading Roblox charts…')}</div>
    <div class="section">
      <div class="section-head" style="margin-bottom:12px"><div><h2 class="h2">New and rising</h2><p id="rise-sub"></p></div><span id="badge"></span></div>
      <div class="row wrap-ok" style="margin-bottom:14px;flex-wrap:wrap">
        <div class="seg" id="sorts">${Object.entries(BREAKOUT_SORTS).map(([k, s]) => html`<button data-sort="${k}">${s.label}</button>`)}</div>
        <div class="seg" id="ages">${AGES.map(([d, l]) => html`<button data-age="${d}">${l}</button>`)}</div>
      </div>
      <div id="explain" style="margin-bottom:14px"></div>
      <div class="card flush" id="table">${loading()}</div>
    </div>`.s;

  const wavesEl = el.querySelector('#waves');
  const off = onStatus((s) => { const t = wavesEl.querySelector('.loading-text'); if (t && s) t.textContent = s; });
  let latest;
  try { latest = await loadLatest(); } catch (e) { off(); el.querySelector('#table').innerHTML = ''; wavesEl.innerHTML = empty('Could not load Roblox data', e.message).s; return; }
  off();
  el.querySelector('#badge').innerHTML = dataBadge(latest).s;

  const ws = waves(latest);
  wavesEl.innerHTML = ws.length
    ? html`<div class="waves">${ws.slice(0, 6).map(waveCard)}</div>`.s
    : html`<div class="card tight muted" style="font-size:14px">No copycat waves on the charts right now: no fresh hit has two or more copies from other studios yet.</div>`.s;

  const hours = historyHours(latest);
  if (!BREAKOUT_SORTS[sort]) sort = sessionStorage.getItem('sp:bo-sort') || defaultBreakoutSort(latest);
  if (!BREAKOUT_SORTS[sort]) sort = 'players';
  const tableEl = el.querySelector('#table');

  const draw = () => {
    const rows = breakouts(latest, { maxAge });
    const has = { week: rows.some((r) => r.week != null), day: rows.some((r) => r.day != null), players: true, newest: true };
    if (!has[sort]) sort = has.week ? 'week' : has.day ? 'day' : 'players';
    el.querySelectorAll('#sorts button').forEach((b) => {
      const ok = has[b.dataset.sort];
      b.classList.toggle('on', b.dataset.sort === sort);
      b.disabled = !ok;
      b.title = ok ? '' : hours ? 'Needs a few more hours of history' : 'Needs the hourly GitHub data';
    });
    el.querySelectorAll('#ages button').forEach((b) => b.classList.toggle('on', Number(b.dataset.age) === maxAge));
    el.querySelector('#rise-sub').textContent = `Made in the last ${AGES.find(([d]) => d === maxAge)[1]} with 300+ players right now, plus older places that only just took off.`;
    el.querySelector('#explain').innerHTML = hours >= 26 ? ''
      : notice(hours ? `Growth fills in as history builds up: today's change after a day of hourly data, the week's after a few days. Until then, sort by players or age.`
        : `Growth needs the hourly GitHub data, so for now this uses what Roblox shows: age, players and the Up-and-Coming chart.`).s;

    const list = sortBreakouts(rows, sort);
    if (!list.length) { tableEl.innerHTML = empty('Nothing here yet', 'No game this young has 300+ players on the charts right now. Try a longer age.').s; return; }
    const spark = list.some((r) => r.g.spark?.length >= 2);
    const cell = (v) => html`<td class="r">${v != null ? growthPill(v) : html`<span class="faint">—</span>`}</td>`;
    tableEl.innerHTML = html`<div class="table-wrap"><table class="t">
      <thead><tr><th>#</th><th>Game</th><th class="r">Playing</th>${has.day ? html`<th class="r">Today</th>` : ''}${has.week ? html`<th class="r">This week</th>` : ''}${spark ? html`<th class="r hide-sm">7 days</th>` : ''}<th class="r">Made</th></tr></thead>
      <tbody>${list.slice(0, shown).map((r, i) => { const g = r.g; return html`<tr class="click" data-id="${g.id}">
        <td class="rank">${i + 1}</td>
        <td><div class="row">${img(g.icon)}<div style="min-width:0"><span class="gname">${g.name}</span>
          <span class="gsub">${g.creator?.name || ''}${badges(latest, g)}${r.late ? html` <span class="tag" title="${`Made ${age(g.created)} ago, but only ${short(g.visits)} visits for ${short(g.playing)} players: most of them showed up recently.`}">took off late</span>` : ''}${r.seen ? html` <span class="tag" title="First time on the charts since tracking started">on charts ${ago(r.seen).replace(' ago', '')}</span>` : ''}</span></div></div></td>
        <td class="r num"><b>${short(g.playing)}</b></td>
        ${has.day ? cell(r.day) : ''}${has.week ? cell(r.week) : ''}
        ${spark ? html`<td class="r hide-sm">${raw(sparkline(g.spark, { w: 84, h: 24 }))}</td>` : ''}
        <td class="r muted">${age(g.created)}</td></tr>`; })}</tbody></table></div>
      ${list.length > shown ? html`<div style="padding:12px;text-align:center"><button class="btn sm" id="more">Show more (${list.length - shown} left)</button></div>` : ''}`.s;
  };

  on(el, 'click', '#sorts button', (e, b) => { if (b.disabled) return; sort = b.dataset.sort; sessionStorage.setItem('sp:bo-sort', sort); shown = PAGE; draw(); });
  on(el, 'click', '#ages button', (e, b) => { maxAge = Number(b.dataset.age); sessionStorage.setItem('sp:bo-age', String(maxAge)); shown = PAGE; draw(); });
  on(el, 'click', '#more', () => { shown += PAGE; draw(); });
  on(el, 'click', 'tr[data-id]', (e, tr) => { location.hash = `#/game/${tr.dataset.id}`; });
  draw();
}

function badges(latest, g) {
  const out = [];
  for (const id of BADGE_SORTS) {
    const rank = g.ranks?.[id];
    const s = latest.sortById.get(id);
    if (rank && s) out.push(html` <span class="tag accent">${s.name} #${rank}</span>`);
  }
  return out;
}
