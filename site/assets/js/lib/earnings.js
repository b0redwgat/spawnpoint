// Rough earnings estimates. Roblox does not publish revenue, so this is a
// model: average players x hours x Robux per player-hour.
//
// The typical rate (R$ 0.4 per player-hour) is about the middle of what
// developers have shared about their own games: a game with 1,500 average
// players selling developer products made about R$ 0.7, games that barely
// sell anything R$ 0.02 to 0.12, and guides put 500 to 50K player games at
// R$ 0.1 to 1. Change it in Settings.
//
// Roblox's yearly totals work out to about R$ 3.3 per player-hour across the
// whole platform. That only adds up if the biggest sellers make several times
// the typical rate, so games on the Top Earning chart get TOP_MULT times it.
// Either way the real number could be a third of the estimate or 3 times it.

import { getSettings } from './store.js';

export const TOP_MULT = 7.5;
const SPREAD = 3;

/** Whole days the spark covers: one point per 6 hours, at most 7 days. 0 means under a day. */
export function sparkDays(g) {
  return Math.min(7, Math.floor((g.spark || []).length / 4));
}

const sparkVals = (g) => (g.spark || []).filter((v) => v != null);

export function avgPlayers(g) {
  const s = sparkVals(g);
  if (s.length >= 4) return s.reduce((a, b) => a + b, 0) / s.length;
  return g.playing || 0;
}

/** A rate as people write it: 0.13, 0.4, 3. */
export function rateText(r) {
  return String(Math.round(r * 100) / 100);
}

export function estimate(g) {
  const st = getSettings();
  const base = Number(st.earnRate) || 0.4;
  const devex = Number(st.devexRate) || 0.0038;
  const topEarner = !!g.ranks?.['top-earning'];
  const rate = topEarner ? base * TOP_MULT : base;
  const averaged = sparkVals(g).length >= 4;
  const players = avgPlayers(g);
  const robuxMonth = players * 24 * 30 * rate;
  const usdMonth = robuxMonth * devex;
  return {
    players, base, rate, topEarner, devex, averaged,
    basis: averaged ? `${Math.max(1, sparkDays(g))}-day average players` : 'players right now',
    robuxMonth, usdMonth, usdYear: usdMonth * 12,
    low: usdMonth / SPREAD, high: usdMonth * SPREAD, lowRate: rate / SPREAD, highRate: rate * SPREAD,
    robuxDay: robuxMonth / 30,
  };
}
