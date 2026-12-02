// AI text.
// Default: AI Horde, the same free volunteer network the Icon Maker uses. No sign-up, no key.
// Optional: Pollinations (free key from enter.pollinations.ai) or any OpenAI-compatible API.

import { getSettings } from './store.js';

const HORDE = 'https://aihorde.net/api/v2';
const AGENT = 'spawnpoint:1.0:personal';

const abortError = () => new DOMException('Stopped', 'AbortError');
const sleep = (ms, signal) => new Promise((res, rej) => {
  if (signal?.aborted) return rej(abortError());
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(abortError()); }, { once: true });
});

// ---------- OpenAI-style APIs (Pollinations with a key, or your own) ----------

async function streamOpenAI(url, headers, body, { onToken, signal }) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    const e = new Error(res.status === 401 || res.status === 403
      ? `The AI service turned the key down (HTTP ${res.status}). Check it in Settings.`
      : `The AI service returned HTTP ${res.status}. ${txt.slice(0, 200)}`);
    e.status = res.status;
    throw e;
  }
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('event-stream')) {
    const j = await res.json();
    const t = j.choices?.[0]?.message?.content || '';
    onToken?.(t, t);
    return t;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const j = JSON.parse(data);
        const d = j.choices?.[0]?.delta?.content;
        if (d) { full += d; onToken?.(d, full); }
      } catch { /* partial line, ignore */ }
    }
  }
  return full;
}

// ---------- AI Horde ----------

// Prompt formats for model families that follow instructions well.
const FAMILIES = [
  {
    re: /qwen/i,
    stop: ['<|im_end|>', '<|im_start|>'],
    fmt: (sys, turns) => (sys ? `<|im_start|>system\n${sys}<|im_end|>\n` : '')
      + turns.map((m) => `<|im_start|>${m.role}\n${m.content}<|im_end|>\n`).join('')
      + '<|im_start|>assistant\n<think>\n\n</think>\n\n',
  },
  {
    re: /gemma/i,
    stop: ['<end_of_turn>', '<start_of_turn>'],
    fmt: (sys, turns) => turns.map((m, i) => `<start_of_turn>${m.role === 'assistant' ? 'model' : 'user'}\n${i === 0 && sys ? sys + '\n\n' : ''}${m.content}<end_of_turn>\n`).join('')
      + '<start_of_turn>model\n',
  },
  {
    re: /llama-?3/i,
    stop: ['<|eot_id|>', '<|start_header_id|>'],
    fmt: (sys, turns) => '<|begin_of_text|>'
      + (sys ? `<|start_header_id|>system<|end_header_id|>\n\n${sys}<|eot_id|>` : '')
      + turns.map((m) => `<|start_header_id|>${m.role}<|end_header_id|>\n\n${m.content}<|eot_id|>`).join('')
      + '<|start_header_id|>assistant<|end_header_id|>\n\n',
  },
];
// Role-play, tiny and "uncensored" models write worse plans.
const SKIP = /uncensored|heretic|nocturne|debug|[-_ ]rp\b|-rp-|roleplay|stheno|magnum|pantheon|impish|0\.6b|270m|\b1b\b|-1b|e2b/i;

const estTokens = (s) => Math.ceil(s.length / 3.2);

let workerCache = null;
async function hordeWorkers(fresh = false) {
  if (!fresh && workerCache && Date.now() - workerCache.t < 120000) return workerCache.list;
  const r = await fetch(`${HORDE}/workers?type=text`, { headers: { 'Client-Agent': AGENT } });
  if (!r.ok) throw new Error(`Could not reach AI Horde (HTTP ${r.status}). Try again in a minute.`);
  const list = (await r.json()).filter((w) => w.online && !w.maintenance_mode);
  workerCache = { t: Date.now(), list };
  return list;
}

// Pick the best model family that is online, and the longest reply one of its computers allows.
// cap: the longest reply AI Horde will give this key without kudos up front.
function pickPlan(workers, promptTokens, cap = Infinity) {
  for (const fam of FAMILIES) {
    const good = (m) => fam.re.test(m) && !SKIP.test(m);
    const ws = workers.filter((w) => w.models.some(good));
    for (const len of [2048, 1024, 768, 512, 384].filter((l) => l <= cap)) {
      const ok = ws.filter((w) => w.max_length >= len && w.max_context_length >= promptTokens + len + 64);
      if (ok.length) return { fam, len, models: [...new Set(ok.flatMap((w) => w.models.filter(good)))] };
    }
  }
  return null;
}

