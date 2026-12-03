// Looks at icon pixels to judge which icons in a row catch the eye.
// Everything is ranked against the other icons in the same row, never
// against a fixed scale, so a score can't top out just because an icon
// is bright.

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load that image.'));
    img.src = src;
  });
}

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const f3 = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function toLab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = f3((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const y = f3(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = f3((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** The image as a small grid of Lab colours (how eyes see colour difference). */
export function labGrid(img, N = 48) {
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  const W = N, H = Math.max(8, Math.round((N * h0) / w0));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data;
  const lab = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const [L, a, b] = toLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    lab[i * 3] = L; lab[i * 3 + 1] = a; lab[i * 3 + 2] = b;
  }
  return { W, H, lab };
}

// Page colour behind the row in Roblox's dark and light themes.
const PAGE = { dark: [8, 0, 0], light: [97, 0, 0] };

export const MEASURES = {
  colour: { name: 'Colour strength', better: 'high' },
  contrast: { name: 'Contrast', better: 'high' },
  subject: { name: 'Clear main subject', better: 'high' },
  calm: { name: 'Not too busy', better: 'low' },
};

/**
 * Ranks a row of icons by how much each one pulls the eye: how far its
 * colours sit from the average colour of the row and the page behind it
 * (the idea behind frequency-tuned saliency maps). An icon that looks like
 * everything around it scores low however bright it is.
 * Also measures colour strength, contrast, subject and busyness, each
 * ranked within the row. Rank 1 is best. Entries for missing grids are null.
 */
export function rankRow(grids, theme = 'dark') {
  const ok = grids.filter(Boolean);
  if (!ok.length) return grids.map(() => null);
  // Average colour of the row, with the page counted as one more tile.
  const m = [0, 0, 0];
  for (const g of ok) {
    const n = g.lab.length / 3;
    const s = [0, 0, 0];
    for (let i = 0; i < g.lab.length; i += 3) { s[0] += g.lab[i]; s[1] += g.lab[i + 1]; s[2] += g.lab[i + 2]; }
    for (let k = 0; k < 3; k++) m[k] += s[k] / n;
  }
  const page = PAGE[theme] || PAGE.dark;
  for (let k = 0; k < 3; k++) m[k] = (m[k] + page[k]) / (ok.length + 1);

  const out = grids.map((g) => {
    if (!g) return null;
    const { W, H, lab } = g;
    const n = W * H;
    const dist = new Float32Array(n);
    let chroma = 0, sumL = 0, sumL2 = 0, busy = 0;
    const cen = [0, 0, 0], bor = [0, 0, 0];
    let cN = 0, bN = 0;
    for (let i = 0; i < n; i++) {
      const L = lab[i * 3], a = lab[i * 3 + 1], b = lab[i * 3 + 2];
      const dl = L - m[0], da = a - m[1], db = b - m[2];
      // Lightness counts for less than hue and saturation: a white icon on a
      // dark page is noticed, but a strong colour is noticed more.
      dist[i] = Math.sqrt(0.5 * dl * dl + da * da + db * db);
      chroma += Math.hypot(a, b);
      sumL += L; sumL2 += L * L;
      const px = i % W, py = (i / W) | 0;
      if (px > W * 0.25 && px < W * 0.75 && py > H * 0.25 && py < H * 0.75) { cen[0] += L; cen[1] += a; cen[2] += b; cN++; }
      if (px < W * 0.12 || px >= W * 0.88 || py < H * 0.12 || py >= H * 0.88) { bor[0] += L; bor[1] += a; bor[2] += b; bN++; }
      if (px < W - 1) busy += Math.abs(lab[(i + 1) * 3] - L);
      if (py < H - 1) busy += Math.abs(lab[(i + W) * 3] - L);
    }
    const sorted = Array.from(dist).sort((p, q) => q - p);
    const k30 = Math.max(1, Math.floor(n * 0.3));
    let top = 0;
    for (let i = 0; i < k30; i++) top += sorted[i];
    const mean = sorted.reduce((p, q) => p + q, 0) / n;
    const meanL = sumL / n;
    return {
      // Half the whole icon, half its strongest 30%: a small bright subject on a
      // plain background still counts.
      pull: 0.5 * mean + 0.5 * (top / k30),
      colour: chroma / n,
      contrast: Math.sqrt(Math.max(0, sumL2 / n - meanL * meanL)),
      subject: Math.hypot(cen[0] / cN - bor[0] / bN, cen[1] / cN - bor[1] / bN, cen[2] / cN - bor[2] / bN),
      calm: busy / (2 * n),
    };
  });

  const live = out.filter(Boolean);
  for (const key of ['pull', ...Object.keys(MEASURES)]) {
    const low = MEASURES[key]?.better === 'low';
    const order = [...live].sort((p, q) => (low ? p[key] - q[key] : q[key] - p[key]));
    const best = order[0][key];
    order.forEach((r, i) => {
      r.rank = r.rank || {};
      r.rank[key] = i + 1;
      r.share = r.share || {};
      // How close it gets to the best icon in the row on this measure, 0-1.
      r.share[key] = low ? (r[key] ? Math.min(1, best / r[key]) : 1) : (best ? r[key] / best : 1);
    });
  }
  return out;
}

export const ordinal = (n) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  return n + s;
};

/** Tips for the measures where an icon sits in the bottom half of its row. */
export function tipsFor(r, count, bestName = {}) {
  const half = Math.ceil(count / 2);
  const tips = [];
  const by = (k) => (bestName[k] ? ` ${bestName[k]} does this best here.` : '');
  if (r.rank.colour > half) tips.push({ k: 'colour', title: 'Weaker colour than most of the row', text: `Push saturation and use two strong, opposite colours.${by('colour')}` });
  if (r.rank.contrast > half) tips.push({ k: 'contrast', title: 'Less contrast than most of the row', text: `Light and dark parts sit close together, so it goes flat at small size. Add a bright highlight or a darker background.${by('contrast')}` });
  if (r.rank.subject > half) tips.push({ k: 'subject', title: 'The main thing doesn\'t separate as well', text: `The middle blends into the edges more than most icons here. Put one big character or object in the centre and make the background plainer.${by('subject')}` });
  if (r.rank.calm > half) tips.push({ k: 'calm', title: 'Busier than most of the row', text: `More small detail than most icons here, which turns to noise on a phone. Cut the clutter and make the main thing bigger.${by('calm')}` });
  return tips;
}
