// Saving: versioned JSON in localStorage, step-by-step migrations from older versions,
// and export/import as a text code.
import { GENERATORS } from '../config/generators.ts';
import { newState, SAVE_VERSION, type State } from './state.ts';

export const SAVE_KEY = 'arcadeshelf.starforge.v1';
const CODE_PREFIX = 'SF:';

type Raw = Record<string, unknown> & { v?: number };

/**
 * Each entry upgrades a save from version i to i + 1. Never edit an old step: add a new one.
 *  v1 (stage 1): dust, total, clicks, gens, t, savedAt
 *  v2 (stages 2–3): + upgrades, achievements, comets, buffs; "total" split into run/all-time
 *  v3 (stages 4–5): + prestige, laws, challenges, minigames, leeches
 */
const MIGRATIONS: Record<number, (s: Raw) => Raw> = {
  1: s => {
    const total = Number(s.total) || 0;
    const out: Raw = { ...s, v: 2, runEarned: total, allEarned: total, upg: {}, ach: {}, flags: {}, buffs: [], comet: null, comets: 0 };
    delete out.total;
    return out;
  },
  2: s => ({ ...s, v: 3, cores: 0, coresEarned: 0, collapses: 0, skills: {}, sing: 0, supernovas: 0, activeLaws: [], done: {}, challenge: null }),
};

/** Fills in anything missing with defaults, keeping the save's values where types match. */
function fill<T>(def: T, val: unknown): T {
  if (val === undefined || val === null) return def;
  if (Array.isArray(def)) {
    if (!Array.isArray(val)) return def;
    // fixed-length number arrays (generators) keep their length
    if (def.length && typeof def[0] === 'number') return def.map((d, i) => (typeof val[i] === 'number' && Number.isFinite(val[i]) ? val[i] : d)) as T;
    return (def.length && typeof def[0] === 'object' ? val.map(v => fill(def[0], v)) : val) as T;
  }
  if (typeof def === 'object' && def !== null) {
    if (typeof val !== 'object') return def;
    const out: Record<string, unknown> = { ...(val as object) };
    for (const [k, d] of Object.entries(def)) out[k] = fill(d, (val as Record<string, unknown>)[k]);
    return out as T;
  }
  if (typeof def === 'number') return (typeof val === 'number' && Number.isFinite(val) ? val : def) as T;
  return (typeof val === typeof def ? val : def) as T;
}

/** Turns any older save into the current shape. Throws if it isn't a Starforge save at all. */
export function migrate(raw: unknown): State {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as Raw).gens)) throw new Error('Not a Starforge save.');
  let s = raw as Raw;
  let v = Number(s.v) || 1;
  if (v > SAVE_VERSION) throw new Error('This save comes from a newer version of Starforge.');
  while (v < SAVE_VERSION) { s = MIGRATIONS[v](s); v = Number(s.v); }
  const state = fill(newState(), s);
  state.v = SAVE_VERSION;
  state.gens = state.gens.slice(0, GENERATORS.length).map(n => Math.max(0, Math.floor(n)));
  if (state.dust < 0) state.dust = 0;
  return state;
}

export function serialize(s: State): string { return JSON.stringify(s); }

export function save(s: State, now = Date.now()) {
  s.savedAt = now;
  try { localStorage.setItem(SAVE_KEY, serialize(s)); return true; } catch { return false; }
}
export function load(): State | null {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    return text ? migrate(JSON.parse(text)) : null;
  } catch { return null; }
}

/** A copyable text code: "SF:" + base64 of the JSON. */
export function exportCode(s: State): string {
  const json = serialize(s);
  const bytes = new TextEncoder().encode(json);
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  return CODE_PREFIX + btoa(bin);
}
export function importCode(code: string): State {
  const body = code.trim().replace(/^SF:/, '');
  let json: string;
  try {
    const bin = atob(body);
    json = new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  } catch { throw new Error('That code is not valid.'); }
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new Error('That code is not valid.'); }
  return migrate(raw);
}
