// The games you made. A list, so you can keep several and take one off again.

import { getList, setList, getObj, removeKey, getSettings, setSettings } from './store.js';

const keep = (g) => ({ id: g.id, name: g.name, icon: g.icon || null, place: g.place || null, playing: g.playing ?? null });

/** Your games, oldest added first. Moves the old single "my game" over the first time. */
export function myGames() {
  let list = getList('mygames');
  const old = getObj('mygame', null);
  if (old?.id || getSettings().myGame !== undefined) {
    if (old?.id && !list.some((g) => g.id === old.id)) list = [{ ...keep(old), added: Date.now() }, ...list];
    setList('mygames', list);
    removeKey('mygame');
    setSettings({ myGame: undefined });
  }
  return list;
}

export const isMine = (id) => myGames().some((g) => g.id === id);

export function addMine(g) {
  const list = myGames().filter((x) => x.id !== g.id);
  list.push({ ...keep(g), added: Date.now() });
  setList('mygames', list);
}

/** Takes a game off the list. Returns what was removed so it can be put back. */
export function removeMine(id) {
  const list = myGames();
  const i = list.findIndex((g) => g.id === id);
  if (i < 0) return null;
  const [gone] = list.splice(i, 1);
  setList('mygames', list);
  return { game: gone, index: i };
}

export function restoreMine({ game, index }) {
  const list = myGames().filter((g) => g.id !== game.id);
  list.splice(Math.min(index, list.length), 0, game);
  setList('mygames', list);
}

/** Keeps the saved name, icon and players current when a game page loads. */
export function refreshMine(g) {
  const list = myGames();
  const i = list.findIndex((x) => x.id === g.id);
  if (i < 0) return;
  // Raw API rows have no icon or place, so only fields that came back are copied.
  const patch = Object.fromEntries(Object.entries(keep(g)).filter(([, v]) => v != null));
  list[i] = { ...list[i], ...patch };
  setList('mygames', list);
}
