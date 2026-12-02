import { html } from '../lib/util.js';
import { liveGame } from '../lib/roblox.js';
import { finder, pageHead, toast, icon } from '../lib/ui.js';
import { getObj, setObj, setSettings } from '../lib/store.js';
import { renderGame } from './game.js';

export async function render(el) {
  let cleanup = null;
  // Each view gets a fresh box so click handlers never stack up.
  const fresh = () => { cleanup?.(); cleanup = null; el.innerHTML = ''; const d = document.createElement('div'); el.appendChild(d); return d; };

  const setup = () => {
    const box = fresh();
    box.innerHTML = html`${pageHead({ eyebrow: 'My Game', title: 'Which game is yours?', lede: 'Set it once. Then this page shows its players, growth, earnings and quick links to fix it.', center: true })}
      <div id="finder"></div>
      <div class="grid g3" style="max-width:820px;margin:36px auto 0">
        <div class="card tight"><div class="row" style="margin-bottom:6px">${icon('chart')}<b>Live stats</b></div><p class="muted" style="margin:0;font-size:14px">Players, visits, likes, growth and chart ranks.</p></div>
        <div class="card tight"><div class="row" style="margin-bottom:6px">${icon('coin')}<b>Earnings</b></div><p class="muted" style="margin:0;font-size:14px">A rough monthly estimate you can tune.</p></div>
        <div class="card tight"><div class="row" style="margin-bottom:6px">${icon('doctor')}<b>One-click checks</b></div><p class="muted" style="margin:0;font-size:14px">Game Doctor and Front Page Test, ready to go.</p></div>
      </div>`.s;
    finder(box.querySelector('#finder'), {
      button: 'Set my game',
      onPick: async (id) => {
        try {
          const g = await liveGame(id);
          setObj('mygame', { id: g.id, name: g.name, icon: g.icon, place: g.place, playing: g.playing });
          setSettings({ myGame: g.id });
          toast(`${g.name} is now your game.`);
          show(g.id);
        } catch (e) { toast(e.message, { error: true }); }
      },
    });
  };

  const show = async (id) => {
    const box = fresh();
    cleanup = await renderGame(box, id, { mine: true, onChange: () => { setObj('mygame', null); setSettings({ myGame: null }); setup(); } });
  };

  const mine = getObj('mygame', null);
  if (mine?.id) await show(mine.id); else setup();
  return () => cleanup?.();
}