function hordeMessage(status, j) {
  if (status === 429) return 'AI Horde says too many requests. Wait a minute and try again.';
  if (j?.rc === 'NoEligibleWorker') return 'No free AI computer can take this right now. Try again in a few minutes, or add your own AI in Settings.';
  if (status === 401) return 'AI Horde turned your Horde key down. Check it in Settings, or clear it to stay anonymous.';
  if (status === 403 && /kudos/i.test(j?.message || '')) return 'AI Horde is only taking short requests from people without a key right now. Try again later, or add a free Horde key (or your own AI) in Settings.';
  return `AI Horde returned an error (HTTP ${status}). ${j?.message || ''}`.trim();
}

async function hordeOnce(prompt, plan, key, { onStatus, signal }) {
  const ctx = Math.max(2048, Math.ceil((estTokens(prompt) + plan.len + 64) / 256) * 256);
  const body = {
    prompt,
    // use_default_badwordsids would ban the end-of-reply token, so the model could never finish:
    // it pads the reply, then starts the whole plan over.
    params: { n: 1, max_length: plan.len, max_context_length: ctx, temperature: 0.7, top_p: 0.92, rep_pen: 1.05, stop_sequence: plan.fam.stop, use_default_badwordsids: false },
    models: plan.models,
  };
  const r = await fetch(`${HORDE}/generate/text/async`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: key, 'Client-Agent': AGENT },
    body: JSON.stringify(body),
    signal,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) {
    const e = new Error(hordeMessage(r.status, j));
    e.rc = j.rc;
    // "...currently serve up to 1396 tokens without kudos held upfront": ask for less and go again.
    const cap = r.status === 403 && /serve up to (\d+) tokens/i.exec(j.message || '');
    if (cap) e.cap = Number(cap[1]);
    throw e;
  }

  const url = `${HORDE}/generate/text/status/${j.id}`;
  const t0 = Date.now();
  try {
    for (;;) {
      await sleep(2500, signal);
      const sr = await fetch(url, { headers: { 'Client-Agent': AGENT }, signal });
      if (!sr.ok) { if (sr.status === 429) continue; throw new Error(`Lost track of the AI job (HTTP ${sr.status}). Try again.`); }
      const st = await sr.json();
      if (st.faulted) throw new Error('The free AI computer that took the job crashed. Try again.');
      if (st.is_possible === false) throw new Error('No free AI computer can take this right now. Try again in a few minutes.');
      onStatus?.({ queue: st.queue_position || 0, wait: st.wait_time || 0, processing: st.processing > 0, elapsed: (Date.now() - t0) / 1000 });
      if (st.done) {
        const g = st.generations?.[0];
        return { text: g?.text || '', model: g?.model || '' };
      }
      if (Date.now() - t0 > 6 * 60 * 1000) throw new Error('The free AI took too long. Try again, or add your own AI in Settings.');
    }
  } catch (e) {
    fetch(url, { method: 'DELETE', headers: { 'Client-Agent': AGENT } }).catch(() => {});
    throw e;
  }
}

const tidy = (t) => t
  .replace(/<think>[\s\S]*?<\/think>/g, '')
  .replace(/<\|im_end\|>|<\|eot_id\|>|<end_of_turn>|<\|im_start\|>[\s\S]*$/g, '')
  .replace(/^\s+/, '');

// When a plan ends right at a part break, the next part sometimes starts the plan over.
// Returns the piece cut before the first heading that was already written, or null if it doesn't repeat.
const HEAD = /^#{1,4}\s/;
function cutRepeat(prev, piece) {
  const seen = new Set(prev.split('\n').filter((l) => HEAD.test(l)).map((l) => l.trim()));
  if (!seen.size) return null;
  let at = 0;
  for (const l of piece.split('\n')) {
    if (HEAD.test(l) && seen.has(l.trim())) return piece.slice(0, at);
    at += l.length + 1;
  }
  return null;
}

