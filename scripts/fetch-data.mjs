#!/usr/bin/env node
// Spawnpoint data job.
// Pulls Roblox chart data, keeps a rolling player-count history, and writes
// the JSON files the site reads. GitHub Actions runs it every hour.
//
// Usage: node scripts/fetch-data.mjs [outDir]          (default: site/data)
//   PREV_STATE_URL   URL of the last deployed data/state.json (used in Actions)
//   PREV_STATE_FILE  path to a previous state.json (local runs; defaults to outDir/state.json)

import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'site', 'data'));

const HOUR = 3600_000;
const KEEP_HOURS = 24 * 8;          // hourly points kept (8 days, enough for week-over-week)
const KEEP_DAYS = 120;              // daily averages kept
const PRUNE_AFTER_HOURS = 24 * 14;  // forget games we have not seen for 2 weeks (unless tracked)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

async function getJSON(url, opts = {}, tries = 5) {
  for (let i = 0; i < tries; i++) {
    let limited = false;
    try {
      const res = await fetch(url, {
        ...opts,
        headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; spawnpoint-data/1.0)', ...(opts.headers || {}) },
      });
      limited = res.status === 429;
      if (limited || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) { const e = new Error(`HTTP ${res.status} for ${url}`); e.status = res.status; e.fatal = true; throw e; }
      return await res.json();
    } catch (e) {
      if (e.fatal || i === tries - 1) throw e;
      // Roblox rate limits are per minute, so back off hard on 429.
      await sleep(limited ? 4000 * (i + 1) : 800 * 2 ** i);
    }
  }
}

// ---------- Roblox fetchers ----------

async function fetchSorts() {
  const sessionId = randomUUID();
  const base = 'https://apis.roblox.com/explore-api/v1';
  const qs = `sessionId=${sessionId}&device=computer&country=all`;
  const sorts = [];
  let token = '';
  for (let page = 0; page < 12; page++) {
    const j = await getJSON(`${base}/get-sorts?${qs}${token ? '&sortsPageToken=' + encodeURIComponent(token) : ''}`);
    for (const s of j.sorts || []) {
      if (s.contentType === 'Games' && s.games?.length) sorts.push({ id: s.sortId, name: s.sortDisplayName, games: s.games });
    }
    token = j.nextSortsPageToken;
    if (!token) break;
  }
  // Go deeper on the big charts so trends have more games to work with.
  for (const [id, pages] of [['top-playing-now', 6], ['up-and-coming', 3], ['top-trending', 3], ['top-earning', 2]]) {
    const s = sorts.find((x) => x.id === id);
    if (!s) continue;
    const seen = new Set(s.games.map((g) => g.universeId));
    try {
      let j = await getJSON(`${base}/get-sort-content?${qs}&sortId=${id}`);
      for (let p = 1; p < pages && j.nextPageToken; p++) {
        j = await getJSON(`${base}/get-sort-content?${qs}&sortId=${id}&pageToken=${encodeURIComponent(j.nextPageToken)}`);
        for (const g of j.games || []) if (!seen.has(g.universeId)) { seen.add(g.universeId); s.games.push(g); }
        await sleep(200);
      }
    } catch (e) { console.warn(`Deep pages failed for ${id}: ${e.message}`); }
  }
  return sorts;
}

async function batched(ids, size, makeUrl, onData, gap = 350) {
  for (const c of chunk(ids, size)) {
    try { onData(await getJSON(makeUrl(c))); }
    catch (e) { console.warn(`Batch failed (${c.length} ids): ${e.message}`); }
    await sleep(gap);
  }
}

async function fetchDetails(ids) {
  const out = new Map();
  const url = (c) => `https://games.roblox.com/v1/games?universeIds=${c.join(',')}`;
  const take = (j) => { for (const g of j.data || []) if (g.id) out.set(g.id, g); };
  await batched(ids, 50, url, take, 600);
  const missing = ids.filter((id) => !out.has(id));
  if (missing.length) {
    console.log(`Retrying details for ${missing.length} games after a pause...`);
    await sleep(20000);
    await batched(missing, 50, url, take, 1500);
  }
  return out;
}

