// Number, time and percent formatting.

const UNITS = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];

export function short(n, digits = 1) {
  if (n == null || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (Math.round(a) < 1000) return String(Math.round(n));
  const fmt = (x) => x.toFixed(Math.abs(x) >= 100 ? 0 : digits).replace(/\.0+$/, '');
  for (let i = 0; i < UNITS.length; i++) {
    const [u, s] = UNITS[i];
    if (a < u && i < UNITS.length - 1) continue;
    const v = fmt(n / u);
    // 999,950 rounds to "1000K"; show it as "1M" instead.
    if (Math.abs(Number(v)) >= 1000 && i > 0) return fmt(n / UNITS[i - 1][0]) + UNITS[i - 1][1];
    return v + s;
  }
  return String(Math.round(n));
}

export const int = (n) => (n == null || Number.isNaN(n) ? '—' : Math.round(n).toLocaleString('en-US'));

export function pct(x, digits = 0, signed = false) {
  if (x == null || Number.isNaN(x) || !Number.isFinite(x)) return '—';
  const v = (x * 100).toFixed(digits);
  return (signed && x > 0 ? '+' : '') + v + '%';
}

export function growth(x) {
  if (x == null || !Number.isFinite(x)) return '—';
  if (x >= 9.995) return '+' + (x >= 999.5 ? short(x * 100) : int(x * 100)) + '%';
  return pct(x, Math.abs(x) < 0.1 ? 1 : 0, true);
}

export const growthClass = (x) => (x == null ? 'faint' : x > 0.005 ? 'up' : x < -0.005 ? 'down' : 'muted');

export function usd(n) {
  if (n == null || Number.isNaN(n)) return '—';
  if (Math.abs(n) >= 1000) return '$' + short(n);
  return '$' + Math.round(n).toLocaleString('en-US');
}

export const robux = (n) => (n == null ? '—' : 'R$ ' + short(n));

export function ago(date) {
  if (!date) return '—';
  const d = typeof date === 'number' ? date : new Date(date).getTime();
  const s = Math.max(0, (Date.now() - d) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 86400 * 30) return Math.floor(s / 86400) + 'd ago';
  if (s < 86400 * 365) return Math.floor(s / 86400 / 30) + 'mo ago';
  return (s / 86400 / 365).toFixed(1).replace(/\.0$/, '') + 'y ago';
}

export const daysSince = (date) => (date ? (Date.now() - new Date(date).getTime()) / 86400000 : null);

export function age(date) {
  const d = daysSince(date);
  if (d == null) return '—';
  if (d < 1) return 'today';
  if (d < 60) return Math.floor(d) + 'd';
  if (d < 730) return Math.floor(d / 30) + 'mo';
  return (d / 365).toFixed(1).replace(/\.0$/, '') + 'y';
}

export const likeRatio = (g) => (g && g.up + g.down > 0 ? g.up / (g.up + g.down) : null);

export function dateShort(t) {
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
export function dateTime(t) {
  return new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric' });
}
