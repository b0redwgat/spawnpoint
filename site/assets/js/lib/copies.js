// Which games copy which.
//
// Two games are copies when their names only differ in one spot, the part they
// share is what the game is about, and Roblox puts them in the same genre and
// subgenre. "Throw Food For Animals" and "Snipe For Animals" share "___ For
// Animals" and are both Simulation / Tycoon.
// Sharing only the verb isn't enough: "Survive Your Ideas" (Survival) and
// "Survive the Liminal Train" (Party & Casual) are different games, and so are
// "Steal a Brainrot" and "Steal An Egg". Shared words like "Simulator" or "Obby"
// don't count either.
// A game's first is the matching game that came out before it, from another
// creator, with 1K+ playing. That's only the oldest one we can see: the idea
// can be older under other names. A copycat wave is a game with 2+ copies.

import { daysSince, short } from './format.js';
import { clean, stem } from './names.js';
import { getSettings } from './store.js';

export const WORKING = 1000;
const LATE_VPP = 1500;   // visits per current player: below this, most players showed up recently
const MAX_GAP = 3;       // words that can differ between two matching names

export const creatorKey = (g) => g.creator?.id ?? g.creator?.name ?? `g${g.id}`;

/** Same Roblox genre and subgenre. Games without a genre never match. */
export function sameGenre(a, b) {
  const g1 = (g) => (g.g1 && g.g1 !== 'All' ? g.g1 : null);
  return !!g1(a) && g1(a) === g1(b) && (a.g2 || '') === (b.g2 || '');
}

/** When the game first showed up on the charts, if that happened after tracking started. */
export function firstSeen(latest, g) {
  if (!g.first || !latest.trackingSince) return null;
  const t = new Date(g.first).getTime();
  return t - new Date(latest.trackingSince).getTime() > 3 * 3600000 ? t : null;
}

/**
 * An old place that only just got players: most of its visits came recently, so
 * the game in it is probably newer than the place.
 */
export function tookOffLate(g) {
  const age = daysSince(g.created);
  const vpp = g.visits && g.playing ? g.visits / g.playing : null;
  return age != null && vpp != null && ((age > 60 && vpp < 500) || (age > 180 && vpp < LATE_VPP));
}

// Tags and filler that say nothing about what the game is.
const NOISE = new Set('new upd update updated beta alpha release released event free op admin official christmas xmas halloween winter holiday thanksgiving easter summer sale 2x x2 3x x3 2025 2026'.split(' '));
const ARTS = new Set(['a', 'an', 'the', 'your', 'my']);
const CONN = new Set('for of in on at to into vs and or with from it you me up down & + be become get go do make play is are can i we us im dont not no all every one two'.split(' '));
// Format words: two games can share one without one copying the other.
// Genre names that have been around for years count here too ("Difficulty Chart Obby",
// "Catalog Avatar ___"): sharing one doesn't make a game a copy of whoever we saw first.
const GENERIC = new Set('simulator sim tycoon obby rng tower defense defence clicker incremental battleground evolution roleplay rp story horror survival game anime escape difficulty chart catalog avatar'.split(' '));

