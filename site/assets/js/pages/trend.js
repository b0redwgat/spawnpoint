import { html, on } from '../lib/util.js';
import { short, pct, growth, usd, age, likeRatio, daysSince } from '../lib/format.js';
import { loadLatest } from '../lib/data.js';
import { findTrend, roomLabel } from '../lib/trends.js';
import { estimate } from '../lib/earnings.js';
import { search, getGames, getIcons } from '../lib/roblox.js';
import { icon, img, loading, empty, statBox, growthPill } from '../lib/ui.js';

const WEEKS = 12;

/**
 * The charts only hold the games that already made it. Roblox search finds the
 * fresh copies still climbing, and their created dates show when studios piled in.
 */
async function madeWhen(box, t) {
  const stem = t.key.slice(2);
  const queries = [t.label, t.alias ? `${t.label} ${t.alias}` : null].filter(Boolean);
  const results = (await Promise.all(queries.map((q) => search(q, { pages: 3 }).catch(() => null))));
  if (results.every((r) => r == null)) { box.innerHTML = html`<p class="muted" style="margin:0">Roblox search did not answer, so this only covers the charts. Reload to try again.</p>`.s; return; }
  const known = new Set(t.games.map((g) => g.id));
  // Whole words only: "cat" shouldn't count "Catalog Avatar Creator".
  const word = new RegExp(`\\b${stem}(s|es)?\\b`);
  const named = (s) => word.test((s || '').toLowerCase().replace(/['’]/g, ''));
  const ids = [...new Set(results.flat().filter((r) => r && named(r.name)).map((r) => r.id))].filter((id) => !known.has(id)).slice(0, 200);
  const details = ids.length ? await getGames(ids).catch(() => []) : [];
  const found = details
    .filter((d) => d.created && named(d.name))
    .map((d) => ({ id: d.id, name: d.name, creator: d.creator?.name, playing: d.playing || 0, created: d.created }));
  if (!box.isConnected) return;

  const all = [...t.games.map((g) => ({ g, src: 'c' })), ...found.map((g) => ({ g, src: 'f' }))];
  const weeks = Array.from({ length: WEEKS }, () => ({ c: 0, f: 0 }));
  for (const { g, src } of all) {
    const d = daysSince(g.created);
    if (d == null || d < 0) continue;
    const w = Math.floor(d / 7);
    if (w < WEEKS) weeks[WEEKS - 1 - w][src]++;
  }
  const max = Math.max(1, ...weeks.map((w) => w.c + w.f));
  const top = t.games[0];
  const topAgo = Math.floor((daysSince(top.created) ?? 9999) / 7);
  const topCol = topAgo < WEEKS ? WEEKS - 1 - topAgo : -1;
  const inDays = (n) => all.filter(({ g }) => (daysSince(g.created) ?? 9999) <= n).length;
  const fresh = [...found].sort((a, b) => new Date(b.created) - new Date(a.created)).slice(0, 10);
  const icons = fresh.length ? await getIcons(fresh.map((g) => g.id)).catch(() => new Map()) : new Map();
  if (!box.isConnected) return;

  box.innerHTML = html`
    <div class="wave-nums" style="margin:0 0 18px">
      <div><b>${inDays(7)}</b><span>made in 7 days</span></div>
      <div><b>${inDays(30)}</b><span>made in 30 days</span></div>
      <div><b>${found.length}</b><span>found off the charts</span></div>
    </div>
    <div class="weeks">${weeks.map((w, i) => {
      const ago = WEEKS - 1 - i;
      const when = ago === 0 ? 'This week' : ago === 1 ? 'Last week' : `${ago} weeks ago`;
      return html`<div class="wk" title="${`${when}: ${w.c} on the charts, ${w.f} found by search`}">
        <span class="wk-n">${w.c + w.f || ''}</span>
        ${w.f ? html`<i class="f" style="height:${(w.f / max) * 80}%"></i>` : ''}
        ${w.c ? html`<i class="c" style="height:${(w.c / max) * 80}%"></i>` : ''}
      </div>`;
    })}</div>
    ${topCol >= 0 ? html`<div class="wk-marks">${weeks.map((_, i) => html`<span>${i === topCol ? html`<b title="${`${top.name} came out ${topAgo === 0 ? 'this week' : topAgo === 1 ? 'last week' : `${topAgo} weeks ago`}`}">▲</b>` : ''}</span>`)}</div>` : ''}
    <div class="wk-axis"><span>${WEEKS - 1} weeks ago</span><span>This week</span></div>
    <div class="wk-legend" style="margin-top:12px"><span><i class="c"></i>On the charts</span><span><i class="f"></i>Found by search</span>${topCol >= 0 ? html`<span><b class="accent" style="font-size:10px;margin-right:6px">▲</b>${top.name} came out (biggest game here)</span>` : ''}</div>
    ${fresh.length ? html`<div class="divider"></div>
      <div class="card-title">Newest ones off the charts</div>
      <div class="table-wrap"><table class="t">
        <thead><tr><th>Game</th><th class="r">Playing</th><th class="r">Made</th></tr></thead>
        <tbody>${fresh.map((g) => html`<tr class="click" data-id="${g.id}">
          <td><div class="row">${img(icons.get(g.id))}<div style="min-width:0"><span class="gname">${g.name}</span><span class="gsub">${g.creator || ''}</span></div></div></td>
          <td class="r num"><b>${short(g.playing)}</b></td>
          <td class="r muted">${age(g.created)}</td></tr>`)}</tbody></table></div>` : ''}`.s;
}

function verdict(t) {
  const rl = roomLabel(t);
  const lines = [rl.why];
  if (t.topShare > 0.6) lines.push(`${t.games[0].name} has ${pct(t.topShare)} of the players here.`);
  else lines.push(`The biggest game has ${pct(t.topShare)} of the players, the rest are spread out.`);
  if (t.newShare > 0.3) lines.push(`${pct(t.newShare)} of players are in games under 4 months old.`);
  else if (t.newShare < 0.08) lines.push(`Only ${pct(t.newShare)} of players are in games under 4 months old. New games aren't getting much here.`);
  const span = t.growthBasis >= 7 ? 'this week' : `over the last ${t.growthBasis} day${t.growthBasis === 1 ? '' : 's'}`;
  if (t.growth != null) lines.push(t.growth > 0.05 ? `Players are up ${growth(t.growth)} ${span}.` : t.growth < -0.05 ? `Players are down ${growth(t.growth)} ${span}.` : `Players are flat ${span}.`);
  return { room: rl.text, lines };
}

export async function render(el, parts) {
  const key = parts[0];
  el.innerHTML = loading('Loading trend…').s;
  let latest;
  try { latest = await loadLatest(); } catch (e) { el.innerHTML = empty('Could not load Roblox data', e.message).s; return; }
  const t = findTrend(latest, key);
  if (!t) { el.innerHTML = empty('Trend not found', 'It may have dropped off the charts since you opened it.', html`<a class="btn" href="#/find">Back to Trend Finder</a>`).s; return; }
  const rl = roomLabel(t);
  const v = verdict(t);
  const earn = t.games.reduce((a, g) => a + estimate(g).usdMonth, 0);
  const g7 = t.games.some((g) => g.g7 != null);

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
      ${statBox('New rivals', html`<span class="${rl.cls}">${t.fresh}</span>`, `${rl.text} · studios with a 1K+ game under 2 months old`, 'target')}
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
    ${t.kind === 'keyword' ? html`<div class="section">
      <div class="section-head"><div><h2 class="h2">When these games were made</h2><p>Games on the charts plus the ones Roblox search finds for “${t.label}”. A jump in the last week or two means studios are piling in.</p></div></div>
      <div class="card" id="made">${loading(`Searching Roblox for more “${t.label}” games…`)}</div>
    </div>` : ''}
    <div class="section">
      <div class="section-head"><h2 class="h2">Games on the charts</h2></div>
      <div class="card flush"><div class="table-wrap"><table class="t">
        <thead><tr><th>#</th><th>Game</th><th class="r">Playing</th>${g7 ? html`<th class="r">7 days</th>` : ''}<th class="r hide-sm">Likes</th><th class="r">Made</th><th class="r hide-sm">Est. / month</th></tr></thead>
        <tbody>${t.games.map((g, i) => { const e = estimate(g); const lr = likeRatio(g); return html`<tr class="click" data-id="${g.id}">
          <td class="rank">${i + 1}</td>
          <td><div class="row">${img(g.icon)}<div style="min-width:0"><span class="gname">${g.name}</span><span class="gsub">${g.creator?.name || ''}</span></div></div></td>
          <td class="r num"><b>${short(g.playing)}</b></td>
          ${g7 ? html`<td class="r">${g.g7 != null ? growthPill(g.g7) : html`<span class="faint">—</span>`}</td>` : ''}
          <td class="r num hide-sm">${lr == null ? '—' : pct(lr)}</td>
          <td class="r muted">${age(g.created)}</td>
          <td class="r num hide-sm">${usd(e.usdMonth)}</td></tr>`; })}</tbody></table></div></div>
    </div>`.s;
  on(el, 'click', 'tr[data-id]', (e, tr) => { location.hash = `#/game/${tr.dataset.id}`; });
  const made = el.querySelector('#made');
  if (made) madeWhen(made, t).catch((e) => { made.innerHTML = html`<p class="muted" style="margin:0">Could not search Roblox: ${e.message}</p>`.s; });
}
