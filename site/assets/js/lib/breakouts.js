// Early signals: young games that are gaining players.
// Copycat waves live in copies.js.

import { daysSince } from './format.js';
import { copyGraph, firstSeen, tookOffLate, creatorKey } from './copies.js';

export { creatorKey, firstSeen, tookOffLate };
export { waves, allWaves, copyOf } from './copies.js';

/** Hours of hourly history behind the data, 0 when it was loaded live. */
export const historyHours = (latest) => (latest.source === 'github' ? latest.hoursTracked || 0 : 0);

/**
 * Games made in the last `maxAge` days, plus games in old places that only just
 * took off (most of their visits are recent).
 * Each row: { g, age, late, seen, week, day, start, copy }
 *   start: players per day since it came out
 *   copy:  the game it copies, if it does
 */
export function breakouts(latest, { maxAge = 30, minPlaying = 500 } = {}) {
  const gr = copyGraph(latest);
  const out = [];
  for (const g of latest.games) {
    if (!g.name || (g.playing || 0) < minPlaying) continue;
    const age = daysSince(g.created);
    const late = tookOffLate(g);
    if (!late && (age == null || age > maxAge)) continue;
    out.push({
      g, age, late,
      seen: firstSeen(latest, g),
      week: g.g7 != null && g.g7d >= 2 ? g.g7 : null,
      day: g.g24 ?? null,
      start: late ? null : g.playing / Math.max(1, age),
      copy: gr.parentOf(g.id),
    });
  }
  return out;
}

export const BREAKOUT_SORTS = {
  start: { label: 'Fastest start', key: (r) => r.start, title: 'Players per day since it came out' },
  day: { label: 'Up today', key: (r) => r.day },
  week: { label: 'Up this week', key: (r) => r.week },
  players: { label: 'Most players', key: (r) => r.g.playing },
};

export function sortBreakouts(rows, sort) {
  const key = (BREAKOUT_SORTS[sort] || BREAKOUT_SORTS.start).key;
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
  return h >= 72 ? 'week' : h >= 26 ? 'day' : 'start';
}
