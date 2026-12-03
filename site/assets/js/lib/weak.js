// Big games with almost no copies: lots of people play them and at most 2 other
// studios have a game with the same name shape at 1K+. The idea is to take the loop, make it
// properly and give it a new skin (a badly made pickaxe merge game at 30K
// players became a chicken merge game that was on the charts two weeks later).
//
// Whether a game is badly made can't be read from the numbers. A game can have
// a 95% like ratio and still be bad, and big games often have only 2 or 3
// screenshots. So nothing here grades quality: the page shows each game's
// screenshots and you judge them. Only facts that can be checked get a label.

import { daysSince } from './format.js';
import { copyGraph, tokens, match } from './copies.js';
import { allTrends } from './trends.js';
import { getThumbsMany } from './roblox.js';
import { loadImage, labGrid, rankRow } from './analyze.js';

const MIN_PLAYING = 3000;
const MAX_AGE = 365;
const MAX_RIVALS = 2;   // other studios' games with the same name shape at 1K+
const MAX_CROWD = 8;    // studios with a new 1K+ game in its busiest game type
const PEERS = 5;        // biggest games in the same genre to compare the icon with

let cache = null;

const ck = (g) => g.creator?.id ?? g.creator?.name ?? g.id;
const genreOf = (g) => g.g2 || g.g1 || null;

/**
 * Each row: { g, genre, genreCount, rivals, similar, crowd, type, facts, peers }
 *   genreCount: other games in the same Roblox genre with 1K+ playing
 *   facts:      [{ text, tip, soft }] labels that are simply true
 * Verified studios are left out: they're rarely the badly made kind.
 */
export function weakGames(latest) {
  if (cache?.latest === latest) return cache.rows;
  const gr = copyGraph(latest);
  const big = latest.games.filter((g) => g.name && g.playing >= 1000);
  const bigT = big.map((g) => ({ g, t: tokens(g.name) }));
  const byGenre = new Map();
  for (const g of big) { const k = genreOf(g); if (k) (byGenre.get(k) || byGenre.set(k, []).get(k)).push(g); }
  for (const list of byGenre.values()) list.sort((a, b) => b.playing - a.playing);
  const types = new Map(); // game id -> busiest keyword trend it's in
  for (const t of allTrends(latest).keywords) {
    for (const g of t.games) if (!types.has(g.id) || types.get(g.id).fresh < t.fresh) types.set(g.id, t);
  }

  const rows = [];
  for (const g of latest.games) {
    if (!g.name || g.playing < MIN_PLAYING || (daysSince(g.created) ?? 9999) > MAX_AGE) continue;
    if (gr.parentOf(g.id) || g.creator?.verified) continue; // a copy's original is the real idea
    const t = tokens(g.name);
    const rivals = new Set(), similar = [];
    for (const h of bigT) if (h.g.id !== g.id && ck(h.g) !== ck(g) && match(t, h.t)) { rivals.add(ck(h.g)); similar.push(h.g); }
    const type = types.get(g.id);
    const crowd = type?.fresh || 0;
    if (rivals.size > MAX_RIVALS || crowd >= MAX_CROWD) continue;

    const genre = genreOf(g);
    const same = (genre && byGenre.get(genre)) || [];
    const others = same.filter((h) => h.id !== g.id && ck(h) !== ck(g));
    const facts = [];
    if (g.creator?.type === 'User') facts.push({ text: 'Solo dev', soft: true, tip: `Made on a personal account (${g.creator.name}), not a studio group.` });
    const stale = daysSince(g.updated);
    if (stale != null && stale > 30) facts.push({ text: `No update in ${Math.floor(stale)} days`, tip: `Last updated ${Math.floor(stale)} days ago and still has ${g.playing.toLocaleString()} playing.` });
    const desc = (g.desc || '').trim().length;
    if (desc < 80) facts.push({ text: 'Short description', soft: true, tip: desc ? `The description is ${desc} characters long.` : 'The description is empty.' });
    rows.push({ g, genre, genreCount: others.length, rivals: rivals.size, similar, crowd, type: type?.label || null, facts, peers: others.slice(0, PEERS) });
  }
  // Most demand first: a 30K game is worth more than a 3K one.
  rows.sort((a, b) => b.g.playing - a.g.playing);
  cache = { latest, rows };
  return rows;
}

const grids = new Map();
const grid = (url) => {
  if (!url) return Promise.resolve(null);
  if (!grids.has(url)) grids.set(url, loadImage(url).then((im) => labGrid(im)).catch(() => null));
  return grids.get(url);
};

/**
 * Adds what needs a live lookup to the rows: screenshots (row.shots) and how the
 * icon does next to the biggest games in its genre (row.icon = { rank, of }).
 * Calls onRow(row) as each one is ready.
 */
export async function addLooks(rows, onRow = () => {}) {
  const need = rows.filter((r) => !r.shots);
  const shots = await getThumbsMany(need.map((r) => r.g.id)).catch(() => null);
  await Promise.all(need.map(async (r) => {
    // null: the lookup failed, so it's unknown, not "no screenshots".
    r.shots = shots?.has(r.g.id) ? shots.get(r.g.id) : null;
    if (r.peers.length >= 2 && !r.icon) {
      const [mine, ...peers] = await Promise.all([grid(r.g.icon), ...r.peers.map((p) => grid(p.icon))]);
      const ok = peers.filter(Boolean);
      if (mine && ok.length >= 2) {
        const ranked = rankRow([mine, ...ok]);
        r.icon = { rank: ranked[0].rank.pull, of: ok.length + 1 };
        const ahead = r.icon.rank - 1;
        if (r.icon.rank > Math.ceil(r.icon.of / 2)) {
          const than = ahead === ok.length ? `all ${ok.length} of the biggest` : `${ahead} of the ${ok.length} biggest`;
          r.facts.push({ text: `Plainer icon than top ${r.genre} games`, tip: `Its icon catches the eye less than ${than} ${r.genre} games on the charts. A sharper icon alone could win clicks.` });
        }
      }
    }
    onRow(r);
  }));
}

/** A prompt asking Claude to work out the game's loop and reskin it. */
export function reskinPrompt(row) {
  const g = row.g;
  const similar = row.similar.slice(0, 4);
  const days = Math.floor(daysSince(g.created) ?? 0);
  const lines = [
    'This Roblox game has lots of players and few games like it:',
    `Name: "${g.name}"`,
    `Made by: ${g.creator?.name || 'unknown'}${g.creator?.type === 'User' ? ' (one person)' : ''}`,
    `${g.playing.toLocaleString()} playing right now, ${g.visits?.toLocaleString() || '?'} visits, ${days} days old.`,
    row.genre ? `Roblox genre: ${row.genre}. ${row.genreCount} other ${row.genre} games on the charts have 1K+ playing.` : '',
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
3. List 5 things a better made version would need to beat the original (look, first minute, progression, icon), one line each. Say it if you're guessing because the description doesn't tell you.`;
}
