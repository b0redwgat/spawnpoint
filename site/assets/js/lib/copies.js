// Which games copy which.
//
// Two names match when they only differ in one spot and the part they share has
// real words in it: "Throw Food For Animals" and "Snipe For Animals" share
// "___ For Animals". Shared words like "Simulator" or "Obby" don't count.
// A game's original is the matching game that came out before it, from another
// creator, with 1K+ playing. A copycat wave is a game with 2+ copies.

import { daysSince, short } from './format.js';
import { clean, stem } from './names.js';

export const WORKING = 1000;
const LATE_VPP = 1500;   // visits per current player: below this, most players showed up recently
const MAX_GAP = 3;       // words that can differ between two matching names

export const creatorKey = (g) => g.creator?.id ?? g.creator?.name ?? `g${g.id}`;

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
const GENERIC = new Set('simulator sim tycoon obby rng tower defense defence clicker incremental battleground evolution roleplay rp story horror survival game anime escape'.split(' '));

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
  if (!a.length || !b.length) return null;
  const n = Math.min(a.length, b.length);
  let p = 0;
  while (p < n && a[p].k === b[p].k) p++;
  let s = 0;
  while (s < n - p && a[a.length - 1 - s].k === b[b.length - 1 - s].k) s++;
  if (a.length - p - s > MAX_GAP || b.length - p - s > MAX_GAP) return null;
  let content = 0, conn = 0, prep = 0;
  for (const t of [...a.slice(0, p), ...a.slice(a.length - s)]) {
    if (t.type === 'content') content++;
    else if (t.type === 'conn') { conn++; if (t.k !== '·a') prep++; }
  }
  const same = p + s === a.length && a.length === b.length;
  const gap = Math.max(a.length, b.length) - p - s;
  // One shared word plus "a" or "for" is a loose match, so it needs more:
  // the swapped part stays short ("Build a Boat For Treasure" isn't "Build a Bank"),
  // and it either starts the same ("Steal a ___") or keeps a word like "for"
  // ("___ For Animals"). "Catch a Monster" and "MM2 of The Monsters" don't match.
  const loose = content === 1 && conn >= 1 && gap <= 2 && ((p > 0 && a[0].type === 'content') || prep > 0);
  const ok = content >= 2 || (same && content >= 1) || loose;
  if (!ok) return null;
  return { score: content + 0.5 * conn + (same ? 1 : 0), p, s, same };
}

/** The hit's name with the swapped spot as a blank: "___ For Animals", "Steal a ___". */
export function template(hitTokens, m) {
  if (m.same) return null;
  const w = hitTokens.map((t, i) => (i > 0 && t.k === '·a' ? t.w.toLowerCase().replace(/^an$/, 'a') : t.w));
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

  for (const n of nodes.values()) {
    const seen = new Set();
    let best = null;
    for (const o of [...(byFirst.get(n.t[0].k) || []), ...(byLast.get(n.t[n.t.length - 1].k) || [])]) {
      if (o === n || seen.has(o)) continue;
      seen.add(o);
      if (o.late || o.ck === n.ck || o.made >= n.made || (o.g.playing || 0) < WORKING) continue;
      const m = match(o.t, n.t);
      if (!m) continue;
      // The closest match wins; on a tie, the oldest one is the original.
      if (!best || m.score > best.m.score || (m.score === best.m.score && o.made < best.o.made)) best = { o, m };
    }
    if (best) { n.parent = best.o; n.m = best.m; best.o.kids.push(n); }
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

/**
 * Copycat waves: a game with 2+ copies from other creators.
 * Each: { hit, hitAge, late, parent, top, topAge, copies, working, copyPlaying,
 *         recent, started, newest, templates, stage, fresh }
 * hit is the first game, top the biggest one (often a copy that beat it).
 * Copies are the games whose original is the hit, plus copies of those that
 * still match the hit's name.
 */
export function allWaves(latest) {
  const gr = copyGraph(latest);
  const out = [];
  for (const n of gr.nodes.values()) {
    if (n.kids.length < 2) continue;
    const list = new Map();
    const tpl = new Map();
    const visit = (k, direct) => {
      if (list.has(k.g.id) || k.ck === n.ck) return;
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
    const newestNode = dated.filter((k) => k.g.playing >= WORKING).pop() || null;
    const started = dated.length >= 2 ? days(dated[1].when) : dated.length ? days(dated[0].when) : 999;   // when the second copy came out
    const newest = newestNode ? { g: newestNode.g, days: days(newestNode.when) } : null;
    const hitAge = n.late ? null : daysSince(n.g.created);
    const topNode = [n, ...list.values()].reduce((a, k) => ((k.g.playing || 0) > (a.g.playing || 0) ? k : a));
    const topAge = topNode.late ? null : daysSince(topNode.g.created);
    const stage = working.length >= 8 ? { key: 'crowded', text: 'Crowded', cls: 'warn', why: `${working.length} copies already have 1K+ playing.` }
      : started <= 14 ? { key: 'starting', text: 'First copies', cls: 'up', why: 'The first copies came out in the last 2 weeks.' }
        : newest && newest.days <= 21 ? { key: 'landing', text: 'Copies still landing', cls: 'up', why: `A copy that came out ${Math.floor(newest.days)} days ago has ${short(newest.g.playing)} playing.` }
          : { key: 'slowing', text: 'Slowing down', cls: 'down', why: newest ? 'No copy from the last 3 weeks has 1K playing.' : 'None of the copies has 1K playing.' };
    // Fresh: the first game or the biggest one is new, or the copies only just started.
    const isNew = (node, age) => node.late || (age != null && age <= 150);
    out.push({
      hit: n.g,
      hitAge,
      late: n.late,
      parent: n.parent?.g || null,
      top: topNode.g,
      topAge,
      copies,
      working: working.length,
      copyPlaying: copies.reduce((a, g) => a + (g.playing || 0), 0),
      recent: dated.filter((k) => days(k.when) <= 30).length,
      started,
      newest,
      templates: [...tpl.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t),
      stage,
      fresh: isNew(n, hitAge) || isNew(topNode, topAge) || (hitAge != null && hitAge <= 365 && started <= 45),
    });
  }
  return out.sort((a, b) => b.copyPlaying - a.copyPlaying);
}

/** Waves around fresh hits only. */
export const waves = (latest) => allWaves(latest).filter((w) => w.fresh);
