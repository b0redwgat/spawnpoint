// Game ideas from what is blowing up right now, each one graded on timing.
// Copying a hit only pays while new copies still blow up, so every idea is
// checked against the copies already out: when they started, when the newest one
// that hit 10K+ playing came out, and whether the name is taken. All of it is math on
// Roblox data. Claude only writes extra ideas, and those get the same checks.

import { daysSince, short } from './format.js';
import { clean, norm, stem } from './names.js';
import { waves, breakouts } from './breakouts.js';
import { BUILD_TIMES, buildLabel, buildDays, daysText, OPEN_GAP, CLOSING_GAP, BIG, GAMBLE, sameGenre } from './copies.js';
import { search, getGames } from './roblox.js';

export const WORKING = 1000;   // players for a game to count as getting players (blowing up is BIG, 10K)
const RECENT = 14;             // "new copies" means made in the last 2 weeks
const WINDOW = 120;            // copies older than this belong to some other wave

export { BUILD_TIMES, buildLabel, buildDays };
export const daysOld = (g) => daysSince(g?.created);

// ---------- names ----------

export { clean, norm, stem };

const SMALL = new Set('a an the of for to in on at and or with my your our is are be it this that from by game games roblox new vs'.split(' '));

/** The words that matter in a name, as stems. */
export function sig(name) {
  const out = new Set();
  for (const w of norm(name).split(' ')) if (w.length > 1 && !SMALL.has(w) && !/^\d+$/.test(w)) out.add(stem(w));
  return out;
}