async function horde(messages, { onToken, onStatus, signal }) {
  const key = getSettings().hordeKey || '0000000000';
  const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const turns = messages.filter((m) => m.role !== 'system');
  if (!turns.length) turns.push({ role: 'user', content: 'Hello' });

  const promptTokens = estTokens(sys + turns.map((m) => m.content).join('')) + 60;
  const noOne = 'No free AI computers are online right now. Try again in a few minutes, or add your own AI in Settings.';
  // Without a key, Horde turns down replies over roughly 1-2K tokens, so start at 1024.
  let cap = getSettings().hordeKey ? Infinity : 1024;
  let plan = pickPlan(await hordeWorkers(), promptTokens, cap) || pickPlan(await hordeWorkers(true), promptTokens, cap);
  if (!plan) throw new Error(noOne);
  let base = plan.fam.fmt(sys, turns);

  // Each computer gives at most plan.len tokens, so long plans are written in parts (about 5K tokens at most).
  let raw = '';
  let retried = false;
  let recapped = false;
  for (let part = 0; part < Math.ceil(5000 / plan.len); part++) {
    let piece;
    try {
      piece = await hordeOnce(base + raw, plan, key, { onStatus: (st) => onStatus?.({ ...st, part }), signal });
    } catch (e) {
      if (e.cap && e.cap < plan.len && !recapped) {
        // Horde wants shorter replies right now. Ask for parts that fit.
        recapped = true;
        cap = e.cap;
        const next = pickPlan(await hordeWorkers(), promptTokens, cap);
        if (next) { plan = next; base = plan.fam.fmt(sys, turns); part--; continue; }
      }
      if (e.rc === 'NoEligibleWorker' && part === 0 && !retried) {
        // The computers we picked just went away. Look again once.
        retried = true;
        plan = pickPlan(await hordeWorkers(true), promptTokens, cap);
        if (!plan) throw new Error(noOne);
        base = plan.fam.fmt(sys, turns);
        part--;
        continue;
      }
      if (part > 0 && raw.trim() && e.name !== 'AbortError') break; // keep the parts we have
      throw e;
    }
    const repeat = part > 0 ? cutRepeat(raw, piece.text) : null;
    const add = repeat ?? piece.text;
    raw += add;
    onToken?.(add, tidy(raw));
    if (repeat != null || !piece.text.trim() || estTokens(piece.text) < plan.len * 0.8) break;
    // Horde trims the space at the start of each part, so "## Monetization" + " Strategy" came out
    // "MonetizationStrategy". Drop the unfinished line and let the next part write it again.
    if (!/\s$/.test(raw)) {
      const nl = raw.lastIndexOf('\n');
      const sp = raw.lastIndexOf(' ');
      if (nl >= 0 && nl > raw.length - 800) raw = raw.slice(0, nl + 1);
      else if (sp > 0) raw = raw.slice(0, sp + 1);
    }
  }
  return tidy(raw);
}

// ---------- public ----------

/**
 * messages: [{role, content}]. Calls onToken(delta, fullSoFar) as text arrives and returns the full text.
 * AI Horde does not stream, so it also calls onStatus({queue, wait, processing, elapsed, part}) while waiting.
 */
export async function chat(messages, opts = {}) {
  const s = getSettings();
  // Half an emoji (from text cut short somewhere) makes AI services refuse the whole request.
  messages = messages.map((m) => ({ ...m, content: String(m.content ?? '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '') }));
  if (s.textProvider === 'custom' && s.customBase) {
    const base = s.customBase.replace(/\/+$/, '');
    return streamOpenAI(`${base}/chat/completions`, s.customKey ? { authorization: `Bearer ${s.customKey}` } : {}, { model: s.customModel || 'gpt-4o-mini', messages }, opts);
  }
  if (s.textProvider === 'pollinations' && s.pollinationsKey) {
    return streamOpenAI('https://gen.pollinations.ai/v1/chat/completions', { authorization: `Bearer ${s.pollinationsKey}` }, { model: 'openai', messages }, opts);
  }
  return horde(messages, opts);
}

/** Short line for "waiting" UI. */
export function statusText(st) {
  if (!st) return '';
  const more = st.part ? ' (part ' + (st.part + 1) + ')' : '';
  if (st.processing) return `Writing${more}… ${Math.round(st.elapsed)}s`;
  if (st.queue > 0) return `In line: #${st.queue}${st.wait ? `, about ${Math.max(1, Math.round(st.wait))}s` : ''}${more}`;
  return `Starting${more}… ${Math.round(st.elapsed)}s`;
}

export function providerName() {
  const s = getSettings();
  if (s.textProvider === 'custom' && s.customBase) return s.customModel || 'your AI';
  if (s.textProvider === 'pollinations' && s.pollinationsKey) return 'Pollinations';
  return 'AI Horde (free)';
}

export function isFree() {
  const s = getSettings();
  return !((s.textProvider === 'custom' && s.customBase) || (s.textProvider === 'pollinations' && s.pollinationsKey));
}