async function fetchVotes(ids) {
  const out = new Map();
  await batched(ids, 50, (c) => `https://games.roblox.com/v1/games/votes?universeIds=${c.join(',')}`,
    (j) => { for (const v of j.data || []) out.set(v.id, { up: v.upVotes, down: v.downVotes }); });
  return out;
}

async function fetchIcons(ids) {
  const out = new Map();
  await batched(ids, 100,
    (c) => `https://thumbnails.roblox.com/v1/games/icons?universeIds=${c.join(',')}&returnPolicy=PlaceHolder&size=256x256&format=Png&isCircular=false`,
    (j) => { for (const t of j.data || []) if (t.state === 'Completed' && t.imageUrl) out.set(t.targetId, t.imageUrl); });
  return out;
}

async function resolveTracked() {
  const file = path.join(ROOT, 'config', 'tracked.json');
  if (!existsSync(file)) return [];
  let entries = [];
  try { entries = JSON.parse(await readFile(file, 'utf8')).games || []; }
  catch (e) { console.warn(`config/tracked.json is not valid JSON: ${e.message}`); return []; }
  const ids = [];
  for (const entry of entries) {
    const s = String(entry).trim();
    const universe = s.match(/experiences\/(\d+)/);
    if (universe) { ids.push(Number(universe[1])); continue; }
    const place = s.match(/games\/(\d+)/) || s.match(/^(\d+)$/);
    if (!place) { console.warn(`Skipping tracked entry I can't read: ${s}`); continue; }
    try {
      const j = await getJSON(`https://apis.roblox.com/universes/v1/places/${place[1]}/universe`);
      if (j.universeId) ids.push(j.universeId);
    } catch {
      ids.push(Number(place[1])); // not a place id; assume it is already a universe id
    }
  }
  return [...new Set(ids)];
}

// Roblox leaves some games off every chart for logged-out visitors, even huge ones:
// [UPD3] Anime Pixel Legends (870K playing, rated 16+) and Snipe For Animals (170K)
// were on none of them. Rolimons lists every game with players, so any game there
// with 1K+ playing that the charts missed gets added. Place ids are turned into
// game ids once and remembered in state.pu.
const EXTRA_MIN = 1000;
async function fetchExtra(state, known) {
  let list;
  try { list = await getJSON('https://api.rolimons.com/games/v1/gamelist'); }
  catch (e) { console.warn(`Rolimons game list failed, using the charts only: ${e.message}`); return []; }
  // Biggest first, so a rate limit only ever leaves out the small ones.
  const places = Object.entries(list.games || {})
    .filter(([, v]) => Array.isArray(v) && (Number(v[1]) || 0) >= EXTRA_MIN)
    .sort((a, b) => Number(b[1][1]) - Number(a[1][1]))
    .map(([p]) => p);
  const need = places.filter((p) => state.pu[p] == null);
  let failed = 0;
  for (const c of chunk(need, 5)) {
    await Promise.all(c.map(async (p) => {
      try {
        const u = (await getJSON(`https://apis.roblox.com/universes/v1/places/${p}/universe`, {}, 2)).universeId;
        if (u) state.pu[p] = u;
      } catch { failed++; }
    }));
    // Rate limited: stop here. The rest get looked up next run, half an hour later.
    if (failed) break;
    await sleep(250);
  }
  const left = need.filter((p) => state.pu[p] == null).length;
  if (left) console.warn(`Rate limited: ${left} Rolimons places left to look up next run.`);
  const extra = [...new Set(places.map((p) => state.pu[p]).filter((u) => u && !known.has(u)))];
  console.log(`Rolimons: ${places.length} games with ${EXTRA_MIN}+ playing, ${extra.length} not on any chart.`);
  return extra;
}

// ---------- history ----------

function updateSeries(series, slot, value, keep) {
  if (!series) return { s: slot, v: [value] };
  const last = series.s + series.v.length - 1;
  if (slot <= last) {
    const idx = slot - series.s;
    if (idx >= 0) series.v[idx] = value;
  } else {
    for (let k = last + 1; k < slot; k++) series.v.push(null);
    series.v.push(value);
  }
  if (series.v.length > keep) {
    const drop = series.v.length - keep;
    series.v.splice(0, drop);
    series.s += drop;
  }
  return series;
}

