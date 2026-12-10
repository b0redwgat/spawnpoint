import { html, raw, on } from '../lib/util.js';
import { short, age, ago, growth } from '../lib/format.js';
import { loadLatest, onStatus } from '../lib/data.js';
import { breakouts, sortBreakouts, defaultBreakoutSort, BREAKOUT_SORTS, allWaves, historyHours } from '../lib/breakouts.js';
import { BUILD_TIMES, buildDays, buildLabel, daysText } from '../lib/copies.js';
import { setSettings } from '../lib/store.js';
import { clean } from '../lib/names.js';
import { sparkline } from '../lib/charts.js';
import { img, loading, pageHead, dataBadge, growthPill, notice, empty } from '../lib/ui.js';

const AGES = [[7, '1 week'], [14, '2 weeks'], [30, '1 month'], [60, '2 months']];
const PAGE = 60;
const BADGE_SORTS = ['up-and-coming', 'top-trending'];

/** One copycat wave as a card. Shared with the home page. */
export function waveCard(w) {
  const best = w.copies[0];
  const [tpl, alt] = w.templates;
  const st = w.stage;
  const n = w.newest;
  // The reason in plain view, with the copy it's based on so it can be checked.
  const why = st.gap != null && n
    ? html`Newest copy with 10K+: <b>${clean(n.g.name) || n.g.name}</b>, out ${daysText(n.days)} with ${short(n.g.playing)} playing. With a ${buildLabel(st.build)} build you'd come out ${st.gap} days after it.`
    : st.why;
  return html`<a class="card wave" href="#/game/${w.hit.id}">
    <div class="wave-top"><span class="pill ${st.cls}">${st.text}</span></div>
    <div class="wave-why">${why}</div>
    <div class="wave-tpl" title="${`What the copies kept. The blank is the part they swapped.${alt ? ` Some swapped another part: ${alt}` : ''}`}">${tpl || `“${clean(w.hit.name)}”`}</div>
    <div class="wave-hit">${img(w.hit.icon)}
      <div style="min-width:0"><span class="wave-lbl" title="The oldest game in this group with 1K+ playing. The idea can be older under a different name.">Oldest one we can see</span><span class="gname">${w.hit.name}</span>
        <span class="gsub">${short(w.hit.playing)} playing · ${w.late ? 'old place, new players' : `${age(w.hit.created)} old`}${w.hit.g7 != null && w.hit.g7d >= 2 ? ` · ${growth(w.hit.g7)} ${w.hit.g7d >= 7 ? 'this week' : `in ${w.hit.g7d} days`}` : ''}</span></div></div>
    <div class="wave-nums">
      <div><b>${w.copies.length}</b><span>${w.copies.length === 1 ? 'copy' : 'copies'}</span></div>
      <div><b>${w.big}</b><span>with 10K+ playing</span></div>
      <div><b>${w.newest ? `${Math.floor(w.newest.days)}d` : '—'}</b><span>since the newest 10K+ copy</span></div>
    </div>
    <div class="wave-foot"><span class="trend-icons">${w.copies.slice(0, 4).map((g) => img(g.icon))}</span>
      <span class="wave-best">Biggest copy: <b>${best.name}</b> · ${short(best.playing)}</span></div>
  </a>`;
}

/** "copy of X" tag for a list row. */
export function copyTag(copy) {
  if (!copy) return '';
  const name = clean(copy.name) || copy.name;
  return html` <span class="tag warn" title="${`Same name as ${name} with one part swapped, and the same Roblox genre and subgenre. ${name} came out first and has ${short(copy.playing)} playing.`}">copy of ${name.length > 26 ? name.slice(0, 25) + '…' : name}</span>`;
}

/** A game whose place is older than two weeks but that only took off this week. */
export const lateRiser = (r) => !!r.rose && !r.late && (r.age == null || r.age > 14);

export const roseTitle = (g) => `The place was made ${age(g.created)} ago, but players grew ${growth(g.g7)} in ${g.g7d} days (last 24 hours against the daily average then), so it only took off now.`;

export function roseTag(r) {
  if (!lateRiser(r)) return '';
  return html` <span class="tag accent" title="${roseTitle(r.g)}">took off this week</span>`;
}

