import { html, on } from '../lib/util.js';
import { short, pct } from '../lib/format.js';
import { search, getIcons } from '../lib/roblox.js';
import { img, loading, empty, pageHead } from '../lib/ui.js';

export async function render(el, parts, query) {
  const q = (query.get('q') || '').trim();
  el.innerHTML = html`${pageHead({ eyebrow: 'Search', title: q ? `Games matching “${q}”` : 'Search Roblox games' })}
    <div id="out">${q ? loading('Searching Roblox…') : empty('Type a game name in the search bar at the top.')}</div>`.s;
  if (!q) return;
  const out = el.querySelector('#out');
  let results;
  try { results = await search(q); } catch (e) { out.innerHTML = empty('Search failed', e.message).s; return; }
  if (!results.length) { out.innerHTML = empty('No games found', 'Try another name, or paste the game link from roblox.com.').s; return; }
  const icons = await getIcons(results.map((r) => r.id)).catch(() => new Map());
  out.innerHTML = html`<div class="card flush"><div class="table-wrap"><table class="t">
    <thead><tr><th>Game</th><th class="r">Playing</th><th class="r hide-sm">Likes</th><th class="r"></th></tr></thead>
    <tbody>${results.slice(0, 40).map((g) => {
      const lr = g.up + g.down ? g.up / (g.up + g.down) : null;
      return html`<tr class="click" data-id="${g.id}">
        <td><div class="row">${img(icons.get(g.id))}<div style="min-width:0"><span class="gname">${g.name}</span><span class="gsub">by ${g.creator || 'unknown'}</span></div></div></td>
        <td class="r num"><b>${short(g.playing)}</b></td>
        <td class="r num hide-sm">${lr == null ? '—' : pct(lr)}</td>
        <td class="r"><a class="btn sm ghost" href="#/doctor?id=${g.id}">Check it</a></td></tr>`;
    })}</tbody></table></div></div>`.s;
  on(out, 'click', 'tr[data-id]', (e, tr) => { if (!e.target.closest('a')) location.hash = `#/game/${tr.dataset.id}`; });
}
