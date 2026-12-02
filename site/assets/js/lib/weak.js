// Weak game, real demand: games with real players that players don't rate.
// Lots of people want the game, the game itself is bad, and not many others
// make it. A better made version with a new skin has a shot.

import { daysSince, likeRatio } from './format.js';
import { median } from './util.js';
import { copyGraph, tokens, match } from './copies.js';
import { allTrends } from './trends.js';

const MIN_PLAYING = 2000;
const MAX_AGE = 365;
const MIN_VOTES = 200;      // fewer votes than this and the like ratio is noise
const MIN_VISITS = 50000;   // same for favorites
const MAX_RIVALS = 2;

let cache = null;

/**
 * Each row: { g, lr, fav, rivals, crowd, reasons: [{ text, tip }], score }
 *   fav:    favorites per visit, as a share of what's typical (1 = typical)
 *   rivals: other studios' games with the same name shape and 1K+ playing
 *   crowd:  studios with a new 1K+ game in the busiest game type it's in
 */
export function weakGames(latest) {
  if (cache?.latest === latest) return cache.rows;
  const gr = copyGraph(latest);
  const pool = latest.games.filter((g) => g.name && g.playing >= MIN_PLAYING && (daysSince(g.created) ?? 9999) <= MAX_AGE);
  const favRate = (g) => (g.visits >= MIN_VISITS ? g.favs / g.visits : null);
  const typical = median(pool.map(favRate).filter((x) => x != null));
  const ck = (g) => g.creator?.id ?? g.creator?.name ?? g.id;
  const midLikes = Math.round(100 * (median(latest.games.filter((g) => g.up + g.down >= MIN_VOTES).map(likeRatio)) ?? 0.89));

  const big = latest.games.filter((g) => g.name && g.playing >= 1000).map((g) => ({ g, t: tokens(g.name) }));
  const types = new Map(); // game id -> busiest keyword trend it's in
  for (const t of allTrends(latest).keywords) {
    for (const g of t.games) if (!types.has(g.id) || types.get(g.id).fresh < t.fresh) types.set(g.id, t);
  }

  const rows = [];
  for (const g of pool) {
    if (gr.parentOf(g.id)) continue; // a copy: its original is the real idea
    const reasons = [];
    let score = 0, core = false;
    const votes = (g.up || 0) + (g.down || 0);
    const lr = votes >= MIN_VOTES ? likeRatio(g) : null;
    if (lr != null && lr < 0.8) {
      const bad = lr < 0.7;
      score += bad ? 2 : 1; core = true;
      reasons.push({ text: `${Math.round(lr * 100)}% likes`, tip: `${Math.round(lr * 100)}% of ${votes.toLocaleString()} votes are likes. Half the games on the charts are at ${midLikes}% or more.` });
    }
    const fr = favRate(g);
    const fav = fr != null && typical ? fr / typical : null;
    if (fav != null && fav < 0.6) {
      score += 1; core = true;
      reasons.push({ text: 'Few favorites', tip: `Gets ${Math.round(fav * 100)}% of the favorites per visit that's typical for games on the charts. People try it and don't come back.` });
    }
    if (!core) continue;
    if (g.creator?.type === 'User') { score += 1; reasons.push({ text: 'Solo dev', soft: true, tip: `Made by one person (${g.creator.name}), not a studio group.` }); }
    const stale = daysSince(g.updated);
    if (stale != null && stale > 30) { score += 1; reasons.push({ text: `No update in ${Math.floor(stale)} days`, tip: 'Nobody is fixing it.' }); }
    if ((g.desc || '').trim().length < 80) { score += 0.5; reasons.push({ text: 'Bare description', soft: true, tip: 'The description is a line or less. Not much effort went into the page.' }); }
    if (score < 2) continue;

    const t = tokens(g.name);
    const rivals = new Set(), similar = [];
    for (const h of big) if (h.g.id !== g.id && ck(h.g) !== ck(g) && match(t, h.t)) { rivals.add(ck(h.g)); similar.push(h.g); }
    const type = types.get(g.id);
    const crowd = type?.fresh || 0;
    if (rivals.size > MAX_RIVALS || crowd >= 8) continue;
    rows.push({ g, lr, fav, rivals: rivals.size, similar, crowd, type: type?.label || null, reasons, score, midLikes });
  }
  // Most demand first: a 30K game made badly is worth more than a 2K one.
  rows.sort((a, b) => b.g.playing - a.g.playing);
  cache = { latest, rows };
  return rows;
}

/** A prompt asking Claude to work out the game's loop and reskin it. */
export function reskinPrompt(row) {
  const g = row.g;
  const similar = row.similar.slice(0, 4);
  const days = Math.floor(daysSince(g.created) ?? 0);
  const lines = [
    `This Roblox game has real players but players don't rate it:`,
    `Name: "${g.name}"`,
    `Made by: ${g.creator?.name || 'unknown'}${g.creator?.type === 'User' ? ' (one person)' : ''}`,
    `${g.playing.toLocaleString()} playing right now, ${g.visits?.toLocaleString() || '?'} visits, ${days} days old.`,
    row.lr != null ? `Like ratio: ${Math.round(row.lr * 100)}% (half the games on the charts are ${row.midLikes}% or more).` : '',
    row.fav != null ? `Favorites per visit: ${Math.round(row.fav * 100)}% of what a game this size usually gets.` : '',
    g.g2 || g.g1 ? `Roblox genre: ${g.g2 || g.g1}.` : '',
    `Description from the game page:\n"""\n${(g.desc || '(empty)').slice(0, 900)}\n"""`,
    similar.length ? `Other games on the charts with a similar name: ${similar.map((s) => `"${s.name}" (${s.playing.toLocaleString()} playing)`).join(', ')}.` : 'No other game on the charts has a similar name.',
    '',
    'An example of what I mean by a reskin: a badly made pickaxe merge game had about 30K players. Someone made the same merge loop with chickens you sell to a farmer for eggs, made it properly, and it was on the charts two weeks later.',
  ].filter((l) => l !== '');
  return `${lines.join('\n')}

1. In 2 or 3 sentences, say what the core loop of this game probably is (what the player does over and over and what they get for it), going by the name and description.
2. Give 6 reskins that keep that loop but change the theme. Pick themes kids on Roblox already like. Short clickable names, 2 to 4 words.
Put the 6 in one code block, one per line, exactly like this:
Name | the theme and what you do, in one sentence | why it would beat the original, in one sentence
3. List the 5 things most likely making the original feel bad, and what to do instead. Keep each one to a line.`;
}
