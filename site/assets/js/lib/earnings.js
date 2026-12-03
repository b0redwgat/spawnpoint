// Rough earnings estimates. Roblox does not publish revenue, so this is a
// model: average concurrent players x hours x Robux per player-hour.
// The default rate (4 R$ per player-hour) comes from Roblox's yearly totals:
// about $0.0126 paid to developers per engagement hour, at the DevEx rate.
// Change it in Settings.

import { getSettings } from './store.js';

/** Whole days the spark covers: one point per 6 hours, at most 7 days. 0 means under a day. */
export function sparkDays(g) {
  return Math.min(7, Math.floor((g.spark || []).length / 4));
}

export function avgPlayers(g) {
  const s = (g.spark || []).filter((v) => v != null);
  if (s.length >= 4) return s.reduce((a, b) => a + b, 0) / s.length;
  return g.playing || 0;
}

export function estimate(g) {
  const st = getSettings();
  const rate = Number(st.robuxPerPlayerHour) || 4;
  const devex = Number(st.devexRate) || 0.0038;
  const topEarner = !!g.ranks?.['top-earning'];
  const mult = topEarner ? 1.75 : 1;
  const players = avgPlayers(g);
  const robuxMonth = players * 24 * 30 * rate * mult;
  const usdMonth = robuxMonth * devex;
  return {
    players, rate, mult, topEarner, devex,
    basis: (g.spark || []).filter((v) => v != null).length >= 4 ? `${Math.max(1, sparkDays(g))}-day average players` : 'players right now',
    robuxMonth, usdMonth, usdYear: usdMonth * 12, low: usdMonth * 0.5, high: usdMonth * 2,
    robuxDay: robuxMonth / 30,
  };
}
