// Big numbers. Stardust is a JS double, which is exact to about 15 digits and runs to 1.8e308.
// The pacing keeps a full game well inside that (late game reaches about 1e60–1e90), so a
// double is enough; what idle games need is readable formatting all the way up, which this does.

const SHORT = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No'];
const LONG = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion', 'septillion', 'octillion', 'nonillion'];
// Above nonillion: unit prefix + tens name (decillion, undecillion … novemnonagintillion).
const UNITS = ['', 'Un', 'Duo', 'Tre', 'Quattuor', 'Quin', 'Sex', 'Septen', 'Octo', 'Novem'];
const TENS = ['', 'Dec', 'Vigint', 'Trigint', 'Quadragint', 'Quinquagint', 'Sexagint', 'Septuagint', 'Octogint', 'Nonagint'];
const UNITS_S = ['', 'U', 'D', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'O', 'N'];
const TENS_S = ['', 'Dc', 'Vg', 'Tg', 'Qd', 'Qq', 'Sg', 'St', 'Og', 'Ng'];

export type NumberStyle = 'short' | 'long' | 'sci';

function groupName(g: number, long: boolean): string {
  if (g < SHORT.length) return long ? LONG[g] : SHORT[g];
  const n = g - 1; // 10 → decillion (n = 10)
  const u = n % 10, t = Math.floor(n / 10);
  if (t >= 10) return '';
  return long ? (UNITS[u] + TENS[t].toLowerCase() + 'illion').replace(/^./, c => c.toUpperCase()).toLowerCase() : UNITS_S[u] + TENS_S[t];
}

/** Readable number: 1,234 · 12.3K · 4.56 Qa · 7.89e120. Small values keep one decimal. */
export function fmt(n: number, style: NumberStyle = 'short', digits = 3): string {
  if (!Number.isFinite(n)) return n > 0 ? '∞' : n < 0 ? '−∞' : '—';
  if (n < 0) return '−' + fmt(-n, style, digits);
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : Math.floor(n).toLocaleString('en-US');
  if (n < 1e6 && style !== 'sci') return Math.floor(n).toLocaleString('en-US');
  let e = Math.floor(Math.log10(n));
  // rounding can carry into the next power (999.96 → "1000"), so bump the exponent first
  if (+(n / 10 ** e).toFixed(digits - 1) >= 10) e++;
  if (style === 'sci') return `${(n / 10 ** e).toFixed(digits - 1)}e${e}`;
  const g = Math.floor(e / 3), name = groupName(g, style === 'long');
  if (!name) return `${(n / 10 ** e).toFixed(digits - 1)}e${e}`;
  const m = n / 10 ** (g * 3);
  const s = m >= 100 ? m.toFixed(digits - 3 > 0 ? digits - 3 : 0) : m >= 10 ? m.toFixed(digits - 2) : m.toFixed(digits - 1);
  return style === 'long' ? `${s} ${name}` : `${s}${name.length > 1 && name !== 'K' ? ' ' : ''}${name}`;
}

/** Seconds as "45s", "3m 20s", "2h 05m", "4d 3h", or "∞" when unreachable. */
export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec > 3.15e9) return '∞';
  if (sec < 1) return 'now';
  if (sec < 60) return `${Math.ceil(sec)}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${String(Math.floor(sec % 60)).padStart(2, '0')}s`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}m`;
  if (sec < 86400 * 365) return `${Math.floor(sec / 86400)}d ${Math.floor((sec % 86400) / 3600)}h`;
  return `${(sec / (86400 * 365)).toFixed(1)}y`;
}

export const pct = (x: number) => `${x >= 10 ? Math.round(x) : +x.toFixed(1)}%`;