function recomputeDays(h, d) {
  const byDay = new Map();
  h.v.forEach((v, i) => {
    if (v == null) return;
    const day = Math.floor((h.s + i) / 24);
    const a = byDay.get(day) || [0, 0];
    a[0] += v; a[1]++;
    byDay.set(day, a);
  });
  for (const [day, [sum, n]] of byDay) d = updateSeries(d, day, Math.round(sum / n), KEEP_DAYS);
  return d;
}

function seriesStats(h, d, nowSlot) {
  const val = (s) => { const i = s - h.s; return i >= 0 && i < h.v.length ? h.v[i] : null; };
  const avg = (from, to) => {
    let sum = 0, n = 0;
    for (let s = from; s <= to; s++) { const v = val(s); if (v != null) { sum += v; n++; } }
    return n ? sum / n : null;
  };
  const now3 = avg(nowSlot - 2, nowSlot);
  const ago24 = avg(nowSlot - 26, nowSlot - 24);
  const g24 = now3 != null && ago24 ? now3 / ago24 - 1 : null;

  // Week growth: last-24h average vs the daily average 7 days ago,
  // or the oldest day we have if tracking is younger than a week.
  const last24 = avg(nowSlot - 23, nowSlot);
  const today = Math.floor(nowSlot / 24);
  let g7 = null, g7d = 0;
  if (d && last24 != null) {
    const dayVal = (day) => { const i = day - d.s; return i >= 0 && i < d.v.length ? d.v[i] : null; };
    for (let back = 7; back >= 1; back--) {
      const v = dayVal(today - back);
      if (v) { g7 = last24 / v - 1; g7d = back; break; }
    }
  }

  const spark = [];
  for (let k = 0; k < 28; k++) {
    const a = avg(nowSlot - 167 + 6 * k, nowSlot - 162 + 6 * k);
    spark.push(a == null ? null : Math.round(a));
  }
  while (spark.length && spark[0] == null) spark.shift();

  let peak7 = 0;
  for (let s = nowSlot - 167; s <= nowSlot; s++) { const v = val(s); if (v != null && v > peak7) peak7 = v; }

  const round = (x) => (x == null ? null : Math.round(x * 10000) / 10000);
  return { g24: round(g24), g7: round(g7), g7d, spark, peak7 };
}

