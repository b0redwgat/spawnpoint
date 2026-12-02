import { html, on } from '../lib/util.js';
import { short, pct, age, daysSince } from '../lib/format.js';
import { parseInput, resolveGame, search, addDetails, getIcons } from '../lib/roblox.js';
import { img, loading, empty, pageHead, toast } from '../lib/ui.js';

export async function render(el, parts, query) {
  const q = (query.get('q') || '').trim();
  el.innerHTML = html`${pageHead({ eyebrow: 'Search', title: q ? `Games matching “${q}”` : 'Search Roblox games' })}
    <form class="row" id="sform" style="margin-bottom:18px;max-width:560px">
      <input class="input" name="q" value="${q}" placeholder="Game name or roblox.com link" aria-label="Game name or link" style="flex:1;min-width:0">
      <button class="btn primary">Search</button>
    </form>
    <div id="out">${q ? loading('Searching Roblox…') : ''}</div>`.s;

  const form = el.querySelector('#sform');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = form.q.value.trim();
    if (!v) return;
    if (parseInput(v)?.type === 'search') { location.hash = `#/search?q=${encodeURIComponent(v)}`; return; }
    try {
      const r = await resolveGame(v);
      location.hash = r.id ? `#/game/${r.id}` : `#/search?q=${encodeURIComponent(v)}`;
    } catch (err) { toast(err.message, { error: true }); }
  });
  if (!q) { form.q.focus(); return; }

  const out = el.querySelector('#out');
  let results;
  try { results = (await search(q)).slice(0, 40); } catch (e) { out.innerHTML = empty('Search failed', e.message).s; return; }
  if (!results.length) { out.innerHTML = empty('No games found', 'Try another name, or paste the game link from roblox.com.').s; return; }
  const [full, icons] = await Promise.all([addDetails(results), getIcons(results.map((r) => r.id)).catch(() => new Map())]);
  if (!out.isConnected) return;
  out.innerHTML = html`<div class="card flush"><div class="table-wrap"><table class="t">
    <thead><tr><th>Game</th><th class="r">Playing</th><th class="r hide-sm">Likes</th><th class="r">Made</th><th class="r hide-sm"></th></tr></thead>
    <tbody>${full.map((g) => {
      const lr = g.up + g.down ? g.up / (g.up + g.down) : null;
      const d = daysSince(g.created);
      return html`<tr class="click" data-id="${g.id}">
        <td><div class="row">${img(icons.get(g.id))}<div style="min-width:0"><span class="gname">${g.name}</span>${g.creator ? html`<span class="gsub">${g.creator}</span>` : ''}</div></div></td>
        <td class="r num"><b>${short(g.playing)}</b></td>
        <td class="r num hide-sm">${lr == null ? '—' : pct(lr)}</td>
        <td class="r ${d != null && d <= 30 ? '' : 'muted'}" title="${g.created ? new Date(g.created).toLocaleDateString() : ''}">${g.created ? age(g.created) : '—'}</td>
        <td class="r hide-sm"><a class="btn sm ghost" href="#/doctor?id=${g.id}">Check it</a></td></tr>`;
    })}</tbody></table></div></div>`.s;
  on(out, 'click', 'tr[data-id]', (e, tr) => { if (!e.target.closest('a')) location.hash = `#/game/${tr.dataset.id}`; });
}
