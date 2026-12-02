import { html, on, uid, clamp, download, slug } from '../lib/util.js';
import { STYLES, buildPrompt, engineName, generateImage } from '../lib/images.js';
import { userByName, avatarUrl } from '../lib/roblox.js';
import { icons as gallery, getSettings, setSettings } from '../lib/store.js';
import { icon, pageHead, toast, modal, confirmBox } from '../lib/ui.js';
import { loadImage } from '../lib/analyze.js';

const BGS = [
  ['#ff5f6d', '#ffc371'], ['#7f00ff', '#e100ff'], ['#00c6ff', '#0072ff'], ['#11998e', '#38ef7d'],
  ['#f12711', '#f5af19'], ['#fc466b', '#3f5efb'], ['#0f0c29', '#302b63'], ['#ffe259', '#ffa751'],
  ['#00f260', '#0575e6'], ['#8e2de2', '#4a00e0'], ['#ff0844', '#ffb199'], ['#1f1c2c', '#928dab'],
];
const FONTS = {
  lilita: { label: 'Chunky', css: '"Lilita One", "Inter", sans-serif', weight: 400 },
  bangers: { label: 'Comic', css: 'Bangers, "Inter", sans-serif', weight: 400 },
  inter: { label: 'Clean', css: '"Inter", system-ui, sans-serif', weight: 900 },
};

const dims = (src) => [src.naturalWidth || src.width, src.naturalHeight || src.height];