export async function render(el, parts, query) {
  const ageQ = Number(query.get('age'));
  let maxAge = AGES.some(([d]) => d === ageQ) ? ageQ : Number(sessionStorage.getItem('sp:bo-age2')) || 30;
  if (!AGES.some(([d]) => d === maxAge)) maxAge = 30;
  let sort = query.get('sort');
  let hideCopies = sessionStorage.getItem('sp:bo-copies') === 'hide';
  let shown = PAGE;

  el.innerHTML = html`${pageHead({ eyebrow: 'Breakouts', title: 'New games pulling players', lede: 'Games from the last few weeks, or that only took off this week, that already have players, and hits other games are copying.' })}
    <div class="section-head" style="margin-bottom:12px"><div><h2 class="h2">Copycat waves</h2><p>Games named like a hit with one part swapped and the same Roblox genre and subgenre, like Shoot Arrows For Animals and Throw Food For Animals. A shared first word ("Steal a ___") isn't enough. Each one is timed from when you'd actually come out.</p></div><a class="link-more" href="#/ideas">Still worth copying? →</a></div>
    <div class="row" style="gap:10px;margin-bottom:14px;flex-wrap:wrap"><span class="muted" style="font-size:13.5px">How long you need to build it</span>
      <div class="seg" id="wbuild">${BUILD_TIMES.map(([d, l]) => html`<button data-build="${d}">${l}</button>`)}</div></div>
    <div id="waves">${loading('Loading Roblox charts…')}</div>
    <div class="section">
      <div class="section-head" style="margin-bottom:12px"><div><h2 class="h2">New and rising</h2><p id="rise-sub"></p></div><span id="badge"></span></div>
      <div class="row wrap-ok" style="margin-bottom:14px;flex-wrap:wrap;gap:10px">
        <div class="seg" id="sorts">${Object.entries(BREAKOUT_SORTS).map(([k, s]) => html`<button data-sort="${k}" title="${s.title || ''}">${s.label}</button>`)}</div>
        <div class="seg" id="ages">${AGES.map(([d, l]) => html`<button data-age="${d}">${l}</button>`)}</div>
        <div class="seg" id="copies"><button data-copies="all">All games</button><button data-copies="hide">Hide copies</button></div>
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

  // Waves you'd still land in first, the rest folded away.
  let build = buildDays();
  const drawWaves = () => {
    el.querySelectorAll('#wbuild button').forEach((b) => b.classList.toggle('on', Number(b.dataset.build) === build));
    const ws = allWaves(latest, build).filter((w) => w.fresh);
    const live = ws.filter((w) => w.stage.open);
    const late = ws.filter((w) => !w.stage.open);
    wavesEl.innerHTML = ws.length
      ? html`${live.length ? html`<div class="waves">${live.map((w) => waveCard(w))}</div>` : html`<div class="card tight muted" style="font-size:14px">No wave has a copy with 10K+ playing that came out recently enough to catch with a ${buildLabel(build)} build. None is worth starting today.</div>`}
        ${late.length ? html`<details class="wave-more"${live.length ? '' : ' open'}><summary>Too late or copies don't take off (${late.length})</summary><div class="waves">${late.map((w) => waveCard(w))}</div></details>` : ''}`.s
      : html`<div class="card tight muted" style="font-size:14px">No copycat waves right now: no new hit has two or more copies yet.</div>`.s;
  };
  drawWaves();
  on(el, 'click', '#wbuild button', (e, b) => { build = Number(b.dataset.build); setSettings({ ideaBuild: build }); drawWaves(); });

  const hours = historyHours(latest);
  if (!BREAKOUT_SORTS[sort]) sort = sessionStorage.getItem('sp:bo-sort2') || defaultBreakoutSort(latest);
  if (!BREAKOUT_SORTS[sort]) sort = 'start';
  const tableEl = el.querySelector('#table');

  const draw = () => {
    const all = breakouts(latest, { maxAge });
    const rows = hideCopies ? all.filter((r) => !r.copy) : all;
    const has = { start: true, week: rows.some((r) => r.week != null), day: rows.some((r) => r.day != null), players: true };
    if (!has[sort]) sort = has.week ? 'week' : has.day ? 'day' : 'start';
    el.querySelectorAll('#sorts button').forEach((b) => {
      const ok = has[b.dataset.sort];
      b.classList.toggle('on', b.dataset.sort === sort);
      b.disabled = !ok;
      b.title = ok ? BREAKOUT_SORTS[b.dataset.sort].title || '' : hours ? 'Needs a day of hourly history' : 'Needs the hourly GitHub data';
    });
    el.querySelectorAll('#ages button').forEach((b) => b.classList.toggle('on', Number(b.dataset.age) === maxAge));
    el.querySelectorAll('#copies button').forEach((b) => b.classList.toggle('on', (b.dataset.copies === 'hide') === hideCopies));
    const copies = all.filter((r) => r.copy).length;
    el.querySelector('#rise-sub').textContent = `Made in the last ${AGES.find(([d]) => d === maxAge)[1]}, or took off this week (5x+ players) whenever it was made. 500+ playing right now. ${copies} of ${all.length} copy an older game.`;
    el.querySelector('#explain').innerHTML = hours >= 26 ? ''
      : notice(`Up today and Up this week need a day of hourly data${hours ? ` (there's ${hours} hour${hours === 1 ? '' : 's'} so far)` : ''}. Until then, Fastest start is players per day since the game came out.`).s;

    const list = sortBreakouts(rows, sort);
    if (!list.length) { tableEl.innerHTML = empty('Nothing here yet', 'No game this young has 500+ players right now. Try a longer age.').s; return; }
    const spark = list.some((r) => r.g.spark?.length >= 2);
    const cell = (v) => html`<td class="r">${v != null ? growthPill(v) : html`<span class="faint">—</span>`}</td>`;
    tableEl.innerHTML = html`<div class="table-wrap"><table class="t">
      <thead><tr><th>#</th><th>Game</th><th class="r">Playing</th><th class="r" title="Players per day since it came out">Per day</th>${has.day ? html`<th class="r">Today</th>` : ''}${has.week ? html`<th class="r">This week</th>` : ''}${spark ? html`<th class="r hide-sm">7 days</th>` : ''}<th class="r">Made</th></tr></thead>
      <tbody>${list.slice(0, shown).map((r, i) => { const g = r.g; return html`<tr class="click" data-id="${g.id}">
        <td class="rank">${i + 1}</td>
        <td><div class="row">${img(g.icon)}<div style="min-width:0"><span class="gname">${g.name}</span>
          <span class="gsub">${g.creator?.name || ''}${copyTag(r.copy)}${roseTag(r)}${badges(latest, g)}${r.seen && !lateRiser(r) ? html` <span class="tag" title="When it first showed up in our data (on a Roblox chart, or 1K+ playing) since tracking started">seen ${ago(r.seen)}</span>` : ''}</span></div></div></td>
        <td class="r num"><b>${short(g.playing)}</b></td>
        <td class="r num muted">${r.start == null ? '—' : short(Math.round(r.start))}</td>
        ${has.day ? cell(r.day) : ''}${has.week ? cell(r.week) : ''}
        ${spark ? html`<td class="r hide-sm">${raw(sparkline(g.spark, { w: 84, h: 24 }))}</td>` : ''}
        <td class="r muted">${r.late ? html`<span title="${`The place was made ${age(g.created)} ago, but only ${short(g.visits)} visits for ${short(g.playing)} players, so most of them are new.`}">old place</span>` : age(g.created)}</td></tr>`; })}</tbody></table></div>
      ${list.length > shown ? html`<div style="padding:12px;text-align:center"><button class="btn sm" id="more">Show more (${list.length - shown} left)</button></div>` : ''}`.s;
  };

  on(el, 'click', '#sorts button', (e, b) => { if (b.disabled) return; sort = b.dataset.sort; sessionStorage.setItem('sp:bo-sort2', sort); shown = PAGE; draw(); });
  on(el, 'click', '#ages button', (e, b) => { maxAge = Number(b.dataset.age); sessionStorage.setItem('sp:bo-age2', String(maxAge)); shown = PAGE; draw(); });
  on(el, 'click', '#copies button', (e, b) => { hideCopies = b.dataset.copies === 'hide'; sessionStorage.setItem('sp:bo-copies', hideCopies ? 'hide' : 'all'); shown = PAGE; draw(); });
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
