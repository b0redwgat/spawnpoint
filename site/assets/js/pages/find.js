import { html, on, debounce } from '../lib/util.js';
import { short, pct } from '../lib/format.js';
import { loadLatest, onStatus } from '../lib/data.js';
import { allTrends, sortTrends, roomLabel, hasGrowth, fastestLabel } from '../lib/trends.js';
import { img, loading, pageHead, dataBadge, growthPill, roomMeter, notice, empty } from '../lib/ui.js';

const MODES = [
  { id: 'biggest', label: 'Biggest' },
  { id: 'fastest', label: 'Fastest' },
  { id: 'open', label: 'Least competition' },
];

export async function render(el, parts, query) {
  const pick = (vals, ...tries) => tries.find((v) => vals.includes(v)) || vals[0];
  let mode = pick(MODES.map((m) => m.id), query.get('sort'), sessionStorage.getItem('sp:find-mode'));
  let kind = pick(['keywords', 'genres'], query.get('view'), sessionStorage.getItem('sp:find-kind'));
  let filter = '';

  el.innerHTML = html`${pageHead({ eyebrow: 'Trend Finder', title: 'Game types on the charts', lede: 'Every game on the Roblox charts plus every game with 1K+ playing they leave out, grouped by the words in their names and by genre.' })}
    <div class="spread wrap-ok" style="margin-bottom:16px;flex-wrap:wrap">
      <div class="row wrap-ok">
        <div class="seg" id="modes">${MODES.map((m) => html`<button data-mode="${m.id}">${m.label}</button>`)}</div>
        <div class="seg" id="kinds"><button data-kind="keywords">Game types</button><button data-kind="genres">Genres</button></div>
      </div>
      <div class="row"><span id="badge"></span><input class="input" id="filter" placeholder="Filter…" style="width:180px;height:36px"></div>
    </div>
    <div id="explain" style="margin-bottom:14px"></div>
    <div class="card flush" id="table">${loading('Loading trends…')}</div>`;

  const tableEl = el.querySelector('#table');
  const off = onStatus((s) => { const t = tableEl.querySelector('.loading-text'); if (t && s) t.textContent = s; });
  let latest;
  try { latest = await loadLatest(); } catch (e) { off(); tableEl.innerHTML = empty('Could not load Roblox data', e.message).s; return; }
  off();
  el.querySelector('#badge').innerHTML = dataBadge(latest).s;
  const trends = allTrends(latest);
  const growthReady = hasGrowth(latest);
  MODES.find((m) => m.id === 'fastest').label = fastestLabel(latest);
  el.querySelector('#modes [data-mode="fastest"]').textContent = fastestLabel(latest);

  const draw = () => {
    el.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    el.querySelectorAll('#kinds button').forEach((b) => b.classList.toggle('on', b.dataset.kind === kind));
    const explain = {
      biggest: 'Most players right now across every game of that type.',
      fastest: growthReady ? 'Biggest player growth over the last week (weighted by players).' : 'There isn\'t a week of history yet, so this shows the types where the most studios have a game under 2 months old at 1K+ playing.',
      open: 'Fewest studios with a game under 2 months old already at 1K+ playing. 1 or 2 is few new rivals, 4+ is crowded, 8+ is packed. Hover a label for the count.',
    }[mode];
    el.querySelector('#explain').innerHTML = notice(html`<b>${MODES.find((m) => m.id === mode).label}.</b> ${explain}`).s;

    let list = sortTrends(kind === 'genres' ? trends.genres : trends.keywords, mode);
    if (filter) list = list.filter((t) => t.label.toLowerCase().includes(filter) || t.games.some((g) => (g.name || '').toLowerCase().includes(filter)));
    if (!list.length) { tableEl.innerHTML = empty('No trends match', filter ? 'Try a different filter.' : 'Not enough data yet.').s; return; }

    tableEl.innerHTML = html`<div class="table-wrap"><table class="t">
      <thead><tr><th>#</th><th>Trend</th><th class="r">Playing now</th>${growthReady ? html`<th class="r">This week</th>` : html`<th class="r" title="Share of its players in games under 4 months old">In new games</th>`}<th class="r hide-sm" title="Studios with a game under 2 months old at 1K+ playing">Competition</th></tr></thead>
      <tbody>${list.map((t, i) => html`<tr class="click" data-key="${t.key}">
        <td class="rank">${i + 1}</td>
        <td><div class="trend-name"><span class="trend-icons">${t.games.slice(0, 4).map((g) => img(g.icon))}</span>
          <span style="min-width:0"><span class="gname">${t.label}${t.alias ? html` <span class="faint" style="font-weight:500">/ ${t.alias}</span>` : ''}</span>
          <span class="gsub">${t.count} games · ${t.creators} studios · top: ${t.games[0].name}</span></span></div></td>
        <td class="r num"><b>${short(t.playing)}</b></td>
        <td class="r">${t.growth != null ? growthPill(t.growth) : html`<span class="pill" title="Share of its players in games under 4 months old">${pct(t.newShare)}</span>`}</td>
        <td class="r hide-sm">${roomMeter(t, roomLabel(t))}</td>
      </tr>`)}</tbody></table></div>`.s;
  };

  on(el, 'click', '#modes button', (e, b) => { mode = b.dataset.mode; sessionStorage.setItem('sp:find-mode', mode); draw(); });
  on(el, 'click', '#kinds button', (e, b) => { kind = b.dataset.kind; sessionStorage.setItem('sp:find-kind', kind); draw(); });
  on(el, 'click', 'tr[data-key]', (e, tr) => { location.hash = `#/trend/${encodeURIComponent(tr.dataset.key)}`; });
  el.querySelector('#filter').addEventListener('input', debounce((e) => { filter = e.target.value.trim().toLowerCase(); draw(); }, 150));
  draw();
}