/** Crop transparent padding off an image (avatars come with lots of it). */
function trim(im) {
  const [w, h] = dims(im);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    if (d[(y * w + xx) * 4 + 3] > 8) { if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < 0) return im;
  const pad = 4;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad); maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1; out.height = maxY - minY + 1;
  out.getContext('2d').drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function silhouette(src, w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d');
  x.drawImage(src, 0, 0, c.width, c.height);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

export async function render(el, parts, query) {
  const settings = getSettings();
  const S = {
    wide: query.get('format') === 'thumb',
    style: '3d',
    bg: { a: BGS[0][0], b: BGS[0][1], kind: 'radial' },
    layers: [],
    sel: null,
  };
  const urls = new Set();
  const track = (u) => { urls.add(u); return u; };
  let ctrl = null;
  let drag = null;

  el.innerHTML = html`${pageHead({ eyebrow: 'Icon Maker', title: 'Icons and thumbnails', lede: 'Describe it and an AI model draws it. Add your Roblox avatar and text, then try it in a front page row.' })}
    <div class="studio">
      <div class="stack" id="controls">
        <div class="card tight">
          <div class="seg seg-full" id="format"><button data-f="icon">${icon('image')} Icon 512</button><button data-f="thumb">${icon('monitor')} Thumbnail 16:9</button></div>
        </div>

        <div class="card tight">
          <label class="label" for="prompt">What should be in it?</label>
          <textarea class="textarea" id="prompt" rows="3" placeholder="e.g. a shocked noob holding a glowing golden brainrot, explosion behind">${query.get('idea') || ''}</textarea>
          <div class="chips" id="styles" style="margin-top:10px">${Object.entries(STYLES).map(([k, s]) => html`<button class="chip" data-style="${k}">${s.label}</button>`)}</div>
          <button class="btn primary block" id="make" style="margin-top:12px">${icon('wand')} Make it</button>
          <div class="hint">Using ${engineName()}. ${settings.imageProvider === 'horde' && !settings.hordeKey ? 'The free queue can take 2 to 15 minutes. A free key in Settings moves you up the line.' : ''}</div>
        </div>

        <div class="card tight">
          <div class="label">Add</div>
          <div class="row wrap-ok" style="flex-wrap:wrap">
            <button class="btn sm" data-add="avatar">${icon('person')} My avatar</button>
            <button class="btn sm" data-add="text">${icon('text')} Text</button>
            <button class="btn sm" data-add="upload">${icon('upload')} Image</button>
            <input type="file" id="file" accept="image/*" hidden>
          </div>
          <form id="avatar-form" class="hide" style="margin-top:12px">
            <div class="row"><input class="input" name="user" placeholder="Roblox username" value="${settings.robloxUser || ''}" style="height:36px" autocomplete="off"><button class="btn sm primary" type="submit">Add</button></div>
            <div class="seg seg-full" id="pose" style="margin-top:8px"><button type="button" data-p="avatar" class="on">Full body</button><button type="button" data-p="bust">Bust</button><button type="button" data-p="headshot">Head</button></div>
          </form>
        </div>

        <div class="card tight">
          <div class="spread" style="margin-bottom:8px"><span class="label" style="margin:0">Background</span>
            <div class="seg" id="bgkind"><button data-k="radial">Glow</button><button data-k="linear">Fade</button><button data-k="burst">Burst</button></div></div>
          <div class="swatches" id="swatches">${BGS.map(([a, b], i) => html`<button class="swatch" data-bg="${i}" style="background:linear-gradient(135deg,${a},${b})" aria-label="Background ${i + 1}"></button>`)}</div>
          <div class="row" style="margin-top:10px;font-size:13px"><input type="color" id="bga" aria-label="Colour 1"><input type="color" id="bgb" aria-label="Colour 2"><span class="faint">or pick your own</span></div>
        </div>

        <div class="card tight">
          <div class="label">Layers</div>
          <div id="layers"></div>
          <div id="layer-edit"></div>
        </div>
      </div>

      <div>
        <div class="canvas-wrap" id="wrap">
          <canvas id="cv"></canvas>
          <div class="gen-overlay hide" id="overlay">
            <div><div class="spinner"></div><b id="gen-msg">Starting…</b><div class="faint" id="gen-sub" style="font-size:13px;margin-top:4px"></div>
              <button class="btn sm" id="cancel" style="margin-top:14px">${icon('x')} Cancel</button></div>
          </div>
        </div>
        <div class="hint" style="text-align:center">Drag things to move them. Scroll over the picture to resize the selected layer.</div>
        <div class="row wrap-ok" style="justify-content:center;margin-top:14px;flex-wrap:wrap">
          <button class="btn primary" data-dl="std">${icon('download')} <span id="dl-std">Download 512×512</span></button>
          <button class="btn" data-dl="big">${icon('download')} <span id="dl-big">Download 2048px</span></button>
          <button class="btn" id="save">${icon('save')} Save to My icons</button>
          <button class="btn" id="test">${icon('eye')} Test on the front page</button>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="section-head"><h2 class="h2">My icons</h2><span class="faint" id="gcount" style="font-size:13px"></span></div>
      <div id="gallery"></div>
    </div>`.s;

  const cv = el.querySelector('#cv');
  const ctx = cv.getContext('2d');
  const size = () => (S.wide ? [1280, 720] : [1024, 1024]);
  const coverW = (src) => { const [iw, ih] = dims(src); const [W, H] = size(); return Math.max(1, (H * iw) / (W * ih)); };
  const find = (id) => S.layers.find((l) => l.id === id);

  // ---------- drawing ----------
  function paintBg(c, W, H) {
    const { a, b, kind } = S.bg;
    let g;
    if (kind === 'linear') { g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, a); g.addColorStop(1, b); }
    else { g = c.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.78); g.addColorStop(0, a); g.addColorStop(1, b); }
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    if (kind === 'burst') {
      c.save();
      c.translate(W / 2, H * 0.45);
      c.fillStyle = 'rgba(255,255,255,.13)';
      const n = 18, R = Math.hypot(W, H);
      for (let i = 0; i < n; i += 2) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a0) * R, Math.sin(a0) * R); c.lineTo(Math.cos(a1) * R, Math.sin(a1) * R); c.closePath(); c.fill();
      }
      c.restore();
    }
  }

  function bbox(c, L, W, H) {
    if (L.kind === 'image') {
      const [iw, ih] = dims(L.img);
      const w = L.w * W, h = (w * ih) / iw;
      return { x: L.x * W - w / 2, y: L.y * H - h / 2, w, h };
    }
    const px = L.size * H;
    const f = FONTS[L.font] || FONTS.lilita;
    c.font = `${f.weight} ${px}px ${f.css}`;
    const lines = L.text.split('\n');
    const w = Math.max(...lines.map((s) => c.measureText(s).width), px * 0.5) + px * 0.3;
    const h = lines.length * px * 1.05 + px * 0.2;
    return { x: L.x * W - w / 2, y: L.y * H - h / 2, w, h };
  }

  function drawLayer(c, L, W, H) {
    if (L.kind === 'image') {
      const b = bbox(c, L, W, H);
      if (L.outline) {
        const key = `${Math.round(b.w)}x${Math.round(b.h)}`;
        if (L._silKey !== key) { L._sil = silhouette(L.img, b.w, b.h); L._silKey = key; }
        const t = Math.max(3, W * 0.009);
        for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; c.drawImage(L._sil, b.x + Math.cos(a) * t, b.y + Math.sin(a) * t, b.w, b.h); }
      }
      c.save();
      if (L.shadow) { c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = W * 0.03; c.shadowOffsetY = W * 0.012; }
      c.imageSmoothingQuality = 'high';
      c.drawImage(L.img, b.x, b.y, b.w, b.h);
      c.restore();
      return;
    }
    const px = L.size * H;
    const f = FONTS[L.font] || FONTS.lilita;
    c.font = `${f.weight} ${px}px ${f.css}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    const lines = L.text.split('\n');
    lines.forEach((line, i) => {
      const y = L.y * H + (i - (lines.length - 1) / 2) * px * 1.05;
      c.save();
      c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = px * 0.18; c.shadowOffsetY = px * 0.07;
      if (L.stroke) { c.lineWidth = px * 0.17; c.strokeStyle = L.stroke; c.strokeText(line, L.x * W, y); }
      else c.fillText(line, L.x * W, y);
      c.restore();
      c.fillStyle = L.color;
      c.fillText(line, L.x * W, y);
    });
  }

  function paint(c, W, H, { exporting = false } = {}) {
    c.clearRect(0, 0, W, H);
    paintBg(c, W, H);
    for (const L of S.layers) drawLayer(c, L, W, H);
    const sel = !exporting && find(S.sel);
    if (sel) {
      const b = bbox(c, sel, W, H);
      c.save();
      c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = Math.max(2, W / 400); c.setLineDash([10, 7]);
      c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 4;
      c.strokeRect(Math.max(2, b.x), Math.max(2, b.y), Math.min(W - 4, b.w), Math.min(H - 4, b.h));
      c.restore();
    }
  }

  let raf = 0;
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => paint(ctx, cv.width, cv.height)); };

  function setFormat(wide) {
    S.wide = wide;
    const [W, H] = size();
    cv.width = W; cv.height = H;
    cv.classList.toggle('wide', wide);
    for (const L of S.layers) if (L.cover) L.w = coverW(L.img);
    el.querySelectorAll('#format button').forEach((b) => b.classList.toggle('on', (b.dataset.f === 'thumb') === wide));
    el.querySelector('#dl-std').textContent = wide ? 'Download 1920×1080' : 'Download 512×512';
    el.querySelector('#dl-big').textContent = wide ? 'Download 4K' : 'Download 2048px';
    redraw();
  }

  // ---------- layers ----------
  async function addImage(src, { role = 'upload', name = 'Image', trimIt = false } = {}) {
    const url = src instanceof Blob ? track(URL.createObjectURL(src)) : src;
    let im = await loadImage(url);
    if (trimIt) { try { im = trim(im); } catch { /* keep as is */ } }
    const [iw, ih] = dims(im);
    const [W, H] = size();
    const L = { id: uid(), kind: 'image', role, name, img: im, x: 0.5, y: 0.5, w: 0.6, outline: false, shadow: false, cover: false };
    const aspectMatch = Math.abs(iw / ih - W / H) < 0.15 * (W / H);
    if (role === 'ai' || (role === 'upload' && aspectMatch)) {
      L.cover = true; L.w = coverW(im);
      const old = role === 'ai' ? S.layers.findIndex((l) => l.role === 'ai') : -1;
      if (old >= 0) S.layers.splice(old, 1, L); else S.layers.unshift(L);
    } else if (role === 'avatar') {
      L.outline = true; L.shadow = true;
      const hf = S.wide ? 0.92 : 0.86;
      L.w = (hf * H * iw) / ih / W;
      L.x = S.wide ? 0.74 : 0.5;
      L.y = 1 - hf / 2 - 0.02;
      S.layers.push(L);
    } else {
      L.shadow = true;
      S.layers.push(L);
    }
    S.sel = L.id;
    drawLayers(); redraw();
    return L;
  }

  async function addText(text = S.wide ? 'NEW UPDATE!' : 'NEW!') {
    await document.fonts.load(`400 60px "Lilita One"`).catch(() => {});
    const L = { id: uid(), kind: 'text', text, x: 0.5, y: S.wide ? 0.2 : 0.18, size: S.wide ? 0.15 : 0.13, color: '#ffffff', stroke: '#111111', font: 'lilita' };
    S.layers.push(L);
    S.sel = L.id;
    drawLayers(); redraw();
  }

  function drawLayers() {
    const box = el.querySelector('#layers');
    if (!S.layers.length) { box.innerHTML = '<p class="faint" style="margin:0;font-size:13px">Nothing yet. Make an AI picture or add your avatar.</p>'; el.querySelector('#layer-edit').innerHTML = ''; return; }
    box.innerHTML = html`${[...S.layers].reverse().map((L) => html`<div class="layer ${L.id === S.sel ? 'on' : ''}" data-layer="${L.id}">
      ${icon(L.kind === 'text' ? 'text' : L.role === 'avatar' ? 'person' : 'image', 'width="15" height="15"')}
      <span class="grow layer-name">${L.kind === 'text' ? `“${L.text.replace(/\n/g, ' ')}”` : L.name}</span>
      <button class="icon-btn sm" data-up="${L.id}" title="Bring forward">▲</button><button class="icon-btn sm" data-down="${L.id}" title="Send back">▼</button>
      <button class="icon-btn sm" data-rm="${L.id}" title="Remove">${icon('x', 'width="14" height="14"')}</button></div>`)}`.s;
    drawEdit();
  }

  function drawEdit() {
    const L = find(S.sel);
    const box = el.querySelector('#layer-edit');
    if (!L) { box.innerHTML = ''; return; }
    if (L.kind === 'image') {
      box.innerHTML = html`<div class="layer-props">
        <label class="label">Size</label><input type="range" min="5" max="${L.cover ? 300 : 200}" value="${Math.round(L.w * 100)}" data-prop="w">
        <div class="row wrap-ok" style="margin-top:8px;flex-wrap:wrap">
          <label class="check"><input type="checkbox" data-prop="outline" ${L.outline ? 'checked' : ''}> White outline</label>
          <label class="check"><input type="checkbox" data-prop="shadow" ${L.shadow ? 'checked' : ''}> Shadow</label>
          <button class="btn sm ghost" data-center>Center</button>
        </div></div>`.s;
    } else {
      box.innerHTML = html`<div class="layer-props">
        <textarea class="textarea" rows="2" data-prop="text" style="min-height:58px">${L.text}</textarea>
        <div class="seg seg-full" style="margin-top:8px">${Object.entries(FONTS).map(([k, f]) => html`<button data-font="${k}" class="${L.font === k ? 'on' : ''}">${f.label}</button>`)}</div>
        <label class="label" style="margin-top:10px">Size</label><input type="range" min="4" max="40" value="${Math.round(L.size * 100)}" data-prop="size">
        <div class="row" style="margin-top:8px;font-size:13px">
          <input type="color" value="${L.color}" data-prop="color" aria-label="Text colour"><span class="muted">Fill</span>
          <input type="color" value="${L.stroke || '#111111'}" data-prop="stroke" aria-label="Outline colour"><label class="check"><input type="checkbox" data-prop="hasStroke" ${L.stroke ? 'checked' : ''}> Outline</label>
          <button class="btn sm ghost" data-center>Center</button>
        </div></div>`.s;
    }
  }

  on(el, 'click', '[data-layer]', (e, row) => { if (e.target.closest('button')) return; S.sel = row.dataset.layer; drawLayers(); redraw(); });
  on(el, 'click', '[data-up],[data-down]', (e, b) => {
    const id = b.dataset.up || b.dataset.down;
    const i = S.layers.findIndex((l) => l.id === id);
    const j = b.dataset.up ? i + 1 : i - 1;
    if (j < 0 || j >= S.layers.length) return;
    [S.layers[i], S.layers[j]] = [S.layers[j], S.layers[i]];
    drawLayers(); redraw();
  });
  on(el, 'click', '[data-rm]', (e, b) => { S.layers = S.layers.filter((l) => l.id !== b.dataset.rm); if (S.sel === b.dataset.rm) S.sel = null; drawLayers(); redraw(); });
  on(el, 'click', '[data-center]', () => { const L = find(S.sel); if (L) { L.x = 0.5; if (L.kind === 'image' && L.cover) L.y = 0.5; redraw(); } });
  on(el, 'click', '[data-font]', async (e, b) => {
    const L = find(S.sel); if (!L) return;
    L.font = b.dataset.font;
    const f = FONTS[L.font];
    await document.fonts.load(`${f.weight} 60px ${f.css}`).catch(() => {});
    drawEdit(); redraw();
  });
  on(el, 'input', '[data-prop]', (e, inp) => {
    const L = find(S.sel); if (!L) return;
    const p = inp.dataset.prop;
    if (p === 'w') L.w = inp.value / 100;
    else if (p === 'size') L.size = inp.value / 100;
    else if (p === 'text') { L.text = inp.value || ' '; const n = el.querySelector(`[data-layer="${L.id}"] .layer-name`); if (n) n.textContent = `“${L.text.replace(/\n/g, ' ')}”`; }
    else if (p === 'color') L.color = inp.value;
    else if (p === 'stroke') { if (L.stroke) L.stroke = inp.value; }
    else if (p === 'hasStroke') L.stroke = inp.checked ? el.querySelector('[data-prop="stroke"]').value : null;
    else if (p === 'outline' || p === 'shadow') L[p] = inp.checked;
    redraw();
  });

  // ---------- canvas dragging ----------
  const toCanvas = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cv.width, y: ((e.clientY - r.top) / r.height) * cv.height }; };
  const hitTest = (p) => [...S.layers].reverse().find((L) => { const b = bbox(ctx, L, cv.width, cv.height); return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; });
  cv.addEventListener('pointerdown', (e) => {
    const p = toCanvas(e);
    const L = hitTest(p);
    S.sel = L?.id || null;
    if (L) { drag = { L, dx: p.x - L.x * cv.width, dy: p.y - L.y * cv.height }; cv.setPointerCapture(e.pointerId); }
    drawLayers(); redraw();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = toCanvas(e);
    drag.L.x = clamp((p.x - drag.dx) / cv.width, -0.5, 1.5);
    drag.L.y = clamp((p.y - drag.dy) / cv.height, -0.5, 1.5);
    redraw();
  });
  const endDrag = () => { drag = null; };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('wheel', (e) => {
    const L = find(S.sel); if (!L) return;
    e.preventDefault();
    const k = e.deltaY < 0 ? 1.05 : 0.952;
    if (L.kind === 'image') L.w = clamp(L.w * k, 0.05, 4); else L.size = clamp(L.size * k, 0.03, 0.6);
    drawEdit(); redraw();
  }, { passive: false });
  const onKey = (e) => {
    if (!S.sel || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { S.layers = S.layers.filter((l) => l.id !== S.sel); S.sel = null; drawLayers(); redraw(); }
  };
  document.addEventListener('keydown', onKey);

  // ---------- controls ----------
  on(el, 'click', '#format button', (e, b) => setFormat(b.dataset.f === 'thumb'));
  const drawStyles = () => el.querySelectorAll('#styles .chip').forEach((c) => c.classList.toggle('on', c.dataset.style === S.style));
  on(el, 'click', '#styles .chip', (e, c) => { S.style = c.dataset.style; drawStyles(); });
  const drawBg = () => {
    el.querySelectorAll('#bgkind button').forEach((b) => b.classList.toggle('on', b.dataset.k === S.bg.kind));
    el.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('on', BGS[s.dataset.bg][0] === S.bg.a && BGS[s.dataset.bg][1] === S.bg.b));
    el.querySelector('#bga').value = S.bg.a; el.querySelector('#bgb').value = S.bg.b;
  };
  on(el, 'click', '#bgkind button', (e, b) => { S.bg.kind = b.dataset.k; drawBg(); redraw(); });
  on(el, 'click', '.swatch', (e, s) => { [S.bg.a, S.bg.b] = BGS[s.dataset.bg]; drawBg(); redraw(); });
  el.querySelector('#bga').addEventListener('input', (e) => { S.bg.a = e.target.value; drawBg(); redraw(); });
  el.querySelector('#bgb').addEventListener('input', (e) => { S.bg.b = e.target.value; drawBg(); redraw(); });

  const fileIn = el.querySelector('#file');
  const avatarForm = el.querySelector('#avatar-form');
  let pose = 'avatar';
  on(el, 'click', '[data-add]', (e, b) => {
    const a = b.dataset.add;
    if (a === 'text') addText();
    if (a === 'upload') fileIn.click();
    if (a === 'avatar') { avatarForm.classList.toggle('hide'); if (!avatarForm.classList.contains('hide')) avatarForm.user.focus(); }
  });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0]; fileIn.value = '';
    if (!f) return;
    try { await addImage(f, { role: 'upload', name: f.name.slice(0, 30) }); } catch (err) { toast(err.message, { error: true }); }
  });
  on(avatarForm, 'click', '#pose button', (e, b) => { pose = b.dataset.p; avatarForm.querySelectorAll('#pose button').forEach((x) => x.classList.toggle('on', x === b)); });
  avatarForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = avatarForm.user.value.trim();
    if (!name) return;
    const btn = avatarForm.querySelector('[type=submit]');
    btn.disabled = true; btn.textContent = '…';
    try {
      const u = await userByName(name);
      setSettings({ robloxUser: u.name });
      const url = await avatarUrl(u.id, pose);
      await addImage(url, { role: 'avatar', name: `Avatar (${u.name})`, trimIt: true });
      avatarForm.classList.add('hide');
    } catch (err) { toast(err.message, { error: true }); }
    btn.disabled = false; btn.textContent = 'Add';
  });

  // ---------- AI ----------
  const overlay = el.querySelector('#overlay');
  el.querySelector('#cancel').addEventListener('click', () => ctrl?.abort());
  el.querySelector('#make').addEventListener('click', async () => {
    const idea = el.querySelector('#prompt').value.trim();
    if (!idea) { toast('Describe what should be in it first.', { error: true }); el.querySelector('#prompt').focus(); return; }
    const makeBtn = el.querySelector('#make');
    makeBtn.disabled = true;
    overlay.classList.remove('hide');
    const msg = el.querySelector('#gen-msg'), sub = el.querySelector('#gen-sub');
    msg.textContent = `Sending to ${engineName()}…`; sub.textContent = '';
    ctrl = new AbortController();
    const wide = S.wide;
    try {
      const prompt = buildPrompt(idea, { style: S.style, wide });
      const r = await generateImage(prompt, {
        wide, signal: ctrl.signal,
        onStatus: (s) => {
          msg.textContent = s.processing ? 'Painting your picture…' : s.queue ? `In line: number ${s.queue}` : 'Waiting for a free AI worker…';
          sub.textContent = `${Math.round(s.elapsed)}s so far${s.wait ? ` · about ${Math.max(1, Math.round(s.wait))}s left` : ''}`;
        },
      });
      await gallery.put({ id: uid(), created: Date.now(), kind: 'ai', wide, blob: r.blob, name: idea.slice(0, 80), prompt, model: r.model, engine: r.engine });
      if (wide !== S.wide) setFormat(wide);
      await addImage(r.blob, { role: 'ai', name: 'AI picture' });
      drawGallery();
      toast('Done. Saved to My icons.');
    } catch (err) {
      if (err.name !== 'AbortError') toast(err.message, { error: true, ms: 6000 });
    } finally {
      overlay.classList.add('hide');
      makeBtn.disabled = false;
      ctrl = null;
    }
  });

  // ---------- export ----------
  async function renderBlob(W, H) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    paint(c.getContext('2d'), W, H, { exporting: true });
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not export the image.'))), 'image/png'));
  }
  const fileName = (sfx) => `${slug(el.querySelector('#prompt').value || 'roblox-icon')}-${S.wide ? 'thumbnail' : 'icon'}-${sfx}.png`;
  on(el, 'click', '[data-dl]', async (e, b) => {
    if (!S.layers.length && !(await confirmBox('There is only a background so far. Download anyway?', { yes: 'Download', danger: false }))) return;
    const big = b.dataset.dl === 'big';
    const [W, H] = S.wide ? (big ? [3840, 2160] : [1920, 1080]) : (big ? [2048, 2048] : [512, 512]);
    try { download(fileName(`${W}x${H}`), await renderBlob(W, H)); } catch (err) { toast(err.message, { error: true }); }
  });
  async function saveDesign() {
    const [W, H] = S.wide ? [1280, 720] : [1024, 1024];
    const item = { id: uid(), created: Date.now(), kind: 'design', wide: S.wide, blob: await renderBlob(W, H), name: el.querySelector('#prompt').value.trim().slice(0, 80) || 'My design' };
    await gallery.put(item);
    drawGallery();
    return item;
  }
  el.querySelector('#save').addEventListener('click', async () => { try { await saveDesign(); toast('Saved to My icons'); } catch (err) { toast(err.message, { error: true }); } });
  el.querySelector('#test').addEventListener('click', async () => {
    try { const item = await saveDesign(); location.hash = `#/fpt?icon=${item.id}`; } catch (err) { toast(err.message, { error: true }); }
  });

  // ---------- gallery ----------
  async function drawGallery() {
    const box = el.querySelector('#gallery');
    let list = [];
    try { list = await gallery.all(); } catch { /* private mode */ }
    el.querySelector('#gcount').textContent = list.length ? `${list.length} saved in this browser` : '';
    if (!list.length) { box.innerHTML = '<div class="empty" style="padding:30px">Pictures you make and designs you save show up here.</div>'; return; }
    box.innerHTML = '<div class="gallery"></div>';
    const g = box.firstChild;
    for (const it of list) {
      const d = document.createElement('div');
      d.className = 'gi' + (it.wide ? ' wide' : '');
      d.dataset.gi = it.id;
      d.title = it.name || '';
      const im = document.createElement('img');
      im.src = track(URL.createObjectURL(it.blob));
      im.alt = it.name || '';
      d.appendChild(im);
      d.insertAdjacentHTML('beforeend', html`<span class="pill gi-tag">${it.kind === 'ai' ? 'AI' : 'Design'}</span>`.s);
      g.appendChild(d);
    }
  }
  on(el, 'click', '[data-gi]', async (e, d) => {
    const it = await gallery.get(d.dataset.gi);
    if (!it) return;
    const url = d.querySelector('img').src;
    const m = modal(html`<img src="${url}" alt="" style="width:100%;border-radius:10px;border:1px solid var(--line)">
      <div style="margin:12px 0 4px;font-weight:600">${it.name || 'Untitled'}</div>
      <div class="faint" style="font-size:12.5px">${it.kind === 'ai' ? `${it.engine || 'AI'}${it.model ? ' · ' + it.model : ''}` : 'Design'} · ${new Date(it.created).toLocaleString()}</div>
      <div class="row wrap-ok" style="margin-top:16px;flex-wrap:wrap">
        <button class="btn primary sm" data-m="use">${icon('wand')} Edit in studio</button>
        <button class="btn sm" data-m="dl">${icon('download')} Download</button>
        <a class="btn sm" href="#/fpt?icon=${it.id}" data-close>${icon('eye')} Front Page Test</a>
        <button class="btn sm ghost danger" data-m="del">${icon('trash')} Delete</button>
      </div>`.s);
    m.el.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-m]');
      if (!b) return;
      if (b.dataset.m === 'use') {
        m.close();
        if (it.wide !== S.wide) setFormat(it.wide);
        await addImage(it.blob, { role: it.kind === 'ai' ? 'ai' : 'upload', name: it.kind === 'ai' ? 'AI picture' : 'Saved design' });
        window.scrollTo({ top: el.querySelector('.studio').offsetTop - 70, behavior: 'smooth' });
      }
      if (b.dataset.m === 'dl') download(`${slug(it.name || 'icon')}.png`, it.blob);
      if (b.dataset.m === 'del') {
        m.close();
        if (await confirmBox('Delete this picture? It cannot be undone.')) { await gallery.del(it.id); drawGallery(); }
      }
    });
  });

  // ---------- start ----------
  setFormat(S.wide);
  drawStyles(); drawBg(); drawLayers(); drawGallery();
  document.fonts.load('400 60px "Lilita One"').then(redraw).catch(() => {});
  const edit = query.get('edit');
  if (edit) gallery.get(edit).then((it) => it && (setFormat(it.wide), addImage(it.blob, { role: it.kind === 'ai' ? 'ai' : 'upload', name: 'Saved design' }))).catch(() => {});

  return () => {
    ctrl?.abort();
    document.removeEventListener('keydown', onKey);
    cancelAnimationFrame(raf);
    setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 1000);
  };
}
