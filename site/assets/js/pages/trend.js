import { html, on } from '../lib/util.js';
import { short, pct, growth, usd, age, likeRatio } from '../lib/format.js';
import { loadLatest } from '../lib/data.js';
import { findTrend, roomLabel } from '../lib/trends.js';
import { estimate } from '../lib/earnings.js';
import { icon, img, loading, empty, statBox, growthPill } from '../lib/ui.js';

function verdict(t) {
  const room = roomLabel(t.room).text;
  const lines = [];
  if (t.topShare > 0.6) lines.push(`${t.games[0].name} has ${pct(t.topShare)} of all players here, so you'd be competing with one giant. Make yours clearly different, not a copy.`);
  else lines.push(`Players are spread out: the biggest game has ${pct(t.topShare)} of them, so a good new game can take a share.`);
  if (t.newShare > 0.3) lines.push(`${pct(t.newShare)} of players are in games less than 4 months old. New games are winning here.`);
  else if (t.newShare < 0.08) lines.push(`Almost all players are in older games (${pct(t.newShare)} in new ones). Hard to break in without a strong twist.`);
  if (t.growth != null) lines.push(t.growth > 0.05 ? `Players are up ${growth(t.growth)} this week. It's growing.` : t.growth < -0.05 ? `Players are down ${growth(t.growth)} this week. It may be cooling off.` : 'Players are flat this week.');
  if (t.likes != null) lines.push(`Typical like ratio is ${pct(t.likes)}${t.likes < 0.75 ? ', which is low. Players want a better version.' : '.'}`);
  return { room, lines };
}

export async function render(el, parts) {
  const key = parts[0];
  el.innerHTML = loading('Loading trend…').s;
  let latest;
  try { latest = await loadLatest(); } catch (e) { el.innerHTML = empty('Could not load Roblox data', e.message).s; return; }
  const t = findTrend(latest, key);
  if (!t) { el.innerHTML = empty('Trend not found', 'It may have dropped off the charts since you opened it.', html`<a class="btn" href="#/find">Back to Trend Finder</a>`).s; return; }
  const rl = roomLabel(t.room);
  const v = verdict(t);
  const earn = t.games.reduce((a, g) => a + estimate(g).usdMonth, 0);

  el.innerHTML = html`
    <a class="btn ghost sm" href="#/find" style="margin:-8px 0 14px -10px">${icon('back')} Trend Finder</a>
    <div class="spread wrap-ok" style="align-items:flex-end;margin-bottom:28px;flex-wrap:wrap">
      <div>
        <div class="eyebrow">${t.kind === 'genre' ? 'Genre' : 'Game type'}</div>
        <h1 class="h1">${t.label}${t.alias ? html` <span class="faint">/ ${t.alias}</span>` : ''}</h1>
        <p class="lede">${t.count} games from ${t.creators} studios, ${short(t.playing)} people playing right now.</p>
      </div>
      <div class="row wrap-ok">
        <a class="btn primary lg" href="#/make?trend=${encodeURIComponent(t.key)}">${icon('build')} Make a game like this</a>
        <a class="btn lg" href="#/icons?idea=${encodeURIComponent(t.label + ' game')}">${icon('image')} Make an icon</a>
      </div>
    </div>
    <div class="stats">
      ${statBox('Playing now', short(t.playing), `${t.breadth} games over 1K`, 'users')}
      ${statBox('This week', t.growth != null ? html`<span class="${t.growth >= 0 ? 'up' : 'down'}">${growth(t.growth)}</span>` : html`<span class="faint">—</span>`, t.growth != null ? (t.growthBasis < 7 ? `over ${t.growthBasis} days so far` : 'vs 7 days ago') : 'needs a week of history', 'trend')}
      ${statBox('Room to join', html`<span class="${rl.cls}">${t.room}</span>`, rl.text, 'target')}
      ${statBox('Top game share', pct(t.topShare), t.games[0].name, 'star')}
      ${statBox('In new games', pct(t.newShare), 'under 4 months old', 'spark')}
      ${statBox('Earnings (all games)', usd(earn) + '/mo', 'rough estimate', 'coin')}
    </div>
    <div class="grid g2 section" style="margin-top:20px">
      <div class="card"><div class="card-title">What this means</div>
        <h3 class="h3 ${rl.cls}" style="margin-bottom:10px">${v.room}</h3>
        <ul style="margin:0;padding-left:18px;color:var(--muted)">${v.lines.map((l) => html`<li style="margin:6px 0">${l}</li>`)}</ul>
      </div>
      <div class="card"><div class="card-title">What winning games look like</div>
        <div class="stats" style="border:0;background:none;gap:12px">
          ${statBox('Like ratio', t.likes != null ? pct(t.likes) : '—', 'median')}
          ${statBox('Server size', t.server ?? '—', 'median max players')}
          ${statBox('Game age', t.ageDays != null ? age(new Date(Date.now() - t.ageDays * 86400000)) : '—', 'median')}
        </div>
      </div>
    </div>
    <div class="section">
      <div class="section-head"><h2 class="h2">Games in this trend</h2></div>
      <div class="card flush"><div class="table-wrap"><table class="t">
        <thead><tr><th>#</th><th>Game</th><th class="r">Playing</th><th class="r">7 days</th><th class="r hide-sm">Likes</th><th class="r hide-sm">Age</th><th class="r">Est. / month</th></tr></thead>
        <tbody>${t.games.map((g, i) => { const e = estimate(g); const lr = likeRatio(g); return html`<tr class="click" data-id="${g.id}">
          <td class="rank">${i + 1}</td>
          <td><div class="row">${img(g.icon)}<div style="min-width:0"><span class="gname">${g.name}</span><span class="gsub">${g.creator?.name || ''}</span></div></div></td>
          <td class="r num"><b>${short(g.playing)}</b></td>
          <td class="r">${growthPill(g.g7)}</td>
          <td class="r num hide-sm">${lr == null ? '—' : pct(lr)}</td>
          <td class="r hide-sm muted">${age(g.created)}</td>
          <td class="r num">${usd(e.usdMonth)}</td></tr>`; })}</tbody></table></div></div>
    </div>`.s;
  on(el, 'click', 'tr[data-id]', (e, tr) => { location.hash = `#/game/${tr.dataset.id}`; });
}
