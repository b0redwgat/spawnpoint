import { html, on } from '../lib/util.js';
import { short, growth } from '../lib/format.js';
import { liveGame, getGames } from '../lib/roblox.js';
import { loadLatest } from '../lib/data.js';
import { finder, pageHead, toast, img, icon } from '../lib/ui.js';
import { myGames, addMine, removeMine, restoreMine, refreshMine } from '../lib/mine.js';

export async function render(el) {
  let live = new Map();   // id -> players right now
  let latest = null;
  let alive = true;

  const draw = () => {
    const list = myGames();
    el.innerHTML = html`${pageHead({
      eyebrow: 'My Games',
      title: list.length ? 'My games' : 'Add your game',
      lede: list.length ? 'Click a game for players over time, earnings and where it sits on the charts.' : 'Paste the link to a game you made, or type its name.',
      center: !list.length,
    })}
      ${list.length ? html`<div class="mine-grid">${list.map(card)}</div>
        <div class="mine-add"><h2 class="h3">Add another game</h2><div id="finder"></div></div>`
        : html`<div id="finder"></div>`}`.s;

    finder(el.querySelector('#finder'), {
      button: 'Add it',
      onPick: async (id) => {
        if (myGames().some((g) => g.id === id)) { toast("It's already on your list."); return; }
        try {
          const g = await liveGame(id);
          addMine(g);
          live.set(g.id, g.playing);
          toast(`Added ${g.name}`);
          draw();
        } catch (e) { toast(e.message, { error: true }); }
      },
    });
  };

  const card = (g) => {
    const t = latest?.byId.get(g.id);
    const playing = live.get(g.id) ?? t?.playing ?? g.playing;
    const change = t?.g24 != null ? { v: t.g24, when: 'vs yesterday' } : t?.g7 != null && t.g7d >= 2 ? { v: t.g7, when: t.g7d >= 7 ? 'vs last week' : `vs ${t.g7d} days ago` } : null;
    return html`<div class="card mine-card">
      <a class="mine-main" href="#/game/${g.id}">${img(g.icon, 'gicon')}
        <span class="mine-text"><b>${g.name}</b>
          <span>${playing == null ? 'Players unknown' : `${short(playing)} playing`}${change ? html` · <span class="${change.v >= 0 ? 'up' : 'down'}">${growth(change.v)} ${change.when}</span>` : ''}</span></span>
        ${icon('arrow', 'width="16" height="16" class="faint"')}</a>
      <div class="mine-acts">
        <a class="btn sm ghost" href="#/doctor?id=${g.id}">${icon('doctor')} Game Doctor</a>
        <a class="btn sm ghost" href="#/fpt?id=${g.id}">${icon('eye')} Front Page Test</a>
        <button class="btn sm ghost danger" data-remove="${g.id}">${icon('x')} Remove</button>
      </div>
    </div>`;
  };

  on(el, 'click', '[data-remove]', (e, b) => {
    const gone = removeMine(Number(b.dataset.remove));
    if (!gone) return;
    draw();
    toast(`Removed ${gone.game.name}`, { action: { label: 'Undo', fn: () => { restoreMine(gone); if (alive) draw(); } } });
  });

  draw();

  // Players right now, and growth from the hourly data, filled in once they arrive.
  const ids = myGames().map((g) => g.id);
  const [fresh, l] = await Promise.all([
    ids.length ? getGames(ids).catch(() => []) : [],
    loadLatest().catch(() => null),
  ]);
  if (!alive) return;
  latest = l;
  for (const g of fresh) { live.set(g.id, g.playing); refreshMine(g); }
  // Only the cards, so a half-typed search in the add box stays put.
  const grid = el.querySelector('.mine-grid');
  if (grid) grid.innerHTML = html`${myGames().map(card)}`.s;

  return () => { alive = false; };
}
