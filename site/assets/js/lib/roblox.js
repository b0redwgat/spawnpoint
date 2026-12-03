// Live Roblox lookups from the browser. Roblox's own API blocks other websites,
// so requests go through roproxy.com, a public mirror that allows browser calls.

import { clip } from './util.js';

const PROXY = 'roproxy.com';
const api = (sub, path) => `https://${sub}.${PROXY}${path}`;
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

async function get(url, opts = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, opts);
      if (r.status === 429 || r.status >= 500) throw Object.assign(new Error(`Roblox is busy (HTTP ${r.status})`), { retry: true });
      if (!r.ok) throw Object.assign(new Error(`Roblox returned HTTP ${r.status}`), { status: r.status });
      return await r.json();
    } catch (e) {
      last = e;
      if (!e.retry && e.status) break;
      await new Promise((res) => setTimeout(res, 700 * (i + 1) * (e.retry ? 2 : 1)));
    }
  }
  throw last;
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch { out[k] = null; } }
  }));
  return out;
}

export async function placeToUniverse(placeId) {
  const j = await get(api('apis', `/universes/v1/places/${placeId}/universe`));
  if (!j.universeId) throw new Error('No game found for that place ID.');
  return j.universeId;
}

/** Raw game details for universe ids, in the same shape the data job stores. */
export async function getGames(ids) {
  const out = [];
  await pool(chunk(ids, 50), 3, async (c) => {
    const j = await get(api('games', `/v1/games?universeIds=${c.join(',')}`));
    out.push(...(j.data || []).filter((g) => g.id));
  });
  return out;
}

export async function getVotes(id) {
  const j = await get(api('games', `/v1/games/${id}/votes`));
  return { up: j.upVotes || 0, down: j.downVotes || 0 };
}

export async function getVotesMany(ids) {
  const map = new Map();
  const res = await pool(ids, 4, (id) => getVotes(id));
  ids.forEach((id, i) => res[i] && map.set(id, res[i]));
  return map;
}

export async function getIcons(ids, size = '256x256') {
  const map = new Map();
  await pool(chunk(ids, 100), 2, async (c) => {
    const j = await get(api('thumbnails', `/v1/games/icons?universeIds=${c.join(',')}&returnPolicy=PlaceHolder&size=${size}&format=Png&isCircular=false`));
    for (const t of j.data || []) if (t.imageUrl) map.set(t.targetId, t.imageUrl);
  });
  return map;
}

export async function getThumbs(id) {
  const j = await get(api('thumbnails', `/v1/games/multiget/thumbnails?universeIds=${id}&countPerUniverse=10&defaults=false&size=768x432&format=Png&isCircular=false`));
  return (j.data?.[0]?.thumbnails || []).filter((t) => t.imageUrl).map((t) => t.imageUrl);
}

/** Screenshot urls for many games: Map id -> [url]. One call per 25 games. */
export async function getThumbsMany(ids) {
  const map = new Map();
  await pool(chunk(ids, 25), 2, async (c) => {
    const j = await get(api('thumbnails', `/v1/games/multiget/thumbnails?universeIds=${c.join(',')}&countPerUniverse=10&defaults=false&size=768x432&format=Png&isCircular=false`));
    for (const d of j.data || []) map.set(d.universeId, (d.thumbnails || []).filter((t) => t.imageUrl).map((t) => t.imageUrl));
  });
  return map;
}

export async function getBadgeCount(id) {
  let cursor = '', n = 0;
  for (let p = 0; p < 3; p++) {
    const j = await get(api('badges', `/v1/universes/${id}/badges?limit=100&sortOrder=Asc${cursor ? '&cursor=' + cursor : ''}`));
    n += (j.data || []).length;
    cursor = j.nextPageCursor;
    if (!cursor) break;
  }
  return n;
}

export async function getPasses(id) {
  const j = await get(api('apis', `/game-passes/v1/universes/${id}/game-passes?passView=Full&pageSize=100`));
  return (j.gamePasses || []).map((p) => ({ id: p.id, name: p.displayName || p.name, price: p.price, forSale: p.isForSale }));
}

