// AI images.
// Default: AI Horde, a free community-run Stable Diffusion network. No sign-up,
// but anonymous jobs wait in line; a free Horde key (aihorde.net/register) skips ahead.
// Optional: Pollinations (your key) or any OpenAI-compatible image API.

import { getSettings } from './store.js';

const HORDE = 'https://aihorde.net/api/v2';
const AGENT = 'spawnpoint:1.0:personal';
const XL_MODELS = ['AlbedoBase XL (SDXL)', 'AlbedoBase XL 3.1', 'Juggernaut XL'];
const SD_MODELS = ['Dreamshaper', 'Deliberate', 'AbsoluteReality', 'stable_diffusion'];

export const STYLES = {
  '3d': { label: '3D cartoon', text: '3d render, stylized cartoon, pixar style, glossy materials, soft global illumination' },
  roblox: { label: 'Roblox style', text: 'blocky roblox characters, roblox avatar style, 3d render, bright plastic materials' },
  anime: { label: 'Anime', text: 'anime style illustration, cel shaded, dynamic pose, vibrant' },
  realistic: { label: 'Realistic', text: 'cinematic, photorealistic render, dramatic lighting, unreal engine 5' },
  horror: { label: 'Horror', text: 'dark horror atmosphere, eerie red and teal lighting, fog, unsettling, cinematic' },
  pixel: { label: 'Pixel art', text: 'pixel art, 16-bit, crisp pixels, vibrant palette' },
};

const NEGATIVE = 'text, letters, words, caption, watermark, logo, signature, blurry, low quality, jpeg artifacts, deformed, disfigured, extra limbs, cropped, frame, border, nsfw';

export function buildPrompt(idea, { style = '3d', wide = false } = {}) {
  const st = STYLES[style]?.text || STYLES['3d'].text;
  const kind = wide ? 'roblox game thumbnail, wide cinematic scene' : 'roblox game icon, single bold centered subject, close-up';
  return `${idea.trim()}, ${kind}, ${st}, vibrant saturated colors, high contrast, dramatic rim lighting, clean readable composition, high detail`;
}

export function engineName() {
  const s = getSettings();
  if (s.imageProvider === 'pollinations' && s.pollinationsKey) return 'Pollinations';
  if (s.imageProvider === 'custom' && s.customImageBase) return s.customImageModel || 'your image AI';
  return s.hordeKey ? 'AI Horde (your key)' : 'AI Horde (free, anonymous)';
}

async function toBlob(src) {
  if (src.startsWith('http')) {
    const r = await fetch(src);
    if (!r.ok) throw new Error(`Could not download the image (HTTP ${r.status}).`);
    return r.blob();
  }
  const b64 = src.startsWith('data:') ? src : `data:image/webp;base64,${src}`;
  return (await fetch(b64)).blob();
}

async function pickHordeModels(wantXL) {
  try {
    const r = await fetch(`${HORDE}/status/models?type=image`, { headers: { 'Client-Agent': AGENT } });
    const list = await r.json();
    const alive = new Map(list.filter((m) => m.count > 0).map((m) => [m.name, m]));
    const xl = XL_MODELS.filter((m) => alive.has(m));
    const sd = SD_MODELS.filter((m) => alive.has(m));
    if (wantXL && xl.length) return { models: xl, xl: true };
    if (sd.length) return { models: sd, xl: false };
    if (xl.length) return { models: xl, xl: true };
  } catch { /* use defaults */ }
  return { models: XL_MODELS, xl: true };
}

