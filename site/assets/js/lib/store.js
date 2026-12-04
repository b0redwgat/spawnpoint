// Local storage for settings and saved things. Everything stays in this browser.

const KEY = 'sp:';

export const defaults = {
  theme: null,
  imageProvider: 'horde',           // 'horde' | 'pollinations' | 'custom'
  hordeKey: '',
  pollinationsKey: '',
  pollinationsModel: 'flux',
  customImageBase: '',
  customImageKey: '',
  customImageModel: '',
  earnRate: 0.4,                    // Robux per player-hour for a typical game (see lib/earnings.js)
  devexRate: 0.0038,
  robloxUser: '',
};

// The old writing-AI settings (Claude prompts replaced them) are dropped so a saved
// API key doesn't sit in storage with no way to see it; the next save clears it.
// robuxPerPlayerHour was the old earnings rate (4, far too high), saved into every
// browser by any settings change, so it is dropped too and earnRate starts fresh.
const GONE = ['textProvider', 'customBase', 'customKey', 'customModel', 'robuxPerPlayerHour'];

function saved() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY + 'settings') || '{}') || {}; } catch { /* broken JSON: use defaults */ }
  for (const k of GONE) delete s[k];
  return s;
}
export function getSettings() {
  return { ...defaults, ...saved() };
}
// Saves only what was changed, so a better default later still reaches this browser.
export function setSettings(patch) {
  const s = { ...saved(), ...patch };
  localStorage.setItem(KEY + 'settings', JSON.stringify(s));
  return { ...defaults, ...s };
}

export function getList(name) {
  try { return JSON.parse(localStorage.getItem(KEY + name) || '[]'); } catch { return []; }
}
export function setList(name, list) {
  localStorage.setItem(KEY + name, JSON.stringify(list));
}
export function getObj(name, fallback = {}) {
  try { return JSON.parse(localStorage.getItem(KEY + name) || 'null') ?? fallback; } catch { return fallback; }
}
export function setObj(name, obj) {
  localStorage.setItem(KEY + name, JSON.stringify(obj));
}
export function removeKey(name) {
  localStorage.removeItem(KEY + name);
}

// ---------- IndexedDB (icons are too big for localStorage) ----------

let dbp;
function db() {
  dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('spawnpoint', 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('icons')) d.createObjectStore('icons', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r?.result);
    t.onerror = t.onabort = () => reject(t.error || new Error('Could not save in this browser (storage may be full).'));
  });
}

export const icons = {
  async all() {
    const list = (await tx('icons', 'readonly', (s) => s.getAll())) || [];
    return list.sort((a, b) => b.created - a.created);
  },
  put: (item) => tx('icons', 'readwrite', (s) => s.put(item)),
  del: (id) => tx('icons', 'readwrite', (s) => s.delete(id)),
  get: (id) => tx('icons', 'readonly', (s) => s.get(id)),
};

// ---------- export / import everything ----------

export async function exportAll() {
  const out = { app: 'spawnpoint', version: 1, exported: new Date().toISOString(), local: {}, icons: [] };
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(KEY)) out.local[k] = localStorage.getItem(k);
  }
  for (const ic of await icons.all()) {
    out.icons.push({ ...ic, blob: undefined, dataUrl: await blobToDataUrl(ic.blob) });
  }
  return out;
}

export async function importAll(data) {
  if (!data || data.app !== 'spawnpoint') throw new Error('That file is not a Spawnpoint backup.');
  for (const [k, v] of Object.entries(data.local || {})) if (k.startsWith(KEY)) localStorage.setItem(k, v);
  for (const ic of data.icons || []) {
    const blob = await (await fetch(ic.dataUrl)).blob();
    await icons.put({ ...ic, dataUrl: undefined, blob });
  }
}

export async function clearAll() {
  Object.keys(localStorage).filter((k) => k.startsWith(KEY)).forEach((k) => localStorage.removeItem(k));
  // Our own open connection would block the delete, so close it first.
  if (dbp) { try { (await dbp).close(); } catch { /* never opened */ } dbp = null; }
  await new Promise((r) => { const req = indexedDB.deleteDatabase('spawnpoint'); req.onsuccess = req.onerror = req.onblocked = () => r(); });
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}
