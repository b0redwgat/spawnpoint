// Looks at icon pixels to judge how much an icon stands out in a row of others.
// Heuristics only: colour, contrast, subject separation and busyness.

import { clamp } from './util.js';

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load that image.'));
    img.src = src;
  });
}

export function features(img) {
  const N = 64;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true });
  const s = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const sx = ((img.naturalWidth || img.width) - s) / 2, sy = ((img.naturalHeight || img.height) - s) / 2;
  x.drawImage(img, sx, sy, s, s, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data;
  const lum = new Float32Array(N * N);
  let sumL = 0, sumS = 0, mr = 0, mg = 0, mb = 0;
  let rgS = 0, rgS2 = 0, ybS = 0, ybS2 = 0;
  let cL = 0, cN = 0, bL = 0, bN = 0, cR = 0, cG = 0, cB = 0, bR = 0, bG = 0, bB = 0, cS = 0, bS = 0;
  const hues = new Float32Array(12);
  for (let i = 0; i < N * N; i++) {
    const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255;
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    lum[i] = L; sumL += L; sumS += sat; mr += r; mg += g; mb += b;
    const rg = r - g, yb = 0.5 * (r + g) - b;
    rgS += rg; rgS2 += rg * rg; ybS += yb; ybS2 += yb * yb;
    if (mx - mn > 0.08) {
      let h;
      if (mx === r) h = ((g - b) / (mx - mn) + 6) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4;
      hues[Math.floor(h * 2) % 12] += sat;
    }
    const px = i % N, py = Math.floor(i / N);
    const center = px > N * 0.25 && px < N * 0.75 && py > N * 0.25 && py < N * 0.75;
    const border = px < N * 0.12 || px > N * 0.88 || py < N * 0.12 || py > N * 0.88;
    if (center) { cL += L; cN++; cR += r; cG += g; cB += b; cS += sat; }
    if (border) { bL += L; bN++; bR += r; bG += g; bB += b; bS += sat; }
  }
  const n = N * N;
  const meanL = sumL / n;
  let varL = 0;
  for (let i = 0; i < n; i++) varL += (lum[i] - meanL) ** 2;
  let edges = 0;
  for (let y = 0; y < N - 1; y++) for (let xx = 0; xx < N - 1; xx++) {
    const i = y * N + xx;
    edges += Math.abs(lum[i + 1] - lum[i]) + Math.abs(lum[i + N] - lum[i]);
  }
  const sdRg = Math.sqrt(Math.max(0, rgS2 / n - (rgS / n) ** 2)), sdYb = Math.sqrt(Math.max(0, ybS2 / n - (ybS / n) ** 2));
  const colorful = Math.sqrt(sdRg ** 2 + sdYb ** 2) + 0.3 * Math.sqrt((rgS / n) ** 2 + (ybS / n) ** 2);
  const centerColorGap = Math.hypot(cR / cN - bR / bN, cG / cN - bG / bN, cB / cN - bB / bN);
  const centerPop = Math.abs(cL / cN - bL / bN) * 0.6 + centerColorGap * 0.4 + Math.max(0, cS / cN - bS / bN) * 0.3;
  let hue = 0;
  for (let k = 1; k < 12; k++) if (hues[k] > hues[hue]) hue = k;
  return {
    lum: meanL, sat: sumS / n, colorful, contrast: Math.sqrt(varL / n), edges: edges / ((N - 1) * (N - 1) * 2),
    centerPop, mean: [mr / n, mg / n, mb / n], hue: hue * 30,
  };
}

const avg = (arr, k) => arr.reduce((a, f) => a + f[k], 0) / (arr.length || 1);

/** Score 0-100 for how much `t` stands out among `others` (feature objects). */
export function standOut(t, others) {
  const dist = others.length ? others.reduce((a, o) => a + Math.hypot(t.mean[0] - o.mean[0], t.mean[1] - o.mean[1], t.mean[2] - o.mean[2]), 0) / others.length : 0.3;
  const rowColor = avg(others, 'colorful');
  const parts = {
    distinct: clamp(dist / 0.42, 0, 1),
    color: clamp(0.5 + (t.colorful - rowColor) / 0.35, 0, 1) * 0.6 + clamp(t.colorful / 0.55, 0, 1) * 0.4,
    contrast: clamp(t.contrast / 0.27, 0, 1),
    subject: clamp(t.centerPop / 0.28, 0, 1),
    clean: 1 - clamp((t.edges - 0.09) / 0.12, 0, 1),
  };
  const score = 100 * (parts.distinct * 0.3 + parts.color * 0.22 + parts.contrast * 0.18 + parts.subject * 0.18 + parts.clean * 0.12);
  return { score: Math.round(score), parts, dist };
}

export function tipsFor(parts) {
  const tips = [];
  if (parts.distinct < 0.45) tips.push({ k: 'distinct', title: 'It blends into the row', text: 'Its overall colour is close to the icons around it. Try a background colour none of the top games use.' });
  if (parts.color < 0.45) tips.push({ k: 'color', title: 'Colours are flat', text: 'The row is more colourful. Push saturation and use two strong, opposite colours.' });
  if (parts.contrast < 0.45) tips.push({ k: 'contrast', title: 'Low contrast', text: 'Light and dark areas are too close. Add a bright highlight or a darker background so it reads at small size.' });
  if (parts.subject < 0.45) tips.push({ k: 'subject', title: 'No clear subject', text: 'The middle does not separate from the edges. Put one big character or object in the centre and simplify behind it.' });
  if (parts.clean < 0.45) tips.push({ k: 'clean', title: 'Too busy', text: 'Lots of small detail turns to noise at phone size. Cut the clutter and make the main thing bigger.' });
  return tips;
}
