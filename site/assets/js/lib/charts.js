// Tiny SVG charts: sparklines and an interactive line chart.

import { short, dateShort, dateTime, int } from './format.js';

export function sparkline(values, { w = 96, h = 28, color } = {}) {
  const v = (values || []).filter((x) => x != null);
  if (v.length < 2) return `<svg class="spark" width="${w}" height="${h}"><line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="var(--line-2)" stroke-dasharray="2 3"/></svg>`;
  const min = Math.min(...v), max = Math.max(...v);
  const span = max - min || 1;
  const pts = v.map((x, i) => [(i / (v.length - 1)) * w, h - 2 - ((x - min) / span) * (h - 4)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const c = color || (v[v.length - 1] >= v[0] ? 'var(--up)' : 'var(--down)');
  const last = pts[pts.length - 1];
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path class="line" d="${d}" stroke="${c}"/><circle cx="${last[0]}" cy="${last[1]}" r="2.2" fill="${c}"/></svg>`;
}

/**
 * Line chart with hover. points: [{t, v}] (t in ms).
 * Renders into `el`, sized to its width. Returns a cleanup function.
 */
export function lineChart(el, points, { height = 240, step = 'h', fmt = int } = {}) {
  el.classList.add('chart');
  const draw = () => {
    const W = Math.max(280, el.clientWidth || 600);
    const H = height;
    const pad = { l: 46, r: 12, t: 12, b: 26 };
    if (points.length < 2) {
      el.innerHTML = `<div class="empty" style="padding:36px 20px">Not enough history yet. GitHub adds a point every hour.</div>`;
      return;
    }
    const t0 = points[0].t, t1 = points[points.length - 1].t;
    const vs = points.map((p) => p.v);
    let min = Math.min(...vs), max = Math.max(...vs);
    if (min === max) { min = min * 0.9; max = max * 1.1 + 1; }
    const padV = (max - min) * 0.08;
    min = Math.max(0, min - padV); max = max + padV;
    const x = (t) => pad.l + ((t - t0) / (t1 - t0 || 1)) * (W - pad.l - pad.r);
    const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
    const line = points.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
    const area = line + ` L${x(t1).toFixed(1)} ${H - pad.b} L${x(t0).toFixed(1)} ${H - pad.b} Z`;
    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const v = min + ((max - min) * i) / 4;
      const yy = y(v).toFixed(1);
      grid += `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}"/><text class="axis" x="${pad.l - 8}" y="${+yy + 4}" text-anchor="end">${short(v)}</text>`;
    }
    const ticks = Math.min(6, points.length);
    for (let i = 0; i < ticks; i++) {
      const t = t0 + ((t1 - t0) * i) / Math.max(1, ticks - 1);
      grid += `<text class="axis" x="${x(t).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === ticks - 1 ? 'end' : 'middle'}">${step === 'h' && t1 - t0 < 3 * 86400000 ? dateTime(t) : dateShort(t)}</text>`;
    }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${grid}<path class="area" d="${area}"/><path class="line" d="${line}"/><line class="hover-line hide" y1="${pad.t}" y2="${H - pad.b}"/><circle class="hover-dot hide" r="4"/></svg><div class="chart-tip hide"></div>`;
    const svg = el.querySelector('svg');
    const hl = svg.querySelector('.hover-line'), hd = svg.querySelector('.hover-dot'), tip = el.querySelector('.chart-tip');
    svg.addEventListener('mousemove', (e) => {
      const r = svg.getBoundingClientRect();
      const mx = ((e.clientX - r.left) / r.width) * W;
      const t = t0 + ((mx - pad.l) / (W - pad.l - pad.r)) * (t1 - t0);
      let best = points[0];
      for (const p of points) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
      const px = x(best.t), py = y(best.v);
      hl.setAttribute('x1', px); hl.setAttribute('x2', px); hd.setAttribute('cx', px); hd.setAttribute('cy', py);
      hl.classList.remove('hide'); hd.classList.remove('hide'); tip.classList.remove('hide');
      tip.style.left = (px / W) * r.width + 'px';
      tip.style.top = (py / H) * r.height + 'px';
      tip.innerHTML = `<b>${fmt(best.v)}</b> <span class="muted">${step === 'h' ? dateTime(best.t) : dateShort(best.t)}</span>`;
    });
    svg.addEventListener('mouseleave', () => { hl.classList.add('hide'); hd.classList.add('hide'); tip.classList.add('hide'); });
  };
  draw();
  const ro = new ResizeObserver(() => draw());
  ro.observe(el);
  return () => ro.disconnect();
}

export function scoreRing(score, size = 92) {
  const r = size / 2 - 7, c = 2 * Math.PI * r;
  const col = score >= 70 ? 'var(--up)' : score >= 45 ? 'var(--warn)' : 'var(--down)';
  return `<svg class="score-ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="7"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(c * score) / 100} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle">${Math.round(score)}</text></svg>`;
}