/** Roblox search, 40 games a page. Search leaves creatorName blank, so use getGames for that. */
export async function search(query, { pages = 1 } = {}) {
  const sid = crypto.randomUUID();
  const seen = new Set();
  const out = [];
  let token = '';
  for (let p = 0; p < pages; p++) {
    let j;
    try { j = await get(api('apis', `/search-api/omni-search?searchQuery=${encodeURIComponent(query)}&sessionId=${sid}&pageType=all${token ? '&pageToken=' + encodeURIComponent(token) : ''}`)); }
    catch (e) { if (p === 0) throw e; break; }
    for (const group of j.searchResults || []) {
      if (group.contentGroupType !== 'Game') continue;
      for (const c of group.contents || []) {
        if (!c.universeId || seen.has(c.universeId)) continue;
        seen.add(c.universeId);
        out.push({ id: c.universeId, place: c.rootPlaceId, name: c.name, playing: c.playerCount, up: c.totalUpVotes, down: c.totalDownVotes, creator: c.creatorName || null, sponsored: c.isSponsored });
      }
    }
    token = j.nextPageToken;
    if (!token) break;
  }
  return out.filter((g) => !g.sponsored);
}

/** Fills in creator and created date on search results (one games API call per 50). */
export async function addDetails(results) {
  const d = await getGames(results.map((r) => r.id)).catch(() => []);
  const by = new Map(d.map((x) => [x.id, x]));
  return results.map((r) => {
    const x = by.get(r.id);
    return x ? { ...r, creator: x.creator?.name || r.creator, created: x.created, playing: x.playing ?? r.playing } : r;
  });
}

export async function userByName(name) {
  const j = await get(api('users', '/v1/usernames/users'), {
    // text/plain keeps this a "simple" request: the proxy does not answer CORS preflights for POST.
    method: 'POST', headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ usernames: [name.trim()], excludeBannedUsers: true }),
  });
  const u = j.data?.[0];
  if (!u) throw new Error(`No Roblox user called "${name}".`);
  return u;
}

/** kind: 'avatar' (full body), 'bust' or 'headshot'. Transparent PNG. */
export async function avatarUrl(userId, kind = 'avatar') {
  const path = kind === 'bust' ? 'avatar-bust' : kind === 'headshot' ? 'avatar-headshot' : 'avatar';
  const size = kind === 'avatar' ? '720x720' : '420x420';
  for (let i = 0; i < 6; i++) {
    const j = await get(api('thumbnails', `/v1/users/${path}?userIds=${userId}&size=${size}&format=Png&isCircular=false`));
    const t = j.data?.[0];
    if (t?.state === 'Completed' && t.imageUrl) return t.imageUrl;
    await new Promise((r) => setTimeout(r, 1500)); // thumbnail still rendering
  }
  throw new Error('Roblox has not rendered that avatar yet. Try again in a minute.');
}

/** Work out what a pasted thing is: a game link, an id, or a search. */
export function parseInput(str) {
  const s = String(str || '').trim();
  if (!s) return null;
  let m = s.match(/experiences\/(\d+)/);
  if (m) return { type: 'universe', value: Number(m[1]) };
  m = s.match(/roblox\.com\/(?:[a-z]{2}\/)?games\/(\d+)/i) || s.match(/placeId=(\d+)/i);
  if (m) return { type: 'place', value: Number(m[1]) };
  if (/roblox\.com\/share/i.test(s)) return { type: 'share' };
  if (/^\d{4,}$/.test(s)) return { type: 'id', value: Number(s) };
  return { type: 'search', value: s };
}

