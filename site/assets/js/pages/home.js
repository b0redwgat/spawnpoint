import { html, raw, median } from '../lib/util.js';
import { short, growth, age } from '../lib/format.js';
import { loadLatest, sortGames, onStatus } from '../lib/data.js';
import { allTrends, sortTrends, roomLabel } from '../lib/trends.js';
import { breakouts, sortBreakouts, defaultBreakoutSort, waves, copyOf } from '../lib/breakouts.js';
import { img, gameTile, loading, dataBadge, growthPill, icon } from '../lib/ui.js';
import { myGames } from '../lib/mine.js';
import { sparkline } from '../lib/charts.js';
import { clean } from '../lib/names.js';
import { waveCard, copyTag, lateRiser } from './breakouts.js';
import { buildLabel } from '../lib/copies.js';

export async function render(el) {
  const mine = myGames();
  el.innerHTML = html`
    <div class="home-head">
      <div>
        <h1 class="h1">What's taking off on Roblox</h1>
        <div class="hero-note" id="data-note">${loading('Loading Roblox charts…')}</div>
      </div>
      ${mine.length ? html`<div class="mine-chips">${mine.slice(0, 2).map((g) => html`<a class="mine-chip" href="#/game/${g.id}">${img(g.icon)}<span><small>My game</small><b>${g.name}</b></span></a>`)}
          <a class="mine-more" href="#/mygame">${mine.length > 2 ? `+${mine.length - 2} more` : 'My games'} →</a></div>`
        : html`<a class="btn" href="#/mygame">${icon('plus')} Add my game</a>`}
    </div>

    <section>
      <div class="section-head"><div><h2 class="h2">Copycat waves</h2><p>Waves you'd still land in if you started building today.</p></div><a class="link-more" href="#/breakouts">All waves →</a></div>
      <div id="waves">${loading()}</div>
    </section>

    <section class="section">
      <div class="grid g2" style="gap:20px">
        <div>
          <div class="section-head"><div><h2 class="h2">New and rising</h2><p id="rise-sub">Games under a month old with real players.</p></div><a class="link-more" href="#/breakouts">See all →</a></div>
          <div class="card tight" id="rising">${loading()}</div>
        </div>
        <div>
          <div class="section-head"><div><h2 class="h2" id="hot-title">Rising game types</h2><p id="hot-sub">Grouped by the words in game names.</p></div><a class="link-more" href="#/find">Trend Finder →</a></div>
          <div class="card tight" id="hot">${loading()}</div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><div><h2 class="h2">Up-and-Coming</h2><p id="up-sub">Roblox's own chart of new games, youngest first.</p></div><a class="link-more" href="#/charts/up-and-coming">See the chart →</a></div>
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
  note.innerHTML = html`${dataBadge(latest)} <span title="Every game on a Roblox chart, plus every game with 1K+ playing that the charts leave out (from Rolimons)">${short(latest.games.length)} games tracked</span>`;

  const all = waves(latest);
  const ws = all.filter((w) => w.stage.open);
  el.querySelector('#waves').innerHTML = ws.length
    ? html`<div class="waves">${ws.slice(0, 3).map((w) => waveCard(w))}</div>`
    : html`<div class="card tight muted" style="font-size:14px">${all.length ? `No wave has a copy with 10K+ playing that came out recently enough to catch with a ${buildLabel(all[0].stage.build)} build, so none is worth starting today.` : 'No copycat waves on the charts right now.'} <a class="link-more" href="#/breakouts">See the waves →</a></div>`;

  // New and rising: games under a month old or that took off this week, by growth once there is history.
  const sort = defaultBreakoutSort(latest);
  const rising = sortBreakouts(breakouts(latest, { maxAge: 30, minPlaying: 500 }), sort).slice(0, 8);
  el.querySelector('#rise-sub').textContent = sort === 'week' ? 'Under a month old or took off this week, by growth this week.'
    : sort === 'day' ? 'Under a month old or took off this week, by growth in the last 24 hours.'
    : 'Under a month old or took off this week, by players per day since launch.';
  el.querySelector('#rising').innerHTML = rising.length ? html`${rising.map((r, i) => {
    const g = r.g;
    const delta = sort === 'week' ? r.week : sort === 'day' ? r.day : null;
    return html`<a class="mover" href="#/game/${g.id}">
      <span class="faint mono" style="width:18px;font-size:12px">${i + 1}</span>${img(g.icon)}
      <span class="grow"><b>${g.name}</b><span>${short(g.playing)} playing · ${r.late ? 'old place, new players' : lateRiser(r) ? 'took off this week' : `${age(g.created)} old`}${copyTag(r.copy)}</span></span>
      ${g.spark?.length >= 2 ? html`<span class="hide-sm">${raw(sparkline(g.spark, { w: 70, h: 24 }))}</span>` : ''}
      ${delta != null ? html`<span class="delta ${delta >= 0 ? 'up' : 'down'}">${growth(delta)}</span>` : ''}
    </a>`;
  })}` : html`<p class="muted" style="padding:12px;margin:0">No game under a month old has 500+ players right now.</p>`;

  const tr = allTrends(latest);
  const hot = sortTrends(tr.keywords, 'fastest').slice(0, 8);
  const grown = hot.some((t) => t.growth != null);
  if (!grown) el.querySelector('#hot-title').textContent = 'Game types with new hits';
  const basis = Math.max(0, ...hot.map((t) => t.growthBasis || 0));
  el.querySelector('#hot-sub').textContent = grown ? `Game types by player growth ${basis >= 7 ? 'this week' : `over the last ${basis} days`}.`
    : 'Most studios with a game under 2 months old at 1K+ playing.';
  el.querySelector('#hot').innerHTML = hot.length ? html`${hot.map((t) => html`<a class="mover" href="#/trend/${encodeURIComponent(t.key)}">
      <span class="trend-icons">${t.games.slice(0, 3).map((g) => img(g.icon))}</span>
      <span class="grow"><b>${t.label}</b><span>${t.count} games · ${short(t.playing)} playing</span></span>
      ${t.growth != null ? growthPill(t.growth) : html`<span class="pill" title="${roomLabel(t).why}">${t.fresh} new at 1K+</span>`}
    </a>`)}` : html`<p class="muted" style="padding:12px;margin:0">Not enough games yet to spot trends.</p>`;

  // Youngest first, with the age on each tile and copies marked.
  const days = (g) => (g.created ? (Date.now() - new Date(g.created).getTime()) / 86400000 : 9999);
  const up = sortGames(latest, 'up-and-coming').slice(0, 24).sort((a, b) => days(a) - days(b)).slice(0, 12);
  if (up.length) {
    const mid = median(up.map(days).filter((d) => d < 9999));
    if (mid != null) el.querySelector('#up-sub').textContent = `Roblox's own chart of new games, youngest first. Half of these are over ${Math.floor(mid)} days old.`;
  }
  const copyBadge = (g) => {
    const of = copyOf(latest, g);
    if (!of) return null;
    const n = clean(of.name) || of.name;
    return `Copy of ${n.length > 22 ? n.slice(0, 21) + '…' : n}`;
  };
  el.querySelector('#upcoming').innerHTML = up.length
    ? html`${up.map((g) => gameTile(g, {
      badge: copyBadge(g),
      sub: html`<span>${age(g.created)} old</span><span class="row" style="gap:5px"><i class="dot"></i>${short(g.playing)}</span>`,
    }))}`
    : html`<p class="muted" style="grid-column:1/-1;margin:0">Roblox isn't showing an Up-and-Coming chart right now.</p>`;
  return null;
}
