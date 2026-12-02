// Cleaning up game names so two of them can be compared.

const BRACKETS = /\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|【[^】]*】/g;

/** Name without tags, emoji or "| update notes". */
export function clean(name) {
  return String(name || '')
    .replace(BRACKETS, ' ')
    .split(/\s[|•–—-]\s|:\s/)[0]
    .replace(/[^\p{L}\p{N}'’+& ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export const norm = (s) => clean(s).toLowerCase().replace(/['’]/g, '');

/** Word stem that matches singular and plural ("bunny" / "bunnies" both give "bunny"). */
export function stem(w) {
  w = w.toLowerCase().replace(/['’]/g, '');
  if (w.length > 4 && /(xes|ches|shes|sses|zes|oes)$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  return w.replace(/ie$/, 'y');
}
