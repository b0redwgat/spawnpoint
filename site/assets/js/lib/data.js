// Loads the hourly data GitHub Actions builds (data/latest.json).
// Falls back to building a live dataset in the browser if it is not there yet.

import { liveCharts } from './roblox.js';

let latestP = null;
const listeners = new Set();
let status = '';

export const onStatus = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const setStatus = (s) => { status = s; listeners.forEach((fn) => fn(s)); };
export const getStatus = () => status;

export function loadLatest() {
  latestP ||= load().catch((e) => { latestP = null; throw e; });
  return latestP;
}

async function load() {
  try {
    const r = await fetch(`data/latest.json?h=${Math.floor(Date.now() / 600000)}`);
    if (r.ok) return index(await r.json(), 'github');
  } catch { /* fall through to live */ }

  try {
    const cached = JSON.parse(sessionStorage.getItem('sp:live') || 'null');
    if (cached && Date.now() - new Date(cached.updatedAt).getTime() < 30 * 60 * 1000) return index(cached, 'live');
  } catch { /* ignore */ }

  const live = await liveCharts(setStatus);
  try { sessionStorage.setItem('sp:live', JSON.stringify(live)); } catch { /* too big, fine */ }
  setStatus('');
  return index(live, 'live');
}

function index(j, source) {
  j.source = source;
  j.byId = new Map(j.games.map((g) => [g.id, g]));
  j.sortById = new Map(j.sorts.map((s) => [s.id, s]));
  for (const s of j.sorts) {
    s.ids.forEach((id, i) => {
      const g = j.byId.get(id);
      if (g) (g.ranks ||= {})[s.id] = i + 1;
    });
  }
  return j;
}

/** Games for a chart, in chart order. */
export function sortGames(latest, sortId) {
  const s = latest.sortById.get(sortId);
  return s ? s.ids.map((id) => latest.byId.get(id)).filter(Boolean) : [];
}

const histCache = new Map();
/** Hourly (last 8 days) and daily (120 days) player history, if GitHub has it. */
export async function getHistory(id) {
  if (histCache.has(id)) return histCache.get(id);
  let res = null;
  try {
    const r = await fetch(`data/g/${id}.json?h=${Math.floor(Date.now() / 600000)}`);
    if (r.ok) res = await r.json();
  } catch { /* none */ }
  histCache.set(id, res);
  return res;
}

/** Turn a stored series {s, v} into [{t, v}] points. step = 'h' | 'd'. */
export function seriesPoints(series, step = 'h') {
  if (!series) return [];
  const ms = step === 'h' ? 3600000 : 86400000;
  return series.v.map((v, i) => ({ t: (series.s + i) * ms, v })).filter((p) => p.v != null);
}

// Player samples collected while a game page is open (for games GitHub does not track).
export function addSample(id, playing) {
  const key = `sp:samples:${id}`;
  let arr = [];
  try { arr = JSON.parse(localStorage.getItem(key) || '[]'); } catch { /* reset */ }
  const now = Date.now();
  if (!arr.length || now - arr[arr.length - 1].t > 5 * 60 * 1000) arr.push({ t: now, v: playing });
  arr = arr.filter((p) => now - p.t < 30 * 86400000).slice(-2000);
  try { localStorage.setItem(key, JSON.stringify(arr)); } catch { /* storage full: keep going without saving */ }
  return arr;
}
export function getSamples(id) {
  try { return JSON.parse(localStorage.getItem(`sp:samples:${id}`) || '[]'); } catch { return []; }
}
