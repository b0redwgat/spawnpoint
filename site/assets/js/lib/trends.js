// Groups games into "game types": keyword trends pulled from game names
// (Steal a ___, ___ RNG, Grow a ___) and Roblox's own subgenres.

import { daysSince, likeRatio } from './format.js';
import { median } from './util.js';

const STOP = new Set(`a an the of in on at to for and or but with without vs my your our their his her its is are be it this that from by as up out into over under
new old best top free beta alpha test testing update updated upd event events release released official edition version remastered remake game games roblox rblx blox
mode season part chapter sale code codes luck admin abuse weekend limited time hours day days only now more most get got one two
halloween christmas xmas holiday holidays thanksgiving easter valentine valentines spooky winter summer spring fall autumn birthday anniversary
fixed fix soon coming patch week weekly daily hub world worlds place experience simulator sim tycoon obby rpg
realistic hyper ultimate super mega epic crazy funny easy hard impossible extreme classic original real untitled pro mini
dont cant wont not all can you who what how why when where just very really lol omg`.split(/\s+/));
// simulator/tycoon/obby/rpg are covered by the genre view, so keyword trends stay specific.
// Adjectives like "realistic" describe a game, they aren't a type of game.

const NEW_DAYS = 120;
const FRESH_DAYS = 60;
const WORKING = 1000;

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

  // Competition: studios that already have a game pulling 1K+ here.
  // fresh = made in the last 2 months, which is who you'd be racing.
  const studios = (list) => new Set(list.map((g) => g.creator?.id ?? g.creator?.name ?? g.id)).size;
  const fresh = studios(games.filter((g) => g.playing >= WORKING && (daysSince(g.created) ?? 9999) <= FRESH_DAYS));
  const working = studios(games.filter((g) => g.playing >= WORKING));
  const t = { topShare, fresh, working };
  const rl = roomLabel(t);

  return {
    key, label, kind, games, playing, count: games.length, creators, topShare, newShare, breadth,
    growth, growthBasis: basis, signal, fresh, working, room: rl.score,
    likes: median(games.map(likeRatio)),
    server: (() => { const m = median(games.map((g) => g.maxPlayers)); return m == null ? null : Math.round(m); })(),
    ageDays: median(games.map((g) => daysSince(g.created))),
  };
}

/**
 * How hard it is to get in, from how many studios already have a game
 * pulling 1K+ players here. Takes the trend, not a score.
 * { text, cls, why, score } where score (0-100) is only for sorting and the meter.
 */
export function roomLabel(t) {
  const { fresh = 0, working = 0, topShare = 0 } = t;
  const n = (x) => `${x} ${x === 1 ? 'studio has' : 'studios have'}`;
  const newWhy = `${n(fresh)} a game under 2 months old with 1K+ playing`;
  if (fresh >= 8) return { text: 'Packed', cls: 'down', score: 12, why: `${newWhy}.` };
  if (fresh >= 4 || working >= 8) return { text: 'Crowded', cls: 'warn', score: Math.max(30, 56 - fresh * 4), why: `${newWhy}, ${working} counting older games.` };
  if (topShare >= 0.75) return { text: 'One big game', cls: 'warn', score: 25, why: `The biggest game has ${Math.round(topShare * 100)}% of the players. Joining means taking it on.` };
  if (fresh === 0) return { text: 'Nothing new working', cls: 'down', score: 8, why: 'No game under 2 months old has 1K+ playing here.' };
  if (fresh === 3) return { text: 'Getting busy', cls: 'warn', score: 62, why: `${newWhy}.` };
  return { text: 'Room to join', cls: 'up', score: fresh === 1 ? 90 : 78, why: `Players are here and only ${newWhy}.` };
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
  const list = [];
  for (const [stem, t] of map) {
    const gs = [...t.games.values()].sort((a, b) => b.playing - a.playing);
    const creators = new Set(gs.map((g) => g.creator?.id ?? g.creator?.name ?? g.id));
    if (gs.length < 3 || creators.size < 2) continue;
    const form = [...t.forms.entries()].sort((a, b) => b[1] - a[1])[0][0];
    list.push({ stem, form, games: gs, playing: gs.reduce((a, g) => a + g.playing, 0) });
  }
  list.sort((a, b) => b.playing - a.playing);

  // Merge words that come from the same games ("tower" + "defense",
  // "catalog" + "avatar"), so one game type shows up once.
  const kept = [];
  for (const t of list) {
    const ids = new Set(t.games.map((g) => g.id));
    const dupe = kept.find((k) => {
      const inter = k.games.filter((g) => ids.has(g.id)).length;
      if (!inter) return false;
      const jac = inter / (k.games.length + t.games.length - inter);
      const inside = inter / Math.min(k.games.length, t.games.length);
      return jac >= 0.5 || inside >= 0.8 || (k.games[0].id === t.games[0].id && (jac >= 0.35 || inside >= 0.7));
    });
    if (!dupe) { kept.push({ ...t, forms: [t.form], games: [...t.games] }); continue; }
    dupe.forms.push(t.form);
    const have = new Set(dupe.games.map((g) => g.id));
    for (const g of t.games) if (!have.has(g.id)) dupe.games.push(g);
  }

  const cap = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return kept.slice(0, 80).map((k) => {
    const [a, b] = k.forms;
    let label = cap(a), alias = b ? cap(b) : null;
    // Two words that sit side by side in most names read better as one phrase.
    if (b) {
      const names = k.games.map((g) => ` ${String(g.name).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ')} `);
      const ab = names.filter((n) => n.includes(` ${a} ${b} `)).length;
      const ba = names.filter((n) => n.includes(` ${b} ${a} `)).length;
      if (Math.max(ab, ba) >= Math.ceil(k.games.length / 2)) { label = cap(ab >= ba ? `${a} ${b}` : `${b} ${a}`); alias = null; }
    }
    const s = summarize('k:' + k.stem, label, k.games, 'keyword');
    if (alias) s.alias = alias;
    return s;
  });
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

/** Name for the 'fastest' sort: it can only be about growth once there's a week of history. */
export const fastestLabel = (latest) => (hasGrowth(latest) ? 'Fastest' : 'Most new hits');

export function sortTrends(list, mode) {
  const arr = [...list];
  if (mode === 'fastest') {
    const withGrowth = arr.some((t) => t.growth != null);
    // One game holding nearly every player is that game's growth, not a game type's.
    // No week of history yet: the types where the most studios have a new game working.
    return arr.filter((t) => t.playing >= 1500 && t.topShare <= 0.85 && (withGrowth || t.fresh > 0)).sort((a, b) => withGrowth
      ? (b.growth ?? -9) - (a.growth ?? -9)
      : b.fresh - a.fresh || b.newShare - a.newShare);
  }
  if (mode === 'open') return arr.filter((t) => t.playing >= 2000).sort((a, b) => b.room - a.room || b.playing - a.playing);
  return arr.sort((a, b) => b.playing - a.playing);
}