async function loadPrev() {
  const file = process.env.PREV_STATE_FILE || path.join(OUT, 'state.json');
  if (!process.env.PREV_STATE_URL && existsSync(file)) {
    console.log(`Using previous state from ${file}`);
    return JSON.parse(await readFile(file, 'utf8'));
  }
  const url = process.env.PREV_STATE_URL;
  if (!url) return null;
  const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`, { headers: { 'cache-control': 'no-cache' } });
  if (res.status === 404) { console.log('No previous state found (first run). Starting fresh history.'); return null; }
  if (!res.ok) throw new Error(`Could not load previous state (HTTP ${res.status}). Stopping so history is not overwritten.`);
  const j = await res.json();
  if (!j || j.v !== 1 || !j.h) throw new Error('Previous state looks invalid. Stopping so history is not overwritten.');
  console.log(`Loaded previous state from ${url}`);
  return j;
}

// ---------- main ----------

async function main() {
  const started = Date.now();
  const nowSlot = Math.floor(started / HOUR);
  const prev = await loadPrev();
  const state = prev || { v: 1, startedAt: new Date(started).toISOString(), h: {}, d: {}, seen: {}, first: {}, icons: {} };
  state.icons ||= {};
  state.first ||= {};

  console.log('Fetching Roblox charts...');
  const sorts = await fetchSorts();
  if (!sorts.length) throw new Error('Roblox returned no charts. Stopping without deploying new data.');
  const tracked = await resolveTracked();

  const exploreInfo = new Map();
  for (const s of sorts) for (const g of s.games) if (!exploreInfo.has(g.universeId)) exploreInfo.set(g.universeId, g);
  // Before Rolimons was added, games off the charts weren't seen at all, so the
  // first run can't say when they showed up. After that it can: Rolimons has every game.
  const firstExtraRun = !state.pu;
  const startSlot = Math.floor(new Date(state.startedAt).getTime() / HOUR);
  state.pu ||= {};
  for (const e of exploreInfo.values()) if (e.rootPlaceId) state.pu[e.rootPlaceId] = e.universeId;
  const extra = await fetchExtra(state, new Set([...exploreInfo.keys(), ...tracked]));
  const ids = [...new Set([...exploreInfo.keys(), ...tracked, ...extra])];
  console.log(`${sorts.length} charts, ${ids.length} unique games (${tracked.length} tracked, ${extra.length} from Rolimons).`);

  const [details, votes, icons] = [await fetchDetails(ids), await fetchVotes(ids), await fetchIcons(ids)];
  console.log(`Details ${details.size}, votes ${votes.size}, icons ${icons.size}.`);

  const games = [];
  for (const id of ids) {
    const g = details.get(id);
    const e = exploreInfo.get(id);
    if (!g && !e) continue;
    const playing = g?.playing ?? e?.playerCount ?? 0;
    const key = String(id);
    // First hour this game showed up on the charts (older states only have the daily series to go on).
    if (state.first[key] == null) state.first[key] = state.h[key] && state.d[key] ? state.d[key].s * 24 : firstExtraRun && !e ? startSlot : nowSlot;
    state.h[key] = updateSeries(state.h[key], nowSlot, playing, KEEP_HOURS);
    state.d[key] = recomputeDays(state.h[key], state.d[key]);
    state.seen[key] = nowSlot;
    if (icons.get(id)) state.icons[key] = icons.get(id);
    const v = votes.get(id) || (e ? { up: e.totalUpVotes, down: e.totalDownVotes } : { up: 0, down: 0 });
    games.push({
      id,
      place: g?.rootPlaceId ?? e?.rootPlaceId,
      name: g?.name ?? e?.name,
      creator: g ? { id: g.creator?.id, name: g.creator?.name, type: g.creator?.type, verified: !!g.creator?.hasVerifiedBadge } : null,
      playing,
      visits: g?.visits ?? null,
      favs: g?.favoritedCount ?? null,
      up: v.up ?? 0,
      down: v.down ?? 0,
      created: g?.created ?? null,
      updated: g?.updated ?? null,
      maxPlayers: g?.maxPlayers ?? null,
      price: g?.price ?? null,
      g1: g?.genre_l1 || e?.genreL1 || null,
      g2: g?.genre_l2 || null,
      maturity: e?.contentMaturity || null,
      charted: !!e,
      desc: (g?.description || '').slice(0, 320),
      icon: state.icons[key] || null,
      tracked: tracked.includes(id),
      first: new Date(state.first[key] * HOUR).toISOString(),
      ...seriesStats(state.h[key], state.d[key], nowSlot),
    });
  }

  // Forget games that dropped off the charts a long time ago.
  for (const key of Object.keys(state.seen)) {
    if (state.seen[key] < nowSlot - PRUNE_AFTER_HOURS && !tracked.includes(Number(key))) {
      delete state.seen[key]; delete state.h[key]; delete state.d[key]; delete state.icons[key]; delete state.first[key];
    }
  }
  for (const [p, u] of Object.entries(state.pu)) if (state.seen[u] == null) delete state.pu[p];
  state.lastSlot = nowSlot;

  const hoursTracked = Math.max(1, nowSlot - Math.floor(new Date(state.startedAt).getTime() / HOUR) + 1);
  const latest = {
    updatedAt: new Date(started).toISOString(),
    trackingSince: state.startedAt,
    hoursTracked,
    sorts: sorts.map((s) => ({ id: s.id, name: s.name, ids: s.games.map((g) => g.universeId) })),
    games: games.sort((a, b) => b.playing - a.playing),
  };

  await mkdir(OUT, { recursive: true });
  await rm(path.join(OUT, 'g'), { recursive: true, force: true });
  await mkdir(path.join(OUT, 'g'), { recursive: true });
  await writeFile(path.join(OUT, 'latest.json'), JSON.stringify(latest));
  await writeFile(path.join(OUT, 'state.json'), JSON.stringify(state));
  for (const g of games) {
    const key = String(g.id);
    await writeFile(path.join(OUT, 'g', `${key}.json`), JSON.stringify({ id: g.id, h: state.h[key], d: state.d[key] }));
  }
  const kb = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} KB`;
  console.log(`Wrote latest.json (${kb(JSON.stringify(latest))}), state.json (${kb(JSON.stringify(state))}), ${games.length} game files.`);
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s. History: ${hoursTracked} hour(s).`);
}

main().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
