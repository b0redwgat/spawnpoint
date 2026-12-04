import { html, on, copyText, repoInfo } from '../lib/util.js';
import { short, int, pct, usd, robux, age, ago, likeRatio, growth, dateShort } from '../lib/format.js';
import { liveGame, getGames, getThumbs, getPasses, getBadgeCount, gameUrl, dashboardUrl } from '../lib/roblox.js';
import { loadLatest, getHistory, seriesPoints, addSample, getSamples } from '../lib/data.js';
import { estimate, sparkDays, rateText, TOP_MULT } from '../lib/earnings.js';
import { lineChart } from '../lib/charts.js';
import { icon, img, loading, empty, statBox, toast, notice } from '../lib/ui.js';
import { isMine as onMyList, addMine, removeMine, restoreMine, refreshMine } from '../lib/mine.js';

export async function render(el, parts) {
  const id = Number(parts[0]);
  if (!id) { el.innerHTML = empty('No game picked', 'Search for a game first.', html`<a class="btn" href="#/search">Find a game</a>`).s; return; }
  return renderGame(el, id);
}

export async function renderGame(el, id) {
  el.innerHTML = loading('Loading game…').s;
  let g;
  const latestP = loadLatest().catch(() => null);
  try { g = await liveGame(id); } catch (e) {
    // A deleted or private game on My Games has to be removable from here.
    const listed = onMyList(id);
    el.innerHTML = empty('Could not load that game', e.message, html`<div class="row" style="justify-content:center;flex-wrap:wrap">
      <button class="btn" id="g-retry">Try again</button>
      ${listed ? html`<button class="btn danger" id="g-remove">Remove from my games</button>` : html`<a class="btn" href="#/">Go home</a>`}</div>`).s;
    el.querySelector('#g-retry').addEventListener('click', () => renderGame(el, id));
    el.querySelector('#g-remove')?.addEventListener('click', () => { removeMine(id); toast('Removed'); location.hash = '#/mygame'; });
    return;
  }
  const latest = await Promise.race([latestP, new Promise((r) => setTimeout(() => r(null), 6000))]);
  const tracked = latest?.byId.get(id);
  if (tracked) Object.assign(g, { g24: tracked.g24, g7: tracked.g7, g7d: tracked.g7d, spark: tracked.spark, peak7: tracked.peak7, ranks: tracked.ranks });
  addSample(id, g.playing);

  let isMine = onMyList(id);
  const e = estimate(g);
  const lr = likeRatio(g);
  const ranks = Object.entries(g.ranks || {}).map(([sid, r]) => ({ s: latest?.sortById.get(sid), r })).filter((x) => x.s).sort((a, b) => a.r - b.r);
  const repo = repoInfo();

  el.innerHTML = html`
    <div class="game-head">
      ${img(g.icon, 'gicon xl', g.name)}
      <div class="grow">
        <div class="eyebrow" id="g-eyebrow">${isMine ? 'My game' : (g.g2 || g.g1 || 'Roblox game')}</div>
        <h1 class="h1" style="font-size:clamp(28px,4vw,42px)">${g.name}</h1>
        <div class="row wrap-ok muted" style="margin-top:10px;font-size:14px;flex-wrap:wrap">
          <span>by <b style="color:var(--text)">${g.creator?.name || 'unknown'}</b>${g.creator?.verified ? html` <span class="accent" title="Verified" style="display:inline-flex;vertical-align:-2px">${icon('check', 'width="14" height="14"')}</span>` : ''}</span>
          ${[...new Set([g.g1, g.g2])].filter((x) => x && (isMine || x !== (g.g2 || g.g1))).map((x) => html`<span class="pill">${x}</span>`)}
          ${ranks.slice(0, 2).map((x) => html`<span class="pill accent">#${x.r} ${x.s.name}</span>`)}
        </div>
        <div class="row wrap-ok" style="margin-top:16px;flex-wrap:wrap">
          <a class="btn primary" href="${gameUrl(g)}" target="_blank" rel="noopener">Open on Roblox ${icon('ext')}</a>
          <span class="row" id="g-mine" style="gap:8px">${mineButtons(g, isMine)}</span>
          <a class="btn ghost" href="#/doctor?id=${g.id}">${icon('doctor')} Game Doctor</a>
          <a class="btn ghost" href="#/fpt?id=${g.id}">${icon('eye')} Front Page Test</a>
        </div>
      </div>
    </div>

    <div class="stats" style="margin-top:28px">
      ${statBox(html`<i class="dot live"></i> Playing now`, html`<span id="playing">${int(g.playing)}</span>`, g.peak7 ? `${sparkDays(g) ? `${sparkDays(g)}-day peak` : 'Peak since tracking began'} ${short(g.peak7)}` : html`<span id="refreshed">refreshes every minute</span>`)}
      ${statBox('24 hours', g.g24 != null ? html`<span class="${g.g24 >= 0 ? 'up' : 'down'}">${growth(g.g24)}</span>` : html`<span class="faint">—</span>`, g.g24 != null ? 'players vs yesterday' : 'needs a day of history')}
      ${statBox('7 days', g.g7 != null ? html`<span class="${g.g7 >= 0 ? 'up' : 'down'}">${growth(g.g7)}</span>` : html`<span class="faint">—</span>`, g.g7 == null ? 'needs a week of history' : g.g7d < 7 ? `over ${g.g7d} days so far` : 'players vs last week')}
      ${statBox('Visits', short(g.visits), int(g.visits))}
      ${statBox('Favorites', short(g.favs), g.visits ? pct(g.favs / g.visits, 2) + ' of visits' : '')}
      ${statBox('Likes', lr == null ? '—' : pct(lr), `${short(g.up)} up · ${short(g.down)} down`)}
    </div>

    <div class="grid game-grid" style="margin-top:20px">
      <div class="card">
        <div class="spread" style="margin-bottom:12px;flex-wrap:wrap"><div class="card-title" style="margin:0">Players over time</div>
          <div class="seg" id="range"><button data-r="h" class="on">Hourly</button><button data-r="d">Daily</button><button data-r="local">This browser</button></div></div>
        <div id="chart">${loading()}</div>
        <div id="track-note"></div>
      </div>
      <div class="card">
        <div class="card-title">Earnings estimate</div>
        <div class="stat-value" style="font-size:34px">${usd(e.usdMonth)}<span class="muted" style="font-size:16px;font-weight:600"> / month</span></div>
        <div class="muted" style="font-size:14px;margin-top:2px">A guess: likely somewhere from ${usd(e.low)} to ${usd(e.high)}</div>
        <div class="divider"></div>
        <div class="kv"><span>Robux per day</span><b>${robux(e.robuxDay)}</b></div>
        <div class="kv"><span>Based on</span><b>${short(e.players)} ${e.basis}</b></div>
        <div class="kv"><span>Rate</span><b>R$ ${rateText(e.rate)} / player-hour</b></div>
        <p class="hint">Roblox doesn't publish earnings. ${e.topEarner
          ? `It's on Roblox's Top Earning chart, so it gets ${TOP_MULT} times the typical R$ ${rateText(e.base)} per player-hour. Roblox's yearly totals only add up if the biggest sellers make several times what most games do.`
          : `R$ ${rateText(e.base)} per player-hour is about the middle of what developers have shared about their own games: around R$ ${rateText(e.lowRate)} if a game barely sells anything, R$ ${rateText(e.highRate)} or more if it sells well.`}
          ${e.averaged ? '' : ' It hasn\'t been tracked for a day yet, and players go up and down over a day, so this can be well off.'}
          <a class="accent" href="#/settings">Change the rate</a>.</p>
      </div>
    </div>

    <div class="grid g2" style="margin-top:20px">
      <div class="card">
        <div class="card-title">Details</div>
        <div class="kv"><span>Server size</span><b>${g.maxPlayers ?? '—'} players</b></div>
        <div class="kv"><span>Created</span><b>${g.created ? dateShort(g.created) + ', ' + new Date(g.created).getFullYear() : '—'} (${age(g.created)})</b></div>
        <div class="kv"><span>Last updated</span><b>${ago(g.updated)}</b></div>
        <div class="kv"><span>Price</span><b>${g.price ? robux(g.price) : 'Free'}</b></div>
        <div class="kv"><span>Badges</span><b id="badges">…</b></div>
        <div class="kv"><span>Universe ID</span><b class="mono">${g.id}</b></div>
        <div class="kv"><span>Place ID</span><b class="mono">${g.place}</b></div>
        ${ranks.length ? html`<div class="divider"></div><div class="card-title">On the charts</div><div class="row wrap-ok" style="flex-wrap:wrap">${ranks.map((x) => html`<a class="pill" href="#/charts/${x.s.id}">#${x.r} ${x.s.name}</a>`)}</div>` : ''}
      </div>
      <div class="card">
        <div class="card-title">Game passes</div>
        <div id="passes">${loading()}</div>
      </div>
    </div>

    <div class="card" style="margin-top:20px">
      <div class="card-title">Thumbnails</div>
      <div class="thumbs" id="thumbs">${loading()}</div>
    </div>

    ${g.desc ? html`<div class="card" style="margin-top:20px"><div class="card-title">Description</div><div class="desc">${g.desc}</div></div>` : ''}`.s;

  // ---- chart ----
  let chartCleanup = null;
  const hist = await getHistory(id);
  const chartEl = el.querySelector('#chart');
  const drawChart = (r) => {
    chartCleanup?.();
    let pts = [];
    if (r === 'h') pts = seriesPoints(hist?.h, 'h');
    else if (r === 'd') pts = seriesPoints(hist?.d, 'd');
    else pts = getSamples(id);
    if (r !== 'local' && pts.length < 2) {
      const local = getSamples(id);
      chartEl.innerHTML = html`<div class="empty chart-empty">${hist ? 'Not enough history yet. GitHub adds a point every hour.' : 'GitHub is not collecting hourly history for this game.'}
        ${local.length >= 2 ? html`<div style="margin-top:10px"><button class="btn sm" data-r2="local">Show what this browser saw (${local.length} points)</button></div>` : ''}</div>`.s;
      return;
    }
    if (r === 'local' && pts.length < 2) {
      chartEl.innerHTML = html`<div class="empty chart-empty">This browser has only seen it once. Keep this page open and it adds a point every 5 minutes.</div>`.s;
      return;
    }
    chartCleanup = lineChart(chartEl, pts, { height: 240, step: r === 'd' ? 'd' : 'h' });
  };
  drawChart(hist?.h ? 'h' : 'local');
  el.querySelectorAll('#range button').forEach((b) => b.classList.toggle('on', b.dataset.r === (hist?.h ? 'h' : 'local')));
  on(el, 'click', '#range button, [data-r2]', (ev, b) => {
    const r = b.dataset.r || b.dataset.r2;
    el.querySelectorAll('#range button').forEach((x) => x.classList.toggle('on', x.dataset.r === r));
    drawChart(r);
  });

  if (!hist && latest?.source === 'github') {
    const snippet = `"${g.id}"`;
    el.querySelector('#track-note').innerHTML = html`<div style="margin-top:14px">${notice(html`<b>Want hourly history for this game?</b> Add <code class="mono">${snippet}</code> to the <code class="mono">games</code> list in <code class="mono">config/tracked.json</code>${repo ? html` (<a class="accent" href="${repo.url}/edit/main/config/tracked.json" target="_blank" rel="noopener">edit it on GitHub</a>)` : ''}. Until then this page records players while it's open.`)}
      <button class="btn sm ghost" style="margin-top:8px" data-act="copy-id">${icon('copy')} Copy ID</button></div>`.s;
  }

  // ---- live refresh ----
  // One small request a minute, and none while the tab is hidden.
  const timer = setInterval(async () => {
    if (!el.isConnected) { clearInterval(timer); return; } // left the page after a "Try again"
    if (document.hidden) return;
    try {
      const [fresh] = await getGames([id]);
      if (!fresh || fresh.playing == null) return;
      el.querySelector('#playing').textContent = int(fresh.playing);
      addSample(id, fresh.playing);
      const r = el.querySelector('#refreshed');
      if (r) r.textContent = 'updated ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch { /* keep the old number */ }
  }, 60000);

  // ---- extras ----
  getBadgeCount(id).then((n) => { el.querySelector('#badges').textContent = n >= 300 ? '300+' : n; }).catch(() => { el.querySelector('#badges').textContent = '—'; });
  getPasses(id).then((ps) => {
    const box = el.querySelector('#passes');
    const sale = ps.filter((p) => p.forSale && p.price);
    if (!sale.length) { box.innerHTML = html`<p class="muted" style="margin:0">No game passes for sale. Most top games sell 3 to 8 passes (2x speed, VIP, extra storage).</p>`.s; return; }
    const prices = sale.map((p) => p.price).sort((a, b) => a - b);
    box.innerHTML = html`<div class="muted" style="font-size:13px;margin-bottom:8px">${sale.length} for sale · R$ ${prices[0]} to R$ ${prices[prices.length - 1]}</div>
      ${sale.slice(0, 12).map((p) => html`<div class="kv"><span>${p.name}</span><b>R$ ${int(p.price)}</b></div>`)}`.s;
  }).catch(() => { el.querySelector('#passes').innerHTML = '<p class="muted" style="margin:0">Could not load game passes.</p>'; });
  getThumbs(id).then((ts) => {
    el.querySelector('#thumbs').innerHTML = ts.length ? html`${ts.map((t) => html`<a href="${t}" target="_blank" rel="noopener"><img src="${t}" alt="" loading="lazy"></a>`)}`.s : '<p class="muted" style="margin:0">No thumbnails.</p>';
  }).catch(() => { el.querySelector('#thumbs').innerHTML = '<p class="muted" style="margin:0">Could not load thumbnails.</p>'; });

  // ---- actions ----
  on(el, 'click', '[data-act]', async (ev, b) => {
    const act = b.dataset.act;
    // Adding or removing stays on this page and can be undone, so a misclick costs nothing.
    const paintMine = () => {
      el.querySelector('#g-mine').innerHTML = mineButtons(g, isMine).s;
      el.querySelector('#g-eyebrow').textContent = isMine ? 'My game' : (g.g2 || g.g1 || 'Roblox game');
    };
    if (act === 'add') {
      addMine(g);
      isMine = true;
      paintMine();
      toast(`Added ${g.name} to My Games`, { action: { label: 'Undo', fn: () => { removeMine(g.id); isMine = false; if (el.isConnected) paintMine(); } } });
    } else if (act === 'remove') {
      const gone = removeMine(g.id);
      isMine = false;
      paintMine();
      if (gone) toast(`Removed ${g.name} from My Games`, { action: { label: 'Undo', fn: () => { restoreMine(gone); isMine = true; if (el.isConnected) paintMine(); } } });
    } else if (act === 'copy-id') {
      await copyText(String(g.id));
      toast('Copied');
    }
  });

  if (isMine) refreshMine(g);

  return () => { clearInterval(timer); chartCleanup?.(); };
}

function mineButtons(g, mine) {
  return mine
    ? html`<a class="btn" href="${dashboardUrl(g)}" target="_blank" rel="noopener">Creator Dashboard ${icon('ext')}</a>
        <button class="btn ghost" data-act="remove">Remove from my games</button>`
    : html`<button class="btn" data-act="add">${icon('plus')} Add to my games</button>`;
}
