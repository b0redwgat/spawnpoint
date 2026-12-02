// Early signals: young games that are gaining players, and copycat waves
// (a fresh hit with games from other studios copying it).

import { daysSince } from './format.js';
import { allTrends } from './trends.js';

// Total visits per current player. A game that only just took off has few visits
// for how many people are in it right now, even if the place itself is old.
const LATE_VPP = 1500;
const COPY_WINDOW_DAYS = 120;

export const creatorKey = (g) => g.creator?.id ?? g.creator?.name ?? `g${g.id}`;
export const visitsPerPlayer = (g) => (g.visits && g.playing ? g.visits / g.playing : null);

/** Hours of hourly history behind the data, 0 when it was loaded live. */
export const historyHours = (latest) => (latest.source === 'github' ? latest.hoursTracked || 0 : 0);

/** When the game first showed up on the charts, if that happened after tracking started. */
export function firstSeen(latest, g) {
  if (!g.first || !latest.trackingSince) return null;
  const t = new Date(g.first).getTime();
  return t - new Date(latest.trackingSince).getTime() > 3 * 3600000 ? t : null;
}

/**
 * Games made in the last `maxAge` days, plus older places that only just took off.
 * Each row: { g, age, vpp, late, seen, week, day }.
 */
export function breakouts(latest, { maxAge = 90, minPlaying = 300 } = {}) {
  const out = [];
  for (const g of latest.games) {
    if (!g.name || (g.playing || 0) < minPlaying) continue;
    const age = daysSince(g.created);
    const vpp = visitsPerPlayer(g);
    const young = age != null && age <= maxAge;
    const late = !young && vpp != null && vpp < LATE_VPP;
    if (!young && !late) continue;
    out.push({
      g, age, vpp, late,
      seen: firstSeen(latest, g),
      week: g.g7 != null && g.g7d >= 2 ? g.g7 : null,
      day: g.g24 ?? null,
    });
  }
  return out;
}

export const BREAKOUT_SORTS = {
  week: { label: 'Up this week', key: (r) => r.week },
  day: { label: 'Up today', key: (r) => r.day },
  players: { label: 'Most players', key: (r) => r.g.playing },
  newest: { label: 'Newest', key: (r) => (r.age == null ? null : -r.age) },
};

export function sortBreakouts(rows, sort) {
  const key = (BREAKOUT_SORTS[sort] || BREAKOUT_SORTS.players).key;
  return [...rows].sort((a, b) => {
    const ka = key(a), kb = key(b);
    if (ka == null && kb == null) return b.g.playing - a.g.playing;
    if (ka == null) return 1;
    if (kb == null) return -1;
    return kb - ka || b.g.playing - a.g.playing;
  });
}

/** The best default sort for how much history there is. */
export function defaultBreakoutSort(latest) {
  const h = historyHours(latest);
  return h >= 72 ? 'week' : h >= 26 ? 'day' : 'players';
}

/**
 * Copycat waves: keyword trends whose top game is fresh and where other studios
 * have made games with the same words in the name since it came out.
 */
export function waves(latest) {
  // One wave per hit: a hit that tops several words ("Throw", "Animals") gets one
  // card with the copies from all of them.
  const byHit = new Map();
  for (const t of allTrends(latest).keywords) {
    const hit = t.games[0];
    const hitAge = daysSince(hit.created);
    const vpp = visitsPerPlayer(hit);
    if (!((hitAge != null && hitAge <= 180) || (vpp != null && vpp < LATE_VPP))) continue;
    const hitMade = hit.created ? new Date(hit.created).getTime() : 0;
    const ck = creatorKey(hit);
    const copies = t.games.filter((g) => {
      if (g === hit || creatorKey(g) === ck || !g.created) return false;
      const made = new Date(g.created).getTime();
      return made > hitMade && daysSince(g.created) <= COPY_WINDOW_DAYS;
    });
    if (copies.length < 2) continue;
    let w = byHit.get(hit.id);
    if (!w) byHit.set(hit.id, (w = { hit, hitAge, words: [], copies: new Map() }));
    w.words.push({ t, playing: copies.reduce((a, g) => a + (g.playing || 0), 0) });
    for (const g of copies) w.copies.set(g.id, g);
  }
  const out = [];
  for (const { hit, hitAge, words, copies: set } of byHit.values()) {
    words.sort((a, b) => b.playing - a.playing);
    const copies = [...set.values()].sort((a, b) => (b.playing || 0) - (a.playing || 0));
    const copyPlaying = copies.reduce((a, g) => a + (g.playing || 0), 0);
    const working = copies.filter((g) => g.playing >= 1000).length;
    const recent = copies.filter((g) => daysSince(g.created) <= 30).length;
    const stage = copies.length >= 10 ? { text: 'Getting crowded', cls: 'warn' }
      : working === 0 ? { text: 'Copies just starting', cls: 'accent' }
      : { text: 'Copies are working', cls: 'up' };
    out.push({ t: words[0].t, labels: words.map((x) => x.t.label), hit, hitAge, copies, copyPlaying, working, recent, stage });
  }
  return out.sort((a, b) => b.copyPlaying - a.copyPlaying);
}
