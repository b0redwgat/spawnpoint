import { html, raw } from '../lib/util.js';
import { short, growth, pct, likeRatio } from '../lib/format.js';
import { loadLatest, sortGames, onStatus } from '../lib/data.js';
import { allTrends, sortTrends, roomLabel } from '../lib/trends.js';
import { icon, img, gameTile, loading, dataBadge, growthPill, roomMeter } from '../lib/ui.js';
import { getObj } from '../lib/store.js';
import { sparkline } from '../lib/charts.js';

const STEPS = [
  { n: '01', title: 'Find a trend', text: 'See which game types are blowing up and which still have room.', href: '#/find', go: 'Open Trend Finder' },
  { n: '02', title: 'Build the game', text: 'Pick a trend and get a full plan with build steps and scripts.', href: '#/make', go: 'Open Game Builder' },
  { n: '03', title: 'Make the icon', text: 'Make an icon or thumbnail with AI, then test it on the front page.', href: '#/icons', go: 'Open Icon Maker' },
  { n: '04', title: "Fix what's wrong", text: 'Game Doctor compares your game with rivals and finds the one fix.', href: '#/doctor', go: 'Open Game Doctor' },
];

function fpTile(g, mine) {
  if (mine) {
    return html`<div class="fpt-tile mine-hero"><div class="fpt-img">${mine.icon ? img(mine.icon, '', mine.name) : html`<div class="you-ph">YOU</div>`}</div>
      <div class="n">${mine.name || 'Your game'}</div><div class="m"><span>${mine.playing != null ? short(mine.playing) + ' playing' : 'Your spot'}</span></div></div>`;
  }
  const lr = likeRatio(g);
  return html`<a class="fpt-tile" href="#/game/${g.id}"><div class="fpt-img">${img(g.icon, '', g.name)}</div>
    <div class="n">${g.name}</div><div class="m"><span>👍 ${lr == null ? '—' : pct(lr)}</span><span>${short(g.playing)}</span></div></a>`;
}

