import { html } from '../lib/util.js';
import { liveGame } from '../lib/roblox.js';
import { finder, pageHead, toast } from '../lib/ui.js';
import { getObj, setObj, setSettings } from '../lib/store.js';
import { renderGame } from './game.js';

export async function render(el) {
  let cleanup = null;
  // Each view gets a fresh box so click handlers never stack up.
  const fresh = () => { cleanup?.(); cleanup = null; el.innerHTML = ''; const d = document.createElement('div'); el.appendChild(d); return d; };

  const setup = () => {
    const box = fresh();
    box.innerHTML = html`${pageHead({ eyebrow: 'My Game', title: 'Which game is yours?', lede: 'Set it once and this page shows its players, growth and earnings, with links to Game Doctor and Front Page Test.', center: true })}
      <div id="finder"></div>`.s;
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
    const res = await renderGame(box, id, { mine: true, onRetry: () => show(id), onChange: () => { setObj('mygame', null); setSettings({ myGame: null }); setup(); } });
    // A newer view may have replaced this one while it loaded.
    if (box.isConnected) cleanup = res; else res?.();
  };

  const mine = getObj('mygame', null);
  if (mine?.id) await show(mine.id); else setup();
  return () => cleanup?.();
}