/** Returns { id } for a single game, or { results } for a search. */
export async function resolveGame(str) {
  const p = parseInput(str);
  if (!p) throw new Error('Paste a game link or type its name.');
  if (p.type === 'share') throw new Error('Share links need a Roblox login to open. Open the link, then copy the address from the game page instead.');
  if (p.type === 'universe') return { id: p.value };
  if (p.type === 'place') return { id: await placeToUniverse(p.value) };
  if (p.type === 'id') {
    try { return { id: await placeToUniverse(p.value) }; }
    catch { return { id: p.value }; } // probably already a universe id
  }
  return { results: await addDetails((await search(p.value)).slice(0, 20)) };
}

/** Full live record for one game, matching the data-job shape. */
export async function liveGame(id) {
  const [details] = await getGames([id]);
  if (!details || !details.name || details.name === '[TITLE UNAVAILABLE]') throw new Error('That game is private, deleted or does not exist.');
  const [votes, icons] = await Promise.all([getVotes(id).catch(() => ({ up: 0, down: 0 })), getIcons([id], '512x512').catch(() => new Map())]);
  return fromDetails(details, votes, icons.get(id));
}

export function fromDetails(g, votes = {}, icon = null) {
  return {
    id: g.id, place: g.rootPlaceId, name: g.name,
    creator: { id: g.creator?.id, name: g.creator?.name, type: g.creator?.type, verified: !!g.creator?.hasVerifiedBadge },
    playing: g.playing || 0, visits: g.visits, favs: g.favoritedCount, up: votes.up || 0, down: votes.down || 0,
    created: g.created, updated: g.updated, maxPlayers: g.maxPlayers, price: g.price,
    g1: g.genre_l1 || null, g2: g.genre_l2 || null, desc: g.description || '', icon,
    g24: null, g7: null, g7d: 0, spark: [],
  };
}

export const gameUrl = (g) => `https://www.roblox.com/games/${g.place || ''}`;
export const dashboardUrl = (g) => `https://create.roblox.com/dashboard/creations/experiences/${g.id}/overview`;

/** Live chart data (used when the hourly GitHub data is not there yet). */
export async function liveCharts(onProgress = () => {}) {
  const sid = crypto.randomUUID();
  const qs = `sessionId=${sid}&device=computer&country=all`;
  const sorts = [];
  let token = '';
  for (let page = 0; page < 8; page++) {
    onProgress(`Loading Roblox charts (${sorts.length})…`);
    const j = await get(api('apis', `/explore-api/v1/get-sorts?${qs}${token ? '&sortsPageToken=' + encodeURIComponent(token) : ''}`));
    for (const s of j.sorts || []) if (s.contentType === 'Games' && s.games?.length) sorts.push({ id: s.sortId, name: s.sortDisplayName, games: s.games });
    token = j.nextSortsPageToken;
    if (!token) break;
  }
  const info = new Map();
  for (const s of sorts) for (const g of s.games) if (!info.has(g.universeId)) info.set(g.universeId, g);
  const ids = [...info.keys()];
  onProgress(`Loading ${ids.length} games…`);
  const [details, icons] = await Promise.all([getGames(ids).catch(() => []), getIcons(ids).catch(() => new Map())]);
  const byId = new Map(details.map((d) => [d.id, d]));
  const games = ids.map((id) => {
    const e = info.get(id);
    const d = byId.get(id);
    const g = d ? fromDetails(d, { up: e.totalUpVotes, down: e.totalDownVotes }, icons.get(id)) : {
      id, place: e.rootPlaceId, name: e.name, creator: null, playing: e.playerCount, up: e.totalUpVotes, down: e.totalDownVotes,
      g1: e.genreL1, g2: null, icon: icons.get(id), g24: null, g7: null, g7d: 0, spark: [],
    };
    g.playing = d?.playing ?? e.playerCount ?? 0;
    g.maturity = e.contentMaturity;
    g.desc = clip(g.desc, 320);
    return g;
  });
  return {
    updatedAt: new Date().toISOString(), trackingSince: null, hoursTracked: 0,
    sorts: sorts.map((s) => ({ id: s.id, name: s.name, ids: s.games.map((g) => g.universeId) })),
    games: games.sort((a, b) => b.playing - a.playing),
  };
}