export async function render(el) {
  const mine = getObj('mygame', null);
  el.innerHTML = html`
    <section class="hero">
      <div>
        <div class="eyebrow">My Roblox dev toolkit</div>
        <h1 class="h1">Get more players on your Roblox game.</h1>
        <p class="lede">Find what's blowing up, plan the build, make an icon that stands out, and fix whatever is holding your game back. No accounts, no credits, no limits.</p>
        <div class="hero-actions">
          <a class="btn primary lg" href="#/find">Find a trend ${icon('arrow')}</a>
          <a class="btn lg" href="${mine ? '#/mygame' : '#/doctor'}">${mine ? 'Open my game' : 'Check my game'}</a>
        </div>
        <div class="hero-note" id="data-note">${loading('Loading Roblox charts…')}</div>
      </div>
      <div class="fp-frame" aria-label="Roblox front page preview">
        <div class="fp-bar"><span>ROBLOX</span><span style="opacity:.6">Charts</span><span style="opacity:.6">Marketplace</span><span class="fp-search"></span></div>
        <div class="fp-row-title">Recommended For You</div>
        <div class="fpt-row hero-row" id="fp-rec">${Array.from({ length: 4 }, () => html`<div class="fpt-tile"><div class="fpt-img skel"></div><div class="n skel" style="height:12px;margin-top:8px"></div></div>`)}</div>
        <div class="fp-row-title" style="margin-top:16px">Up-and-Coming</div>
        <div class="fpt-row hero-row" id="fp-up">${Array.from({ length: 4 }, () => html`<div class="fpt-tile"><div class="fpt-img skel"></div><div class="n skel" style="height:12px;margin-top:8px"></div></div>`)}</div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><div><div class="eyebrow">What you get</div><h2 class="h2">From idea to players, in one place.</h2></div></div>
      <div class="steps">${STEPS.map((s) => html`<a class="step" href="${s.href}"><span class="n">${s.n}</span><h3>${s.title}</h3><p>${s.text}</p><span class="go">${s.go} ${icon('arrow', 'width="14" height="14"')}</span></a>`)}</div>
    </section>

    <section class="section">
      <div class="grid g2" style="gap:20px">
        <div>
          <div class="section-head"><div><h2 class="h2">Blowing up right now</h2><p id="movers-sub">Games gaining the most players.</p></div><a class="link-more" href="#/charts">See all charts →</a></div>
          <div class="card tight" id="movers">${loading()}</div>
        </div>
        <div>
          <div class="section-head"><div><h2 class="h2">Hot game types</h2><p>Trends with the most momentum.</p></div><a class="link-more" href="#/find">Trend Finder →</a></div>
          <div class="card tight" id="hot">${loading()}</div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><div><h2 class="h2">Up-and-Coming</h2><p>New games Roblox is pushing right now.</p></div><a class="link-more" href="#/charts/up-and-coming">See the chart →</a></div>
      <div class="tiles six" id="upcoming">${loading()}</div>
    </section>

    <section class="section">
      <div class="card cta-card">
        <div>
          <div class="eyebrow">Start with step 3</div>
          <h2 class="h2">Will your icon get the click?</h2>
          <p class="muted" style="margin:8px 0 0;max-width:560px">Drop your icon into a row with today's top Roblox games and see if it stands out before you upload it.</p>
        </div>
        <a class="btn primary lg" href="#/fpt">Open the Front Page Test ${icon('arrow')}</a>
      </div>
    </section>`;

  const note = el.querySelector('#data-note');
  const off = onStatus((s) => { const t = note.querySelector('.loading-text'); if (t && s) t.textContent = s; });

  let latest;
  try {
    latest = await loadLatest();
  } catch (e) {
    off();
    note.innerHTML = html`<span class="down">Could not load Roblox data: ${e.message}</span>`;
    return off;
  }
  off();
  note.innerHTML = html`${dataBadge(latest)} <span>${short(latest.games.length)} games watched</span>`;

  const top = sortGames(latest, 'top-playing-now');
  const up = sortGames(latest, 'up-and-coming');
  const rec = top.length ? top : latest.games;
  const recRow = [rec[0], rec[1], null, rec[2]].map((g, i) => (i === 2 ? fpTile(null, mine || {}) : g ? fpTile(g) : ''));
  el.querySelector('#fp-rec').innerHTML = html`${recRow}`;
  el.querySelector('#fp-up').innerHTML = html`${(up.length ? up : latest.games.slice(10)).slice(0, 4).map((g) => fpTile(g))}`;

  // Movers: by 24h growth when GitHub has history, otherwise the Up-and-Coming chart.
  const withG = latest.games.filter((g) => g.g24 != null && g.playing >= 300);
  let movers;
  if (withG.length >= 8) {
    movers = withG.sort((a, b) => b.playing * b.g24 / (1 + b.g24) - a.playing * a.g24 / (1 + a.g24)).slice(0, 8);
    el.querySelector('#movers-sub').textContent = 'Biggest player gains in the last 24 hours.';
  } else {
    movers = (up.length ? up : latest.games).slice(0, 8);
    el.querySelector('#movers-sub').textContent = 'Roblox\'s Up-and-Coming chart. Growth shows once GitHub has a day of history.';
  }
  el.querySelector('#movers').innerHTML = html`${movers.map((g, i) => html`<a class="mover" href="#/game/${g.id}">
      <span class="faint mono" style="width:18px;font-size:12px">${i + 1}</span>${img(g.icon)}
      <span class="grow"><b>${g.name}</b><span>${short(g.playing)} playing</span></span>
      <span class="hide-sm">${raw(sparkline(g.spark, { w: 70, h: 24 }))}</span>
      ${g.g24 != null ? html`<span class="delta ${g.g24 >= 0 ? 'up' : 'down'}">${growth(g.g24)}</span>` : growthPill(null)}
    </a>`)}`;

  const tr = allTrends(latest);
  const hot = sortTrends(tr.keywords, 'fastest').slice(0, 7);
  el.querySelector('#hot').innerHTML = hot.length ? html`${hot.map((t) => html`<a class="mover" href="#/trend/${encodeURIComponent(t.key)}">
      <span class="trend-icons">${t.games.slice(0, 3).map((g) => img(g.icon))}</span>
      <span class="grow"><b>${t.label}</b><span>${t.count} games · ${short(t.playing)} playing</span></span>
      ${t.growth != null ? growthPill(t.growth) : roomMeter(t, roomLabel(t.room))}
    </a>`)}` : html`<p class="muted" style="padding:12px">Not enough games yet to spot trends.</p>`;

  el.querySelector('#upcoming').innerHTML = html`${(up.length ? up : latest.games).slice(0, 12).map((g) => gameTile(g))}`;
  return null;
}