async function horde(prompt, { wide, onStatus, signal }) {
  const s = getSettings();
  const key = s.hordeKey || '0000000000';
  const { models, xl } = await pickHordeModels(true);
  let [w, h] = xl ? (wide ? [1024, 576] : [1024, 1024]) : (wide ? [768, 448] : [512, 512]);
  const submit = async () => {
    const res = await fetch(`${HORDE}/generate/async`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: key, 'Client-Agent': AGENT },
      body: JSON.stringify({
        prompt: `${prompt} ### ${NEGATIVE}`,
        params: { width: w, height: h, steps: xl ? 25 : 28, cfg_scale: xl ? 6 : 7, sampler_name: 'k_euler_a', karras: true, n: 1 },
        models, nsfw: false, censor_nsfw: true, r2: false, shared: false, trusted_workers: false, slow_workers: true,
      }),
      signal,
    });
    const j = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, j };
  };
  let sub = await submit();
  if (!sub.ok && /kudos|upfront|resolution/i.test(sub.j.message || '') && w > 768) {
    [w, h] = wide ? [768, 448] : [768, 768];
    sub = await submit();
  }
  if (!sub.ok || !sub.j.id) throw new Error(`AI Horde would not take the job: ${sub.j.message || 'HTTP ' + sub.status}`);
  const id = sub.j.id;
  const cancel = () => fetch(`${HORDE}/generate/status/${id}`, { method: 'DELETE', headers: { 'Client-Agent': AGENT } }).catch(() => {});
  signal?.addEventListener('abort', cancel, { once: true });

  const started = Date.now();
  let misses = 0;
  for (;;) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    // Horde jobs expire on their side after about 20 minutes, so stop waiting well past that.
    if (Date.now() - started > 30 * 60000) { cancel(); throw new Error('AI Horde took over 30 minutes, so it was cancelled. Try again, or add a free key in Settings to skip the line.'); }
    await new Promise((r) => setTimeout(r, 4000));
    let c;
    try {
      const r = await fetch(`${HORDE}/generate/check/${id}`, { headers: { 'Client-Agent': AGENT } });
      if (r.status === 404) throw new Error('AI Horde lost track of this job. Try again.');
      c = await r.json();
      misses = 0;
    } catch (e) {
      if (e.message?.startsWith('AI Horde')) throw e;
      if (++misses >= 15) { cancel(); throw new Error('Could not reach AI Horde for a minute. Check your connection and try again.'); }
      continue;
    }
    if (c.faulted) throw new Error('The AI Horde worker failed on this one. Try again.');
    if (c.is_possible === false) throw new Error('No AI Horde workers can run this right now. Try again later.');
    onStatus?.({ queue: c.queue_position, wait: c.wait_time, processing: c.processing > 0, elapsed: (Date.now() - started) / 1000 });
    if (c.done) break;
  }
  const st = await (await fetch(`${HORDE}/generate/status/${id}`, { headers: { 'Client-Agent': AGENT } })).json();
  const gen = st.generations?.[0];
  if (!gen?.img) throw new Error('AI Horde finished but sent no image. Try again.');
  if (gen.censored) throw new Error('AI Horde filtered that image. Try a different prompt.');
  return { blob: await toBlob(gen.img), model: gen.model, engine: 'AI Horde' };
}

async function pollinations(prompt, { wide, signal }) {
  const s = getSettings();
  const [w, h] = wide ? [1280, 720] : [1024, 1024];
  const url = `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?model=${encodeURIComponent(s.pollinationsModel || 'flux')}&width=${w}&height=${h}&seed=${Math.floor(Math.random() * 1e9)}&nologo=true&private=true&enhance=false`;
  const r = await fetch(url, { headers: { authorization: `Bearer ${s.pollinationsKey}` }, signal });
  if (!r.ok) throw new Error(r.status === 402 ? 'Your Pollinations balance is empty.' : `Pollinations returned HTTP ${r.status}.`);
  return { blob: await r.blob(), model: s.pollinationsModel, engine: 'Pollinations' };
}

async function customImage(prompt, { wide, signal }) {
  const s = getSettings();
  const base = s.customImageBase.replace(/\/+$/, '');
  const r = await fetch(`${base}/images/generations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(s.customImageKey ? { authorization: `Bearer ${s.customImageKey}` } : {}) },
    body: JSON.stringify({ model: s.customImageModel || undefined, prompt, n: 1, size: wide ? '1536x1024' : '1024x1024', response_format: 'b64_json' }),
    signal,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `Image API returned HTTP ${r.status}.`);
  const d = j.data?.[0];
  const src = d?.b64_json ? `data:image/png;base64,${d.b64_json}` : d?.url;
  if (!src) throw new Error('The image API sent no image.');
  return { blob: await toBlob(src), model: s.customImageModel, engine: 'Custom' };
}

/** Returns { blob, model, engine }. */
export async function generateImage(prompt, opts = {}) {
  const s = getSettings();
  if (s.imageProvider === 'pollinations' && s.pollinationsKey) return pollinations(prompt, opts);
  if (s.imageProvider === 'custom' && s.customImageBase) return customImage(prompt, opts);
  return horde(prompt, opts);
}