/** Start of a word that shows up in both forms ("animal" in "animals", "bunn" in "bunny"/"bunnies"). */
function root(w) {
  w = w.toLowerCase().replace(/['’]/g, '');
  const r = w.replace(/ies$/, '').replace(/(x|ch|sh|ss|z)es$/, '$1').replace(/s$/, '').replace(/([^aeiou])y$/, '$1');
  return r.length >= 3 ? r : w;
}

const SAME = new Set(['fish', 'sheep', 'deer', 'moose', 'shrimp', 'squid', 'anime', 'food', 'money', 'gold', 'ice']);
const IE_WORDS = /(baddie|cookie|zombie|movie|brownie|hoodie|pixie|rookie|cutie|goalie|birdie|doggie|smoothie)s$/i;
const isPlural = (w) => /s$/i.test(w) && !/(ss|us|is|ous)$/i.test(w);

export function plural(w) {
  const lw = w.toLowerCase();
  if (SAME.has(lw) || isPlural(w)) return w;
  if (/[^aeiou]y$/.test(lw)) return w.slice(0, -1) + 'ies';
  if (/(s|x|z|ch|sh)$/.test(lw)) return w + 'es';
  return w + 's';
}
export function singular(w) {
  const lw = w.toLowerCase();
  if (SAME.has(lw) || !isPlural(w)) return w;
  if (IE_WORDS.test(lw)) return w.slice(0, -1);
  if (/ies$/.test(lw)) return w.slice(0, -3) + 'y';
  if (/(xes|ches|shes|sses|zes)$/.test(lw)) return w.slice(0, -2);
  return w.slice(0, -1);
}
const onLast = (phrase, fn) => { const p = phrase.split(' '); p[p.length - 1] = fn(p[p.length - 1]); return p.join(' '); };
const head = (phrase) => phrase.split(' ').pop();
const tc = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/** "a"/"an" for a word, in the case of the article it replaces. */
function article(word, like = 'a') {
  const an = /^[aeiou]/i.test(word) && !/^(uni|use|eu|one)/i.test(word);
  const a = an ? 'an' : 'a';
  return like[0] === like[0].toUpperCase() ? tc(a) : a;
}

const ARTS = new Set(['a', 'an', 'the', 'your', 'my']);
const PREPS = new Set(['into', 'to', 'in', 'on', 'at', 'from', 'with', 'off', 'down', 'up', 'across', 'over', 'through', 'around', 'and', 'or', 'but', 'vs']);
const NOT_VERB = new Set(['the', 'a', 'an', 'my', 'your', 'one', 'two', 'all', 'no', 'not', 'just', 'only', 'how', 'what', 'who', 'why', 'when', 'in', 'on', 'at', 'of', 'for', 'to', 'can', 'do', 'dont', 'is', 'are', 'its']);

/**
 * The swappable shape of a name, if it has one:
 *   "Throw Food For Animals" -> { kind: 'for', action: 'Throw Food', conn: 'For', subject: 'Animals' }
 *   "Throw An Egg Into Space" -> { kind: 'art', action: 'Throw', conn: 'An', subject: 'Egg', tail: 'Into Space' }
 */
export function frameOf(name) {
  const c = clean(name);
  const words = c.split(' ').filter(Boolean);
  const lw = words.map((w) => w.toLowerCase().replace(/['’]/g, ''));
  if (words.length < 2 || words.length > 7) return null;
  const fi = lw.lastIndexOf('for');
  const after = words.length - fi - 1;
  if (fi >= 1 && fi <= 4 && after >= 1 && after <= 3) {
    return { kind: 'for', name: c, action: words.slice(0, fi).join(' '), conn: words[fi], subject: words.slice(fi + 1).join(' '), tail: '' };
  }
  if (words.length >= 3 && ARTS.has(lw[1]) && /^\p{L}{3,}$/u.test(words[0]) && !NOT_VERB.has(lw[0])) {
    let end = words.length;
    for (let i = 2; i < words.length; i++) if (PREPS.has(lw[i])) { end = i; break; }
    if (end - 2 < 1 || end - 2 > 3) return null;
    return { kind: 'art', name: c, action: words[0], conn: words[1], subject: words.slice(2, end).join(' '), tail: words.slice(end).join(' ') };
  }
  return null;
}

const tail = (f) => (f.tail ? ' ' + f.tail : '');
export const frameText = (f, axis) => (axis === 'subject' ? `${f.action} ${f.conn} ___${tail(f)}` : `___ ${f.conn} ${f.subject}${tail(f)}`);

/** Put a new word in the blank. */
export function fill(f, axis, word) {
  if (axis === 'verb') return `${word} ${f.conn} ${f.subject}${tail(f)}`;
  const x = f.kind === 'for' || isPlural(head(f.subject)) ? onLast(word, plural) : onLast(word, singular);
  const conn = /^an?$/i.test(f.conn) ? article(x, f.conn) : f.conn;
  return `${f.action} ${conn} ${x}${tail(f)}`;
}

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Tells whether a name copies the frame.
 * "___ For Animals" names copy by keeping what the game is for: "Snipe For Animals".
 * "Steal an Egg" names need the verb and the thing: "Melt & Steal an Egg" copies it,
 * "Throw An Egg Into Space" and "Steal a Brainrot" don't.
 */
function matcher(f) {
  const subj = reEsc(root(head(f.subject)));
  if (f.kind === 'for') {
    const re = new RegExp(`\\b${reEsc(f.conn.toLowerCase())} (?:\\S+ ){0,2}${subj}`);
    return (name) => (re.test(norm(name)) ? 'verb' : null);
  }
  const re = new RegExp(`(?:^|\\s)${reEsc(norm(f.action))} (?:a|an|the|your|my) (?:\\S+ ){0,2}${subj}`);
  return (name) => (re.test(norm(name)) ? 'similar' : null);
}

/** For names with no frame: shares at least two of the hit's words (or its only word). */
function looseMatcher(hit) {
  const words = [...sig(hit.name)];
  const need = Math.min(2, words.length);
  return (name) => { if (!need) return null; const s = sig(name); return words.filter((w) => s.has(w)).length >= need ? 'similar' : null; };
}

// ---------- word lists ----------

// A blank only takes words of the same kind: "Clean The Zoo", not "Clean The Spider".
const CREATURES = ['Brainrot', 'Monkey', 'Dino', 'Shark', 'Zombie', 'Alien', 'Ghost', 'Dragon', 'Robot', 'Noob', 'Cat', 'Dog', 'Penguin', 'Frog',
  'Capybara', 'Duck', 'Bunny', 'Hamster', 'Bee', 'Slime', 'Baddie', 'Pirate', 'Ninja', 'Elf', 'Snowman', 'Monster', 'Pet', 'Bird', 'Bear', 'Pig',
  'Chicken', 'Goblin', 'Skeleton', 'Vampire', 'Ant', 'Spider', 'Worm', 'Unicorn'];
const OBJECTS = ['Car', 'Rocket', 'Boat', 'Plane', 'Pizza', 'Cake', 'Burger', 'Cookie', 'Gift', 'Snowball', 'Egg', 'Diamond', 'Crown', 'Treasure',
  'Bomb', 'Ball', 'Sword', 'Seed', 'Rock', 'Toy', 'Potion', 'Meteor', 'Coin', 'Present'];
const PLACES = ['Zoo', 'Aquarium', 'Pool', 'Mall', 'School', 'Hospital', 'Beach', 'Kitchen', 'Bakery', 'Bank', 'Castle', 'Stadium', 'Arcade',
  'Farm', 'Prison', 'Museum', 'Airport', 'Factory', 'Hotel', 'Garden', 'Island', 'Jungle', 'Ballpit', 'Restaurant', 'Gym', 'Lab', 'House',
  'Resort', 'Shop', 'Volcano', 'Base', 'Town', 'City'];
const LIVING = new Set(CREATURES.map((w) => stem(w)).concat(['animal', 'baby', 'catboy', 'friend', 'kid', 'player', 'fish', 'santa', 'dino']));
const OBJECT_SET = new Set(OBJECTS.map((w) => stem(w)));
const PLACE_SET = new Set(PLACES.map((w) => stem(w)));
const NOT_THEME = new Set(['player', 'friend', 'army', 'thing', 'world', 'life', 'day', 'night', 'time', 'way', 'test', 'part', 'you', 'everything', 'game', 'it', 'kid']);

// Verbs that read right in each blank: "Dig For Animals", "Tame a Catboy", "Escape The Mall".
const VERBS_FOR = ['Dig', 'Lasso', 'Golf', 'Bowl', 'Kick', 'Race', 'Climb', 'Hunt', 'Trap', 'Cast', 'Cook', 'Bake', 'Slap', 'Launch', 'Fling',
  'Juggle', 'Paint', 'Spin', 'Swing', 'Fish', 'Snipe', 'Shoot', 'Throw', 'Catch'];
const VERBS = {
  living: ['Raise', 'Tame', 'Feed', 'Rescue', 'Catch', 'Train', 'Protect', 'Hide', 'Find', 'Adopt', 'Steal', 'Ride', 'Hatch'],
  object: ['Protect', 'Hide', 'Find', 'Collect', 'Sell', 'Deliver', 'Launch', 'Throw', 'Steal', 'Upgrade', 'Build'],
  place: ['Build', 'Run', 'Clean', 'Escape', 'Survive', 'Protect', 'Rob', 'Defend', 'Fix', 'Decorate'],
};
// After "Throw An Egg Into Space" only verbs that move something make sense.
const MOTION_TAIL = /^(into|across|over|off|down|up|through|around|from|out)\b/i;
const VERBS_MOTION = ['Launch', 'Kick', 'Fling', 'Drop', 'Shoot', 'Slap', 'Throw', 'Roll', 'Toss', 'Push'];
// Verbs that work on a creature as well as a thing, so "Steal An Egg" can become "Steal A Monkey".
const ON_ANYTHING = new Set(['throw', 'steal', 'launch', 'kick', 'fling', 'catch', 'find', 'hide', 'protect', 'sell', 'collect', 'rescue', 'drop', 'slap', 'toss', 'push', 'feed']);

/** 'living', 'object' or 'place' for a word we know, else null. */
function classOf(word) {
  const lw = head(String(word)).toLowerCase().replace(/['’]/g, '');
  const s = stem(lw);
  if (SMALL.has(lw) || NOT_THEME.has(s)) return null;
  return LIVING.has(s) ? 'living' : PLACE_SET.has(s) ? 'place' : OBJECT_SET.has(s) ? 'object' : null;
}
/** Kind of word a frame's blank takes. Unknown words go by the shape: "for X" is who, "the X" is where. */
function frameClass(f) {
  return classOf(f.subject) || (f.kind === 'for' ? 'living' : /^the$/i.test(f.conn) ? 'place' : 'object');
}

// ---------- what's hot ----------

/** Creatures, things and places from fresh games with real players, biggest first: "Animal", "Egg", "Ballpit"... */
export function hotThemes(latest) {
  const heat = new Map();
  const add = (word, g, cls) => {
    const w = singular(tc(word));
    const s = stem(w);
    if (s.length < 3 || !cls) return;
    const d = daysSince(g.created) ?? 9999;
    const e = heat.get(s) || { word: w, stem: s, playing: 0, src: g, days: d, cls, living: cls === 'living' };
    e.playing += g.playing;
    if (g.playing > e.src.playing) { e.src = g; e.days = d; }
    heat.set(s, e);
  };
  for (const g of latest.games) {
    if ((g.playing || 0) < WORKING) continue;
    const d = daysSince(g.created);
    if (d == null || d > 60) continue;
    const f = frameOf(g.name);
    if (f) add(head(f.subject), g, classOf(f.subject));
    else for (const w of new Set(norm(g.name).split(' '))) add(w, g, classOf(w));
  }
  return [...heat.values()].sort((a, b) => b.playing - a.playing);
}

/** Verbs fresh games are using in the same shape of name with the same kind of word ("Snipe For Animals", "Run a Resort"). */
function hotVerbs(latest, f, cls) {
  const heat = new Map();
  for (const g of latest.games) {
    if ((g.playing || 0) < WORKING || (daysSince(g.created) ?? 9999) > 90) continue;
    const h = frameOf(g.name);
    if (h?.kind !== f.kind || !!h.tail !== !!f.tail || classOf(h.subject) !== cls) continue;
    const v = h.action.split(' ')[0];
    if (!/^\p{L}{3,}$/u.test(v) || NOT_VERB.has(v.toLowerCase())) continue;
    heat.set(tc(v), (heat.get(tc(v)) || 0) + g.playing);
  }
  return [...heat.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v);
}

/** Hits worth checking: copycat waves on the charts, plus new hits nobody has copied yet. */
export function candidates(latest) {
  const ws = waves(latest).filter((w) => w.top.playing >= 3000);
  const taken = new Set(ws.flatMap((w) => [w.hit.id, ...w.copies.map((c) => c.id)]));
  // A copy isn't a new idea to copy: it's part of its original's wave.
  const fresh = breakouts(latest, { maxAge: 45, minPlaying: 5000 })
    .filter((r) => !r.late && !r.copy && !taken.has(r.g.id))
    .sort((a, b) => b.g.playing - a.g.playing)
    .slice(0, 8);
  const out = [
    ...ws.map((w) => ({ hit: w.hit, chart: w.copies })),
    ...fresh.map((r) => ({ hit: r.g, chart: [] })),
  ];
  // Two hits about the same thing in the same genre ("Throw Food For Animals",
  // "Snipe For Animals") are one wave. Sharing only the verb doesn't make them one.
  const seen = new Set();
  return out.filter((c) => {
    c.frame = frameOf(c.hit.name);
    const f = c.frame;
    const k = f ? `${f.kind === 'art' ? norm(f.action) : 'for'}|${root(head(f.subject))}|${c.hit.g1}|${c.hit.g2 || ''}` : `id${c.hit.id}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------- Roblox lookups (shared queue, cached for the session) ----------

let active = 0;
const queue = [];
function limited(fn) {
  return new Promise((resolve, reject) => {
    const run = () => { active++; fn().then(resolve, reject).finally(() => { active--; queue.shift()?.(); }); };
    if (active < 2) run(); else queue.push(run);
  });
}

const TTL = 30 * 60000;
export const seen = new Map(); // every game any search returned: id -> { id, name, playing }

async function cachedSearch(q, pages = 1) {
  const key = `sp:s:${pages}:${q.toLowerCase()}`;
  let r = null;
  try { const c = JSON.parse(sessionStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < TTL) r = c.r; } catch { /* ignore */ }
  if (!r) {
    r = (await limited(() => search(q, { pages }))).map(({ id, name, playing }) => ({ id, name, playing: playing || 0 }));
    try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), r })); } catch { /* full */ }
  }
  for (const g of r) seen.set(g.id, g);
  return r;
}

const det = new Map();
try { for (const [k, v] of Object.entries(JSON.parse(sessionStorage.getItem('sp:gd2') || '{}'))) det.set(Number(k), v); } catch { /* ignore */ }
async function details(ids) {
  const need = ids.filter((id) => !det.has(id));
  if (need.length) {
    const d = await limited(() => getGames(need)).catch(() => []);
    for (const x of d) det.set(x.id, { created: x.created, creator: x.creator?.name || null, creatorId: x.creator?.id ?? null, playing: x.playing || 0, g1: x.genre_l1 || null, g2: x.genre_l2 || '' });
    try { sessionStorage.setItem('sp:gd2', JSON.stringify(Object.fromEntries(det))); } catch { /* full */ }
  }
}

const sameCreator = (g, hit) => (g.creatorId != null && g.creatorId === hit.creator?.id)
  || (!!g.creator && !!hit.creator?.name && g.creator.toLowerCase() === hit.creator.name.toLowerCase());

/** Copies of a hit from other studios, made since it came out: the charts plus Roblox search. */
export async function findCopies(cand, latest) {
  const { hit, frame } = cand;
  const since = Math.max(hit.created ? new Date(hit.created).getTime() : 0, Date.now() - WINDOW * 86400000);
  const match = frame ? matcher(frame) : looseMatcher(hit);
  const pool = new Map();
  const fromChart = (g, axis) => pool.set(g.id, { id: g.id, name: g.name, playing: g.playing || 0, created: g.created, creator: g.creator?.name || null, creatorId: g.creator?.id ?? null, icon: g.icon, g1: g.g1, g2: g.g2, axis });
  for (const g of latest.games) { if (g.id === hit.id) continue; const axis = match(g.name); if (axis) fromChart(g, axis); }
  for (const g of cand.chart) if (!pool.has(g.id)) fromChart(g, 'similar');

  const queries = frame
    ? [[frame.kind === 'for' ? `${frame.conn} ${frame.subject}` : frame.subject, 2], [`${frame.action} ${frame.conn}`, 2]]
    : [[clean(hit.name), 2]];
  const res = await Promise.all(queries.map(([q, p]) => cachedSearch(q, p).catch(() => null)));
  for (const list of res) for (const r of list || []) {
    if (r.id === hit.id || pool.has(r.id)) continue;
    const axis = match(r.name);
    if (axis) pool.set(r.id, { id: r.id, name: r.name, playing: r.playing, axis });
  }
  const missing = [...pool.values()].filter((g) => !g.created).map((g) => g.id).slice(0, 150);
  if (missing.length) await details(missing);
  const copies = [];
  for (const g of pool.values()) {
    const d = g.created ? null : det.get(g.id);
    if (d) Object.assign(g, { created: d.created, creator: d.creator, creatorId: d.creatorId, playing: Math.max(g.playing, d.playing), g1: d.g1, g2: d.g2 });
    if (!g.created || new Date(g.created).getTime() <= since || sameCreator(g, hit)) continue;
    // A different Roblox genre means a different game, whatever the name says.
    if (!sameGenre(g, hit)) continue;
    copies.push(g);
  }
  return { copies: copies.sort((a, b) => b.playing - a.playing), searched: res.some(Boolean) };
}

// ---------- the timing grade ----------

export const VERDICTS = {
  first: { key: 'first', text: 'Barely copied', cls: 'up', group: 'now', rank: 0 },
  go: { key: 'go', text: 'Still time', cls: 'up', group: 'now', rank: 1 },
  hurry: { key: 'hurry', text: 'Closing', cls: 'warn', group: 'soon', rank: 2 },
  early: { key: 'early', text: 'Too soon to tell', cls: 'warn', group: 'soon', rank: 2 },
  over: { key: 'over', text: 'Too late to start', cls: 'down', group: 'late', rank: 3 },
  small: { key: 'small', text: 'Copies stay small', cls: 'down', group: 'late', rank: 4 },
  dud: { key: 'dud', text: 'Copies flop', cls: 'down', group: 'late', rank: 5 },
};
const days = daysText;
const quote = (s) => `“${clean(s) || s}”`;
const copiesWord = (n) => `${n} ${n === 1 ? 'copy' : 'copies'}`;

/**
 * Compares when you'd come out with when the newest copy that blew up (10K+ playing) came out.
 * build: days you need to make it.
 */
export function grade(hit, copies, build) {
  const list = copies.map((c) => ({ ...c, d: daysSince(c.created) })).filter((c) => c.d != null && c.d >= 0);
  const working = list.filter((c) => c.playing >= WORKING);
  const big = list.filter((c) => c.playing >= BIG);
  const recent = list.filter((c) => c.d <= RECENT);
  const recentWorking = recent.filter((c) => c.playing >= WORKING);
  const newest = big.reduce((a, c) => (!a || c.d < a.d ? c : a), null);
  const first = list.reduce((a, c) => (!a || c.d > a.d ? c : a), null);
  const weeks = Array.from({ length: 8 }, () => ({ w: 0, n: 0 }));
  for (const c of list) { const k = Math.floor(c.d / 7); if (k < 8) weeks[7 - k][c.playing >= BIG ? 'w' : 'n']++; }
  const hitDays = daysSince(hit.created);
  const label = buildLabel(build);
  const lines = [];
  let v, why, gap = null;

  // A copy that already blew up is the clock, however few copies there are.
  if (list.length < 3 && !big.length) {
    v = VERDICTS.first;
    why = list.length ? `Only ${copiesWord(list.length)} from other studios found.` : 'No copies from other studios found on the charts or in Roblox search.';
    lines.push(why);
    if (hitDays != null) lines.push(hitDays <= 90 ? `It came out ${days(hitDays)} and has ${short(hit.playing)} playing.` : `Its place is ${Math.floor(hitDays / 30)} months old. It has ${short(hit.playing)} playing now.`);
    if (working.length) lines.push(`${quote(working[0].name)} already copied it and has ${short(working[0].playing)} playing.`);
  } else if (!big.length) {
    const best = list[0];
    if (first.d <= RECENT) {
      v = VERDICTS.early;
      why = `All ${list.length} copies came out in the last 2 weeks and none has 10K playing yet.`;
    } else if (best.playing >= WORKING) {
      v = VERDICTS.small;
      why = `None of the ${list.length} copies has 10K playing. The biggest, ${quote(best.name)}, has ${short(best.playing)}.`;
    } else {
      v = VERDICTS.dud;
      why = `None of the ${list.length} copies has 1K playing.`;
    }
    lines.push(why);
    if (v === VERDICTS.early) lines.push(`The biggest so far, ${quote(best.name)}, came out ${days(best.d)} and has ${short(best.playing)} playing.`);
  } else {
    gap = Math.floor(newest.d) + build;
    // The copies made after the newest blow-up show whether new ones can still take off.
    const after = list.filter((c) => c.d < newest.d);
    const bestAfter = after[0];
    const rate = recent.length ? recentWorking.length / recent.length : 0;
    // Most new copies getting nobody means the wave is drying up even if one got lucky.
    const thin = recent.length >= 3 && rate < 0.2;
    const dead = recent.length >= 3 && !recentWorking.length;
    if (dead) v = VERDICTS.over;
    else if (gap <= OPEN_GAP && !thin) v = VERDICTS.go;
    else if (gap <= CLOSING_GAP) v = VERDICTS.hurry;
    else v = VERDICTS.over;
    const since = after.length > 1 ? `${after.length} copies came out after it, and the best of them has ${short(bestAfter.playing)} playing.`
      : after.length ? `1 copy came out after it, and it has ${short(bestAfter.playing)} playing.`
        : 'No copies have come out since.';
    lines.push(`Newest copy with 10K+ playing: ${quote(newest.name)}, out ${days(newest.d)}, ${short(newest.playing)} playing.`);
    lines.push(since);
    lines.push(`Start now with a ${label} build and you'd come out about ${gap} days after it.`);
    const land = `With a ${label} build you'd come out about ${gap} days after it`;
    why = dead ? `0 of the ${recent.length} copies from the last 2 weeks has 1K playing.`
      : v === VERDICTS.over ? `The newest copy with 10K+ playing came out ${days(newest.d)}. ${since} ${land}, over 3 weeks behind.`
        : v === VERDICTS.hurry && thin && gap <= OPEN_GAP ? `Only ${recentWorking.length} of the ${recent.length} copies from the last 2 weeks got 1K playing.`
          : v === VERDICTS.hurry ? `The newest copy with 10K+ playing came out ${days(newest.d)}. ${land}. ${GAMBLE}`
            : `${quote(newest.name)} came out ${days(newest.d)} and has ${short(newest.playing)} playing. ${land}.`;
  }

  // The big game losing players drags every copy down with it.
  if (hit.g7 != null && hit.g7d >= 3) {
    if (hit.g7 <= -0.3 && v.group === 'now') v = VERDICTS.hurry;
    lines.push(`${quote(hit.name)} is ${hit.g7 >= 0 ? 'up' : 'down'} ${Math.round(Math.abs(hit.g7) * 100)}% ${hit.g7d >= 7 ? 'this week' : `in ${hit.g7d} days`}.`);
  }
  return { v, why, lines, list, working, big, recent, recentWorking, newest, first, weeks, gap };
}

// ---------- name ideas ----------

/**
 * New names in the hit's shape, on whichever side the working copies swapped.
 * Leaves out words the copies already used.
 */
/** Which side of the name the copies change, weighted toward copies that got players. */
export function copySide(copies) {
  const score = { subject: 0, verb: 0 };
  for (const c of copies) if (c.axis in score) score[c.axis] += 1 + (c.playing >= WORKING ? 3 : 0);
  return score.verb > score.subject ? 'verb' : score.subject > score.verb ? 'subject' : null;
}

export function nameIdeas(cand, copies, themes, latest, n = 6) {
  const f = cand.frame;
  if (!f) return [];
  const used = [f.name, ...copies.map((c) => c.name)].map(norm);
  const usedWord = (w) => { const r = root(w); return used.some((u) => u.includes(r)); };
  const side = copySide(copies);
  const cls = frameClass(f);
  const verb0 = norm(f.action.split(' ')[0]);

  // Same kind of word as the hit's. Things can take creatures when the verb works on both.
  const kinds = cls === 'object' && f.kind === 'art' && ON_ANYTHING.has(verb0) ? ['object', 'living'] : [cls];
  const pool = { living: CREATURES, object: OBJECTS, place: PLACES };
  const hot = themes.filter((t) => kinds.includes(t.cls)).map((t) => t.word);
  const nouns = [...new Set([...hot.slice(0, 4), ...kinds.flatMap((k) => pool[k])])]
    .filter((w) => !usedWord(w) && stem(w) !== stem(head(f.subject)));

  const verbList = f.kind === 'for' ? VERBS_FOR : !f.tail ? VERBS[cls] : MOTION_TAIL.test(f.tail) ? VERBS_MOTION : [];
  const hotV = verbList.length && !f.tail ? hotVerbs(latest, f, classOf(f.subject) || cls) : [];
  const verbs = [...new Set([...hotV, ...verbList])]
    .filter((v) => { const r = norm(v); return !used.some((u) => u.startsWith(r + ' ') || u.includes(` ${r} `)); })
    .filter((v) => norm(v) !== verb0);

  const subj = nouns.map((w) => ({ name: fill(f, 'subject', w), word: w, axis: 'subject' }));
  const verb = verbs.map((w) => ({ name: fill(f, 'verb', w), word: w, axis: 'verb' }));
  const [a, b] = side === 'verb' ? [verb, subj] : [subj, verb];
  const out = [];
  for (let i = 0; out.length < n && (i < a.length || i < b.length); i++) {
    // two from the side copies are winning on, then one from the other
    if (a[i * 2]) out.push(a[i * 2]);
    if (out.length < n && a[i * 2 + 1]) out.push(a[i * 2 + 1]);
    if (out.length < n && b[i]) out.push(b[i]);
  }
  return out.slice(0, n);
}

// ---------- fresh mixes ----------

// Each format with the kinds of theme that fit in front of it: "Monkey Tower Defense", "Bakery Tycoon".
const FORMATS = [
  ['Tower Defense', 'living'], ['RNG', 'living object'], ['Tycoon', 'place object'], ['Simulator', 'living object place'],
  ['Obby', 'living object place'], ['Incremental', 'living object'], ['Battlegrounds', 'living'], ['Evolution', 'living'],
  ['Clicker', 'living object'], ['Ragdoll', 'living'], ['Sandbox', 'living'], ['Duels', 'living'],
];

/** Game formats that are still getting new hits: a young game with 1K+ playing in the last month. */
export function hotFormats(latest) {
  const games = latest.games.filter((g) => g.playing > 0 && g.name);
  const out = [];
  const add = (label, test, make, fits, frame = false) => {
    const gs = games.filter((g) => test(norm(g.name))).sort((a, b) => b.playing - a.playing);
    if (gs.length < 2) return;
    const young = gs.filter((g) => (daysSince(g.created) ?? 9999) <= 60 && g.playing >= WORKING);
    if (!young.length) return;
    const newest = young.reduce((a, g) => (daysSince(g.created) < daysSince(a.created) ? g : a));
    const newestDays = daysSince(newest.created);
    if (newestDays > 30) return;
    out.push({ label, games: gs, young, newest, newestDays, playing: young.reduce((a, g) => a + g.playing, 0), make, has: test, fits, frame });
  };
  for (const [f, fits] of FORMATS) {
    const re = new RegExp(`\\b${f.toLowerCase()}\\b`);
    add(f, (n) => re.test(n), (t) => `${t.word} ${f}`, fits.split(' '));
  }
  // Name shapes that keep landing: "Run a ___", "Survive a ___". Used as context, not mixed.
  const verbs = new Map();
  for (const g of games) {
    const fr = frameOf(g.name);
    if (fr?.kind !== 'art' || fr.tail) continue;
    const v = tc(fr.action);
    if (!verbs.has(v)) verbs.set(v, fr.conn.toLowerCase() === 'the' ? 'The' : 'a');
  }
  for (const [v, conn] of verbs) {
    const re = new RegExp(`^${reEsc(v.toLowerCase())} (?:a|an|the|your|my) `);
    add(`${v} ${conn} ___`, (n) => re.test(n), (t) => (conn === 'The' ? `${v} The ${t.word}` : `${v} ${article(t.word, 'a')} ${t.word}`), [], true);
  }
  return out.sort((a, b) => b.young.length - a.young.length || b.playing - a.playing);
}

/** A hot theme in a format still getting new hits, where no game on the charts has both yet. */
export function mixes(latest, themes, formats, n = 10) {
  const games = latest.games.filter((g) => g.name);
  const out = [];
  for (const fm of formats.filter((x) => !x.frame).slice(0, 6)) {
    for (const t of themes.slice(0, 12)) {
      if (!fm.fits.includes(t.cls) || sig(fm.label).has(t.stem)) continue;
      const name = fm.make(t);
      if (games.some((g) => fm.has(norm(g.name)) && sig(g.name).has(t.stem))) continue;
      const strong = t.days <= 30 && fm.newestDays <= 21;
      out.push({ name, theme: t, format: fm, strong, score: Math.sqrt(t.playing) * (t.days <= 30 ? 1.5 : 1) + fm.young.length * 40 });
    }
  }
  out.sort((a, b) => b.score - a.score);
  const perFormat = new Map(), perTheme = new Map(), picked = [];
  for (const m of out) {
    if ((perFormat.get(m.format.label) || 0) >= 2 || (perTheme.get(m.theme.stem) || 0) >= 2) continue;
    perFormat.set(m.format.label, (perFormat.get(m.format.label) || 0) + 1);
    perTheme.set(m.theme.stem, (perTheme.get(m.theme.stem) || 0) + 1);
    picked.push(m);
    if (picked.length >= n) break;
  }
  return picked;
}

// ---------- is the name taken? ----------

const checks = new Map();

/**
 * Looks the name up on Roblox. exact: games with every word of the name.
 * close: games sharing all but one word, including the new one (word).
 */
export function checkName(name, word = null) {
  const key = norm(name);
  if (checks.has(key)) return checks.get(key);
  const p = (async () => {
    const need = [...sig(name)];
    const w = word ? stem(head(word)) : null;
    const judge = (list) => {
      const exact = [], close = [];
      for (const g of list) {
        const s = sig(g.name);
        const hits = need.filter((x) => s.has(x)).length;
        if (hits === need.length) exact.push(g);
        else if (need.length >= 3 && hits >= need.length - 1 && (!w || s.has(w))) close.push(g);
      }
      const by = (a, b) => b.playing - a.playing;
      return { exact: exact.sort(by), close: close.sort(by) };
    };
    const known = judge([...seen.values()]);
    if (known.exact.some((g) => g.playing >= WORKING)) return known;
    const r = judge(await cachedSearch(name, 1));
    const ids = new Set(r.exact.map((g) => g.id));
    for (const g of known.exact) if (!ids.has(g.id)) r.exact.push(g);
    return r;
  })();
  checks.set(key, p);
  p.catch(() => checks.delete(key));
  return p;
}

// ---------- Claude's ideas ----------

/**
 * Pulls "Name | what you do | why" lines out of a pasted Claude reply. Also takes
 * them as a Markdown table, numbered or bulleted, and skips header and divider rows.
 */
export function parseAiIdeas(text) {
  const out = [];
  const seen = new Set();
  for (const line of String(text || '').split('\n')) {
    const l = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/\*\*|`/g, '').trim();
    const parts = l.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const name = parts[0].replace(/^(?:name:\s*)/i, '').replace(/^["“]|["”]$/g, '').trim();
    if (!name || name.length > 60 || /^[\s:-]+$/.test(name) || /^(game\s+)?name$/i.test(name)) continue;
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, what: parts[1], why: parts[2] || '' });
  }
  return out.slice(0, 20);
}

/** What an idea is riding on, from the same data the rest of the page uses. */
export function relate(idea, { themes, formats, graded }) {
  const words = sig(`${idea.name} ${idea.what}`);
  // Wave lines go first: they say the most about timing.
  const good = [], warn = [], bad = [], hot = [];
  for (const t of themes.slice(0, 12)) if (words.has(t.stem)) hot.push(`${t.word}: ${quote(t.src.name)} is ${Math.floor(t.days)} days old with ${short(t.src.playing)} playing`);
  for (const fm of formats.slice(0, 8)) {
    const fs = [...sig(fm.label.replace('___', ''))];
    if (fs.length && fs.every((x) => words.has(x))) hot.push(`${fm.label}: ${fm.young.length} game${fm.young.length === 1 ? '' : 's'} under 2 months old with 1K+ playing`);
  }
  const fi = frameOf(idea.name);
  for (const c of graded) {
    if (!c.frame || !c.grade) continue;
    const f = c.frame;
    // Same shape: "Dig For Dinos" rides "Throw Food For Animals". Only the verb
    // matching ("Steal A Monkey" and "Steal An Egg") isn't the same game.
    const shape = fi && f.kind === 'for' && fi.kind === 'for' && frameClass(fi) === frameClass(f);
    // Same thing it's about, and for "Steal an Egg" names the same verb too.
    const about = words.has(stem(head(f.subject))) && (f.kind === 'for' || words.has(stem(norm(f.action).split(' ')[0])));
    if (!shape && !about) continue;
    const g = c.grade.v.group;
    const text = `${shape ? 'Same shape as ' : ''}${quote(c.hit.name)}${shape ? ':' : ' copies:'} ${c.grade.v.text.toLowerCase()}${g === 'soon' ? ', so only if you finish fast' : ''}`;
    (g === 'late' ? bad : g === 'soon' ? warn : good).push(text);
  }
  const uniq = (a, n) => [...new Set(a)].slice(0, n);
  return { good: uniq([...good, ...hot], 3), warn: uniq(warn, 2), bad: uniq(bad, 2) };
}
