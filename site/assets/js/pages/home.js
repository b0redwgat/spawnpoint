import { html, raw } from '../lib/util.js';
import { short, growth, age, pct } from '../lib/format.js';
import { loadLatest, sortGames, onStatus } from '../lib/data.js';
import { allTrends, sortTrends } from '../lib/trends.js';
import { breakouts, sortBreakouts, defaultBreakoutSort, waves } from '../lib/breakouts.js';
import { img, gameTile, loading, dataBadge, growthPill, icon } from '../lib/ui.js';
import { getObj } from '../lib/store.js';
import { sparkline } from '../lib/charts.js';
import { waveCard } from './breakouts.js';

export async function render(el) {
  const mine = getObj('mygame', null);
  el.innerHTML = html`
    <div class="home-head">
      <div>
        <h1 class="h1">What's taking off on Roblox</h1>
        <div class="hero-note" id="data-note">${loading('Loading Roblox charts…')}</div>
      </div>
      ${mine ? html`<a class="mine-chip" href="#/mygame">${img(mine.icon)}<span><small>My game</small><b>${mine.name}</b></span>${icon('arrow', 'width="15" height="15"')}</a>`
        : html`<a class="btn" href="#/doctor">${icon('doctor')} Check my game</a>`}
    </div>

    <section>
      <div class="section-head"><div><h2 class="h2">Copycat waves</h2><p>Fresh hits that other studios have started copying.</p></div><a class="link-more" href="#/ideas">Still worth copying? →</a></div>
      <div id="waves">${loading()}</div>
    </section>

    <section class="section">
      <div class="grid g2" style="gap:20px">
        <div>
          <div class="section-head"><div><h2 class="h2">New and rising</h2><p id="rise-sub">Games under 3 months old with real players.</p></div><a class="link-more" href="#/breakouts">See all →</a></div>
          <div class="card tight" id="rising">${loading()}</div>
        </div>
        <div>
          <div class="section-head"><div><h2 class="h2">Rising game types</h2><p id="hot-sub">Grouped by the words in game names.</p></div><a class="link-more" href="#/find">Trend Finder →</a></div>
          <div class="card tight" id="hot">${loading()}</div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><div><h2 class="h2">Up-and-Coming</h2><p>New games Roblox is pushing right now.</p></div><a class="link-more" href="#/charts/up-and-coming">See the chart →</a></div>
      <div class="tiles six" id="upcoming">${loading()}</div>
    </section>`;

  const note = el.querySelector('#data-note');
  const off = onStatus((s) => { const t = note.querySelector('.loading-text'); if (t && s) t.textContent = s; });

  let latest;
  try {
    latest = await loadLatest();
  } catch (e) {
    off();
    note.innerHTML = html`<span class="down">Could not load Roblox data: ${e.message}</span>`;
    for (const id of ['#waves', '#rising', '#hot', '#upcoming']) el.querySelector(id).innerHTML = '';
    return off;
  }
  off();
  note.innerHTML = html`${dataBadge(latest)} <span>${short(latest.games.length)} games on the charts</span>`;

  const ws = waves(latest);
  el.querySelector('#waves').innerHTML = ws.length
    ? html`<div class="waves">${ws.slice(0, 3).map(waveCard)}</div>`
    : html`<div class="card tight muted" style="font-size:14px">No copycat waves on the charts right now.</div>`;

  // New and rising: young games, sorted by growth once there is history.
  const sort = defaultBreakoutSort(latest);
  const rising = sortBreakouts(breakouts(latest, { maxAge: 90, minPlaying: 500 }).filter((r) => !r.late), sort).slice(0, 8);
  el.querySelector('#rise-sub').textContent = sort === 'week' ? 'Under 3 months old, by growth this week.'
    : sort === 'day' ? 'Under 3 months old, by growth in the last 24 hours.'
    : 'Under 3 months old, by players. Growth needs a day of history.';
  el.querySelector('#rising').innerHTML = rising.length ? html`${rising.map((r, i) => {
    const g = r.g;
    const delta = sort === 'week' ? r.week : sort === 'day' ? r.day : null;
    return html`<a class="mover" href="#/game/${g.id}">
      <span class="faint mono" style="width:18px;font-size:12px">${i + 1}</span>${img(g.icon)}
      <span class="grow"><b>${g.name}</b><span>${short(g.playing)} playing · made ${age(g.created)} ago</span></span>
      ${g.spark?.length >= 2 ? html`<span class="hide-sm">${raw(sparkline(g.spark, { w: 70, h: 24 }))}</span>` : ''}
      ${delta != null ? html`<span class="delta ${delta >= 0 ? 'up' : 'down'}">${growth(delta)}</span>` : ''}
    </a>`;
  })}` : html`<p class="muted" style="padding:12px;margin:0">No game under 3 months old has 500+ players on the charts right now.</p>`;

  const tr = allTrends(latest);
  const hot = sortTrends(tr.keywords, 'fastest').slice(0, 8);
  const grown = hot.some((t) => t.growth != null);
  el.querySelector('#hot-sub').textContent = grown ? 'Words shared by game names, by growth this week.'
    : 'Words shared by game names, newest crowds first.';
  el.querySelector('#hot').innerHTML = hot.length ? html`${hot.map((t) => html`<a class="mover" href="#/trend/${encodeURIComponent(t.key)}">
      <span class="trend-icons">${t.games.slice(0, 3).map((g) => img(g.icon))}</span>
      <span class="grow"><b>${t.label}</b><span>${t.count} games · ${short(t.playing)} playing</span></span>
      ${t.growth != null ? growthPill(t.growth) : html`<span class="pill" title="Share of its players in games under 4 months old">${pct(t.newShare)} in new games</span>`}
    </a>`)}` : html`<p class="muted" style="padding:12px;margin:0">Not enough games yet to spot trends.</p>`;

  const up = sortGames(latest, 'up-and-coming');
  el.querySelector('#upcoming').innerHTML = up.length
    ? html`${up.slice(0, 12).map((g) => gameTile(g))}`
    : html`<p class="muted" style="grid-column:1/-1;margin:0">Roblox isn't showing an Up-and-Coming chart right now.</p>`;
  return null;
}
