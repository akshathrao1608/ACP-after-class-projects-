// The whole game is one plain, JSON-safe object, so saving is just JSON.stringify.
import { GENERATORS } from '../config/generators.ts';
import { GOODS, type SeedId, type GoodId, type LawId, type ChallengeId, type CometKind } from '../config/depth.ts';
import type { NumberStyle } from './num.ts';

export const SAVE_VERSION = 3;
export const STEP = 0.1; // seconds per simulation step

export interface Buff { id: CometKind | 'prominence' | 'dimmed'; name: string; kind: 'prod' | 'click' | 'gen'; mult: number; gen?: number; until: number; total: number; comet: boolean }
export interface Comet { until: number; x: number; y: number; vx: number; vy: number; called?: boolean }
export interface Plot { seed: SeedId | null; planted: number }
export interface Leech { id: number; drained: number; golden: boolean; x: number; y: number; born: number }

export interface State {
  v: number;
  rng: number;               // seeded random state, so a run can be replayed in tests
  t: number;                 // seconds of game time simulated in this save
  dust: number;
  runEarned: number; allEarned: number;
  runClicks: number; clicks: number; clickEarned: number; runClickEarned: number;
  gens: number[]; genEarned: number[];
  upg: Record<string, 1>;
  ach: Record<string, 1>;
  flags: Record<string, 1>;
  // comets and buffs
  cometNext: number; comet: Comet | null; buffs: Buff[]; comets: number; bestCombo: number;
  // prestige
  cores: number; coresEarned: number; collapses: number; skills: Record<string, 1>; runStart: number;
  sing: number; supernovas: number; activeLaws: LawId[];
  challenge: ChallengeId | null; done: Partial<Record<ChallengeId, 1>>;
  // minigames
  garden: { plots: Plot[]; harvests: number };
  market: { price: Record<GoodId, number>; trend: Record<GoodId, number>; held: Record<GoodId, number>; paid: Record<GoodId, number>; next: number; profit: number };
  mana: number; lullUntil: number; flaresCast: number;
  // hazard
  leeches: Leech[]; leechNext: number; leechesPopped: number; leechSeq: number;
  // bookkeeping
  stats: { bestDps: number; playTime: number; offlineEarned: number; started: number; fastestCollapse: number };
  settings: { sound: boolean; reducedMotion: boolean; numbers: NumberStyle; particles: boolean };
  savedAt: number;           // wall-clock ms, for offline progress
  achT: number;              // seconds since achievements were last checked
}

const goods = <T>(f: (id: GoodId, i: number) => T) => Object.fromEntries(GOODS.map((g, i) => [g.id, f(g.id, i)])) as Record<GoodId, T>;

export function newState(seed = Math.floor(Math.random() * 2 ** 31), now = Date.now()): State {
  return {
    v: SAVE_VERSION, rng: seed >>> 0 || 1, t: 0,
    dust: 0, runEarned: 0, allEarned: 0,
    runClicks: 0, clicks: 0, clickEarned: 0, runClickEarned: 0,
    gens: GENERATORS.map(() => 0), genEarned: GENERATORS.map(() => 0),
    upg: {}, ach: {}, flags: {},
    cometNext: 120, comet: null, buffs: [], comets: 0, bestCombo: 0,
    cores: 0, coresEarned: 0, collapses: 0, skills: {}, runStart: 0,
    sing: 0, supernovas: 0, activeLaws: [],
    challenge: null, done: {},
    garden: { plots: Array.from({ length: 3 }, () => ({ seed: null, planted: 0 })), harvests: 0 },
    market: { price: goods((_, i) => GOODS[i].base), trend: goods(() => 0), held: goods(() => 0), paid: goods(() => 0), next: 60, profit: 0 },
    mana: 0, lullUntil: 0, flaresCast: 0,
    leeches: [], leechNext: 0, leechesPopped: 0, leechSeq: 0,
    stats: { bestDps: 0, playTime: 0, offlineEarned: 0, started: now, fastestCollapse: 0 },
    settings: { sound: true, reducedMotion: false, numbers: 'short', particles: true },
    savedAt: now, achT: 0,
  };
}

/** Seeded random number in [0, 1) (mulberry32), advancing the state's generator. */
export function rand(s: State): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (s: State, a: number, b: number) => a + rand(s) * (b - a);