/** A name as words: { k: compare key, type: content | conn | gen | num, w: as written }. */
export function tokens(name) {
  const out = [];
  for (const w of clean(name).split(' ')) {
    const lw = w.toLowerCase().replace(/['’]/g, '');
    if (!lw || NOISE.has(lw)) continue;
    if (ARTS.has(lw)) { out.push({ k: '·a', type: 'conn', w }); continue; }
    const k = stem(lw);
    if (NOISE.has(k)) continue;
    out.push({ k, w, type: /^[+x]?\d+[+x]?$/.test(k) ? 'num' : CONN.has(k) || k.length < 2 ? 'conn' : GENERIC.has(k) ? 'gen' : 'content' });
  }
  return out;
}

/**
 * Whether two names are the same name with one spot swapped.
 * Returns { score, p, s } (shared words at the start and end) or null.
 */
export function match(a, b) {
  const m = match0(a, b);
  if (m || b.length < 3) return m;
  // One extra word in front of the shared end: "Fish For Sea Animals" still
  // copies "Throw Food For Animals". Only when that end keeps a word like "for".
  let s = 0;
  while (s < Math.min(a.length, b.length) && a[a.length - 1 - s].k === b[b.length - 1 - s].k) s++;
  const i = b.length - 1 - s;
  if (!s || i < 1 || b[i].type !== 'content') return null;
  const m2 = match0(a, [...b.slice(0, i), ...b.slice(i + 1)]);
  return m2 && m2.s > s && m2.prep ? { ...m2, score: m2.score - 0.5 } : null;
}

function match0(a, b) {
  if (!a.length || !b.length) return null;
  const n = Math.min(a.length, b.length);
  let p = 0;
  while (p < n && a[p].k === b[p].k) p++;
  let s = 0;
  while (s < n - p && a[a.length - 1 - s].k === b[b.length - 1 - s].k) s++;
  if (a.length - p - s > MAX_GAP || b.length - p - s > MAX_GAP) return null;
  let content = 0, conn = 0, tailPrep = 0;
  a.forEach((t, i) => {
    if (i >= p && i < a.length - s) return;
    if (t.type === 'content') content++;
    else if (t.type === 'conn') { conn++; if (t.k !== '·a' && i >= a.length - s) tailPrep++; }
  });
  const same = p + s === a.length && a.length === b.length;
  const gap = Math.max(a.length, b.length) - p - s;
  // One shared word plus "a" or "for" is a loose match, so it needs more:
  // the swapped part stays short ("Build a Boat For Treasure" isn't "Build a Bank"),
  // and the shared word is the thing at the end after a word like "for"
  // ("___ For Animals"). A shared verb at the start ("Steal a ___", "Find the ___",
  // "Survive ___") says nothing about what the game is.
  const loose = content === 1 && conn >= 1 && gap <= 2 && tailPrep > 0;
  const ok = content >= 2 || (same && content >= 1) || loose;
  if (!ok) return null;
  return { score: content + 0.5 * conn + (same ? 1 : 0), p, s, same, prep: tailPrep };
}

/** The hit's name with the swapped spot as a blank: "___ For Animals", "Steal a ___". */
export function template(hitTokens, m) {
  if (m.same) return null;
  // "an" right before the blank becomes "a" ("Steal a ___"); anywhere else it stays ("___ Steal an Egg").
  const w = hitTokens.map((t, i) => (i > 0 && t.k === '·a' ? t.w.toLowerCase().replace(/^an$/, i === m.p - 1 ? 'a' : 'an') : t.w));
  return [...w.slice(0, m.p), '___', ...w.slice(hitTokens.length - m.s)].join(' ');
}

const cache = new WeakMap();

/**
 * Every game on the charts with its original, if it copies one.
 * { nodes: Map id -> node, parentOf(id), childrenOf(id), rootOf(id) }
 */
export function copyGraph(latest) {
  let gr = cache.get(latest);
  if (gr) return gr;
  const now = Date.now();
  const nodes = new Map();
  for (const g of latest.games) {
    if (!g.name || !g.created) continue;
    const t = tokens(g.name);
    if (!t.length) continue;
    // A game in an old place that only just took off can't be anyone's original,
    // and we only know roughly when it came out (when it reached the charts).
    const late = tookOffLate(g);
    const made = late ? now : new Date(g.created).getTime();
    const when = late ? firstSeen(latest, g) : made;
    nodes.set(g.id, { g, t, made, when, late, ck: creatorKey(g), parent: null, m: null, kids: [] });
  }

  // Two names that match share their first or last word.
  const byFirst = new Map(), byLast = new Map();
  const put = (map, k, n) => { const a = map.get(k); if (a) a.push(n); else map.set(k, [n]); };
  for (const n of nodes.values()) { put(byFirst, n.t[0].k, n); put(byLast, n.t[n.t.length - 1].k, n); }

  // A name games were already using over a year ago is a format ("Hide & Seek",
  // "Murder Mystery", "Cart Ride"), not one game's idea, so nothing copies it.
  const oldCutoff = now - 365 * 86400000;
  for (const n of nodes.values()) {
    const seen = new Set();
    let best = null, old = false;
    for (const o of [...(byFirst.get(n.t[0].k) || []), ...(byLast.get(n.t[n.t.length - 1].k) || [])]) {
      if (o === n || seen.has(o)) continue;
      seen.add(o);
      if (o.late || o.ck === n.ck || o.made >= n.made || !sameGenre(o.g, n.g)) continue;
      const m = match(o.t, n.t);
      if (!m) continue;
      if (o.made < oldCutoff) { old = true; break; }
      if ((o.g.playing || 0) < WORKING) continue;
      // The closest match wins; on a tie, the oldest one is the first.
      if (!best || m.score > best.m.score || (m.score === best.m.score && o.made < best.o.made)) best = { o, m };
    }
    if (best && !old) { n.parent = best.o; n.m = best.m; best.o.kids.push(n); }
  }

  const rootOf = (id) => {
    let n = nodes.get(id);
    if (!n?.parent) return null;
    while (n.parent) n = n.parent;
    return n.g;
  };
  gr = {
    nodes,
    parentOf: (id) => nodes.get(id)?.parent?.g || null,
    childrenOf: (id) => (nodes.get(id)?.kids || []).map((k) => k.g),
    rootOf,
  };
  cache.set(latest, gr);
  return gr;
}

/** "Copy of X" for a game, or null. */
export function copyOf(latest, g) {
  return copyGraph(latest).parentOf(g.id ?? g);
}

const days = (t) => Math.max(0, (Date.now() - t) / 86400000);

// ---------- timing ----------
// A copy is only worth making while new copies are still blowing up, and a copy
// only counts as blowing up at 10K+ playing. 1K+ isn't proof: in the Throw Food
// For Animals wave, every copy that hit 10K+ came out 3 to 5 weeks ago, and the
// copies after them (7 in 3 weeks) topped out at 1.8K.
// Starting now, yours comes out after your build time, so what matters is how
// far behind the newest copy with 10K+ playing you'd land. In the waves we've
// checked, the copies that hit 10K+ came out 1 to 2 weeks apart, so 2 weeks
// behind is still in the wave and over 3 weeks is too late.
export const BIG = 10000;
export const OPEN_GAP = 14;
export const CLOSING_GAP = 21;
export const GAMBLE = "In the waves we've checked, copies that hit 10K+ came out about 1 to 2 weeks apart, so this is a gamble.";
export const BUILD_TIMES = [[3, '3 days'], [7, '1 week'], [14, '2 weeks'], [30, '1 month']];
export const buildLabel = (d) => (BUILD_TIMES.find(([n]) => n === d) || [0, `${d} days`])[1];
export const buildDays = () => {
  const d = Number(getSettings().ideaBuild);
  return BUILD_TIMES.some(([n]) => n === d) ? d : 7;
};
export const daysText = (d) => { const n = Math.floor(d); return n < 1 ? 'today' : n === 1 ? '1 day ago' : `${n} days ago`; };

/**
 * Whether a wave is worth starting a copy of today.
 * { key, open, text, cls, why, gap } where open means you'd still land in it.
 */
export function waveStage(w, build = buildDays()) {
  const label = buildLabel(build);
  const best = w.copies[0];
  if (!w.big) {
    if (w.started <= 14) return { key: 'untested', open: false, text: 'Too soon to tell', cls: 'warn', why: 'The copies came out in the last 2 weeks and none has 10K playing yet.' };
    return best && best.playing >= WORKING
      ? { key: 'small', open: false, text: 'Copies stay small', cls: 'down', why: `None of the ${w.copies.length} copies has 10K playing. The biggest has ${short(best.playing)}.` }
      : { key: 'flop', open: false, text: 'Copies flop', cls: 'down', why: `None of the ${w.copies.length} copies has 1K playing.` };
  }
  if (w.recent14 >= 3 && !w.recentWorking14) {
    return { key: 'late', open: false, text: 'New copies get nobody', cls: 'down', why: `${w.recent14} copies came out in the last 2 weeks and none has 1K playing.` };
  }
  if (!w.newest) return { key: 'unknown', open: false, text: 'Dates unknown', cls: 'warn', why: 'Some copies have 10K+ playing, but it isn\'t known when they came out.' };
  const gap = Math.floor(w.newest.days) + build;
  const why = `The newest copy with 10K+ playing came out ${daysText(w.newest.days)}. Start now with a ${label} build and you'd come out about ${gap} days after it.`;
  if (gap <= OPEN_GAP) {
    const crowded = w.working >= 8;
    return { key: 'open', open: true, gap, text: crowded ? 'Still time, crowded' : 'Still time', cls: crowded ? 'warn' : 'up', why: crowded ? `${why} ${w.working} copies already have 1K+.` : why };
  }
  if (gap <= CLOSING_GAP) return { key: 'closing', open: true, gap, text: 'Closing', cls: 'warn', why: `${why} ${GAMBLE}` };
  return { key: 'late', open: false, gap, text: 'Too late to start', cls: 'down', why: `${why} That's over 3 weeks behind the last copy that blew up.` };
}

/**
 * Copycat waves: a game with 2+ copies from other creators.
 * Each: { hit, hitAge, late, parent, top, topAge, copies, working, big, copyPlaying,
 *         recent, recent14, recentWorking14, started, newest, templates, stage, fresh }
 * working counts copies with 1K+ playing, big those with 10K+; newest is the
 * newest copy with 10K+.
 * hit is the first game, top the biggest one (often a copy that beat it).
 * Copies are the games whose original is the hit, plus copies of those that
 * still match the hit's name.
 */
export function allWaves(latest, build = buildDays()) {
  const gr = copyGraph(latest);
  const out = [];
  for (const n of gr.nodes.values()) {
    if (n.kids.length < 2) continue;
    const list = new Map();
    const tpl = new Map();
    const visit = (k, direct) => {
      if (list.has(k.g.id) || k.ck === n.ck || !sameGenre(n.g, k.g)) return;
      const m = direct ? k.m : match(n.t, k.t);
      if (!m) return;
      list.set(k.g.id, k);
      const t = template(n.t, m);
      if (t) tpl.set(t, (tpl.get(t) || 0) + 1 + ((k.g.playing || 0) >= WORKING ? 2 : 0));
      for (const kk of k.kids) visit(kk, false);
    };
    for (const k of n.kids) visit(k, true);
    if (list.size < 2) continue;

    // Copies we know the date of, oldest first.
    const dated = [...list.values()].filter((k) => k.when != null).sort((a, b) => a.when - b.when);
    const copies = [...list.values()].map((k) => k.g).sort((a, b) => (b.playing || 0) - (a.playing || 0));
    const working = copies.filter((g) => g.playing >= WORKING);
    const newestNode = dated.filter((k) => k.g.playing >= BIG).pop() || null;
    const started = dated.length >= 2 ? days(dated[1].when) : dated.length ? days(dated[0].when) : 999;   // when the second copy came out
    const newest = newestNode ? { g: newestNode.g, days: days(newestNode.when) } : null;
    const hitAge = n.late ? null : daysSince(n.g.created);
    const topNode = [n, ...list.values()].reduce((a, k) => ((k.g.playing || 0) > (a.g.playing || 0) ? k : a));
    const topAge = topNode.late ? null : daysSince(topNode.g.created);
    const recent14 = dated.filter((k) => days(k.when) <= 14);
    // Fresh: the first game or the biggest one is new, or the copies only just started.
    const isNew = (node, age) => node.late || (age != null && age <= 150);
    const w = {
      hit: n.g,
      hitAge,
      late: n.late,
      parent: n.parent?.g || null,
      top: topNode.g,
      topAge,
      copies,
      working: working.length,
      big: copies.filter((g) => g.playing >= BIG).length,
      copyPlaying: copies.reduce((a, g) => a + (g.playing || 0), 0),
      recent: dated.filter((k) => days(k.when) <= 30).length,
      recent14: recent14.length,
      recentWorking14: recent14.filter((k) => k.g.playing >= WORKING).length,
      started,
      newest,
      templates: [...tpl.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t),
      fresh: isNew(n, hitAge) || isNew(topNode, topAge) || (hitAge != null && hitAge <= 365 && started <= 45),
    };
    w.stage = { ...waveStage(w, build), build };
    out.push(w);
  }
  return out.sort((a, b) => b.copyPlaying - a.copyPlaying);
}

/** Waves around fresh hits only. */
export const waves = (latest, build) => allWaves(latest, build).filter((w) => w.fresh);
