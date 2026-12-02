// Groups games into "game types": keyword trends pulled from game names
// (Steal a ___, ___ RNG, Grow a ___) and Roblox's own subgenres.

import { daysSince, likeRatio } from './format.js';
import { median } from './util.js';

const STOP = new Set(`a an the of in on at to for and or but with without vs my your our their his her its is are be it this that from by as up out into over under
new old best top free beta alpha test testing update updated upd event events release released official edition version remastered remake game games roblox rblx
mode season part chapter sale code codes luck admin abuse weekend limited time hours day days only now more most get got one two
halloween christmas xmas holiday holidays thanksgiving easter valentine valentines spooky winter summer spring fall autumn birthday anniversary
fixed fix soon coming patch week weekly daily hub world worlds place experience simulator sim tycoon obby rpg`.split(/\s+/));
// simulator/tycoon/obby/rpg are covered by the genre view, so keyword trends stay specific.

const NEW_DAYS = 120;

function tokens(name) {
  const s = String(name || '')
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|【[^】]*】/g, ' ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ');
  const out = new Map(); // stem -> surface form
  for (const w of s.split(/\s+/)) {
    if (w.length < 3 || /^\d+$/.test(w) || /^\d+x$|^x\d+$/.test(w) || STOP.has(w)) continue;
    let stem = w;
    if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) stem = w.endsWith('oes') ? w.slice(0, -2) : w.slice(0, -1);
    if (STOP.has(stem)) continue;
    if (!out.has(stem)) out.set(stem, w);
  }
  return out;
}

function summarize(key, label, games, kind) {
  games = [...games].sort((a, b) => b.playing - a.playing);
  const playing = games.reduce((a, g) => a + (g.playing || 0), 0);
  const top = games[0];
  const topShare = playing ? top.playing / playing : 1;
  const newPlaying = games.filter((g) => (daysSince(g.created) ?? 9999) <= NEW_DAYS).reduce((a, g) => a + g.playing, 0);
  const newShare = playing ? newPlaying / playing : 0;
  const breadth = games.filter((g) => g.playing >= 1000).length;
  const creators = new Set(games.map((g) => g.creator?.id ?? g.creator?.name ?? g.id)).size;

  // Week growth, weighted by players, from games that have history.
  let now = 0, then = 0, covered = 0, basis = 0;
  for (const g of games) {
    if (g.g7 == null || g.g7 <= -1) continue;
    now += g.playing; then += g.playing / (1 + g.g7); covered += g.playing; basis = Math.max(basis, g.g7d || 0);
  }
  const growth = covered >= playing * 0.5 && then > 0 ? now / then - 1 : null;

  // Early signal when there is no history yet: share of players in new and up-and-coming games.
  const upShare = playing ? games.filter((g) => g.ranks?.['up-and-coming'] || g.ranks?.['top-trending']).reduce((a, g) => a + g.playing, 0) / playing : 0;
  const signal = newShare * 0.6 + upShare * 0.4;

  const room = Math.round(100 * (0.45 * (1 - topShare) + 0.35 * newShare + 0.2 * Math.min(1, breadth / 8)));

  return {
    key, label, kind, games, playing, count: games.length, creators, topShare, newShare, breadth,
    growth, growthBasis: basis, signal, room,
    likes: median(games.map(likeRatio)),
    server: (() => { const m = median(games.map((g) => g.maxPlayers)); return m == null ? null : Math.round(m); })(),
    ageDays: median(games.map((g) => daysSince(g.created))),
  };
}

export function roomLabel(room) {
  if (room >= 62) return { text: 'Wide open', cls: 'up' };
  if (room >= 45) return { text: 'Room to join', cls: 'up' };
  if (room >= 28) return { text: 'Crowded', cls: 'warn' };
  return { text: 'Locked up', cls: 'down' };
}

export function keywordTrends(games) {
  const map = new Map(); // stem -> { games: Map, forms: Map }
  for (const g of games) {
    if (!g.name || !g.playing) continue;
    for (const [stem, form] of tokens(g.name)) {
      const t = map.get(stem) || { games: new Map(), forms: new Map() };
      t.games.set(g.id, g);
      t.forms.set(form, (t.forms.get(form) || 0) + 1);
      map.set(stem, t);
    }
  }
  let list = [];
  for (const [stem, t] of map) {
    const gs = [...t.games.values()];
    const creators = new Set(gs.map((g) => g.creator?.id ?? g.creator?.name ?? g.id));
    if (gs.length < 3 || creators.size < 2) continue;
    const form = [...t.forms.entries()].sort((a, b) => b[1] - a[1])[0][0];
    list.push(summarize('k:' + stem, form.charAt(0).toUpperCase() + form.slice(1), gs, 'keyword'));
  }
  list.sort((a, b) => b.playing - a.playing);
  // Merge near-duplicates ("grow" + "garden" coming from the same games).
  const kept = [];
  for (const t of list) {
    const ids = new Set(t.games.map((g) => g.id));
    const dupe = kept.find((k) => {
      const inter = k.games.filter((g) => ids.has(g.id)).length;
      return inter / (k.games.length + t.games.length - inter) >= 0.75;
    });
    if (dupe) { dupe.alias = dupe.alias ? dupe.alias : t.label; continue; }
    kept.push(t);
  }
  return kept.slice(0, 80);
}

export function genreTrends(games) {
  const map = new Map();
  for (const g of games) {
    const k = g.g2 || g.g1;
    if (!k || k === 'All' || !g.playing) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(g);
  }
  return [...map.entries()].filter(([, gs]) => gs.length >= 2)
    .map(([k, gs]) => summarize('g:' + k, k, gs, 'genre'))
    .sort((a, b) => b.playing - a.playing);
}

let cache = null;
export function allTrends(latest) {
  if (cache?.latest === latest) return cache;
  const games = latest.games.filter((g) => g.playing > 0);
  cache = { latest, keywords: keywordTrends(games), genres: genreTrends(games) };
  return cache;
}

export function findTrend(latest, key) {
  const t = allTrends(latest);
  return t.keywords.find((x) => x.key === key) || t.genres.find((x) => x.key === key) || null;
}

export function hasGrowth(latest) {
  return latest.games.some((g) => g.g7 != null);
}

export function sortTrends(list, mode) {
  const arr = [...list];
  if (mode === 'fastest') {
    const withGrowth = arr.some((t) => t.growth != null);
    // One game holding nearly every player is that game's growth, not a game type's.
    return arr.filter((t) => t.playing >= 1500 && t.topShare <= 0.85).sort((a, b) => withGrowth
      ? (b.growth ?? -9) - (a.growth ?? -9)
      : b.signal - a.signal);
  }
  if (mode === 'open') return arr.filter((t) => t.playing >= 2000).sort((a, b) => b.room - a.room || b.playing - a.playing);
  return arr.sort((a, b) => b.playing - a.playing);
}
