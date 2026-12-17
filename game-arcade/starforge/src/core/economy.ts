// Production, click value and prices. Everything here is a pure function of the state.
//
// Production per second =
//   Σ_i  baseRate_i × owned_i × genMult_i × (1 + Σ synergy% × owned_from / 100)      (generators)
//   × (1 + global% / 100) × globalMult                                              (upgrades, skills, rewards)
//   × (1 + achievements × 1% × (1 + catalog% / 100))                                (achievements)
//   × (1 + coresEarned × 1%) × 1.5^singularities                                    (prestige)
//   × comet and flare buffs × combo × leech drain × law/challenge modifiers
// Click = clickMult × (1 + tapvines) + clickDps% × production, × click buffs.
// Price of the next generator = baseCost × growth^owned × (1 − discount), growth = 1.14.
import { GENERATORS, COST_GROWTH, SELL_REFUND } from '../config/generators.ts';
import { UPGRADES, UPGRADE_BY_ID } from '../config/upgrades.ts';
import { ACHIEVEMENTS, ACH_BONUS_PCT } from '../config/achievements.ts';
import { SKILLS, CHALLENGES, CORE_HEAT_PCT, SINGULARITY_MULT, COMET, LEECH, SEEDS, WITHER_AFTER } from '../config/depth.ts';
import type { Effect, Cond, UpgradeDef } from '../config/types.ts';
import type { State } from './state.ts';

export interface Mods {
  genMult: number[]; syn: { to: number; from: number; pct: number }[];
  globalPct: number; globalMult: number; clickMult: number; clickDps: number; catalog: number;
  cometFreq: number; cometDur: number; cometPower: number; costDiscount: number; upgradeDiscount: number;
  offlineRate: number; offlineCap: number; leechPay: number; startDust: number; keepGens: number; coreGain: number;
  mana: number; garden: number; marketSlots: number;
}

const SKILL_BY_ID = Object.fromEntries(SKILLS.map(k => [k.id, k]));
const CHALLENGE_BY_ID = Object.fromEntries(CHALLENGES.map(c => [c.id, c]));

function apply(m: Mods, e: Effect) {
  switch (e.k) {
    case 'gen': m.genMult[e.gen] *= e.mult; break;
    case 'syn': m.syn.push(e); break;
    case 'global': m.globalPct += e.pct; break;
    case 'globalMult': m.globalMult *= e.mult; break;
    case 'click': m.clickMult *= e.mult; break;
    case 'clickDps': m.clickDps += e.pct; break;
    case 'catalog': m.catalog += e.pct; break;
    case 'cometFreq': m.cometFreq += e.pct; break;
    case 'cometDur': m.cometDur += e.pct; break;
    case 'cometPower': m.cometPower += e.pct; break;
    case 'costDiscount': m.costDiscount += e.pct; break;
    case 'upgradeDiscount': m.upgradeDiscount += e.pct; break;
    case 'offlineRate': m.offlineRate += e.pct; break;
    case 'offlineCap': m.offlineCap += e.hours; break;
    case 'leechPay': m.leechPay += e.pct; break;
    case 'startDust': m.startDust += e.amount; break;
    case 'keepGens': m.keepGens += e.count; break;
    case 'coreGain': m.coreGain += e.pct; break;
    case 'mana': m.mana += e.pct; break;
    case 'garden': m.garden += e.pct; break;
    case 'market': m.marketSlots += e.slots; break;
  }
}

/** Adds up every upgrade, skill and challenge reward the player has. */
export function mods(s: State): Mods {
  const m: Mods = {
    genMult: GENERATORS.map(() => 1), syn: [], globalPct: 0, globalMult: 1, clickMult: 1, clickDps: 0, catalog: 0,
    cometFreq: 0, cometDur: 0, cometPower: 0, costDiscount: 0, upgradeDiscount: 0,
    offlineRate: 75, offlineCap: 12, leechPay: 0, startDust: 0, keepGens: 0, coreGain: 0, mana: 0, garden: 0, marketSlots: 0,
  };
  for (const id in s.upg) { const u = UPGRADE_BY_ID[id]; if (u) for (const e of u.effects) apply(m, e); }
  for (const id in s.skills) { const k = SKILL_BY_ID[id]; if (k) for (const e of k.effects) apply(m, e); }
  for (const id in s.done) { const c = CHALLENGE_BY_ID[id]; if (c) for (const e of c.effects) apply(m, e); }
  return m;
}

// ---------- Garden passives (counted while a plant is mature and not withered) ----------
export function plotState(s: State, i: number, gardenPct = mods(s).garden): 'empty' | 'growing' | 'mature' | 'withered' {
  const p = s.garden.plots[i];
  if (!p?.seed) return 'empty';
  const seed = SEEDS.find(x => x.id === p.seed)!;
  const grow = seed.grow / (1 + gardenPct / 100), age = s.t - p.planted;
  return age < grow ? 'growing' : age < grow * (1 + WITHER_AFTER) ? 'mature' : 'withered';
}
export function matureCount(s: State, seed: string, gardenPct: number): number {
  let n = 0;
  for (let i = 0; i < s.garden.plots.length; i++) if (s.garden.plots[i].seed === seed && plotState(s, i, gardenPct) === 'mature') n++;
  return n;
}

export const law = (s: State, id: string) => s.activeLaws.includes(id as never);

// ---------- Rates ----------
export interface Rates {
  perGen: number[];      // final production per generator type (after global multipliers, buffs and drain)
  dps: number;           // production per second actually gained
  dpsNoBuff: number;     // production without temporary buffs or drain (used for caps and offline)
  click: number;         // stardust per click
  global: number;        // the combined permanent multiplier
  buff: number;          // combined production buff
  combo: number;         // comet buffs active at once
  drain: number;         // stardust per second taken by leeches
  m: Mods;
}

export function rates(s: State, m: Mods = mods(s)): Rates {
  const n = GENERATORS.length, perGen = new Array<number>(n).fill(0);
  let top5: Set<number> | null = null;
  if (law(s, 'austerity')) top5 = new Set([...s.gens.keys()].filter(i => s.gens[i] > 0).sort((a, b) => s.gens[b] - s.gens[a] || b - a).slice(0, 5));
  const synPct = new Array<number>(n).fill(0);
  for (const y of m.syn) synPct[y.to] += y.pct * s.gens[y.from];
  for (let i = 0; i < n; i++) {
    if (!s.gens[i]) continue;
    if (top5 && !top5.has(i)) continue;
    perGen[i] = GENERATORS[i].baseRate * s.gens[i] * m.genMult[i] * (1 + synPct[i] / 100) * (top5 ? 4 : 1);
  }
  const achN = Object.keys(s.ach).length;
  let global = (1 + m.globalPct / 100) * m.globalMult
    * (1 + achN * ACH_BONUS_PCT * (1 + m.catalog / 100) / 100)
    * (1 + s.coresEarned * CORE_HEAT_PCT / 100)
    * SINGULARITY_MULT ** s.sing
    * (1 + 0.02 * matureCount(s, 'glowcap', m.garden));
  if (law(s, 'stillness')) global *= 3;
  if (law(s, 'momentum')) global *= Math.min(3.5, 0.5 + (s.t - s.runStart) / 6000);
  if (s.challenge === 'dim') global *= 0.1;

  // Buffs: comet buffs combo with each other.
  let buff = 1, clickBuff = 1, combo = 0;
  const genBuff = new Array<number>(n).fill(1);
  for (const b of s.buffs) if (b.comet) combo++;
  const comboMult = 1 + Math.max(0, combo - 1) * COMET.comboPct / 100;
  for (const b of s.buffs) {
    const mult = b.comet && b.mult > 1 ? 1 + (b.mult - 1) * comboMult : b.mult;
    if (b.kind === 'prod') buff *= mult; else if (b.kind === 'click') clickBuff *= mult; else if (b.gen !== undefined) genBuff[b.gen] *= mult;
  }
  let base = 0, buffed = 0;
  for (let i = 0; i < n; i++) { base += perGen[i]; perGen[i] *= global * buff * genBuff[i]; buffed += perGen[i]; }
  const dpsNoBuff = base * global;

  // Void leeches each take a share of production (unless lulled).
  const drainPct = s.t < s.lullUntil ? 0 : Math.min(90, s.leeches.length * LEECH.drainPct * (law(s, 'hunger') ? 2 : 1) * (s.challenge === 'leechstorm' ? 2.5 : 1));
  const keep = 1 - drainPct / 100;
  for (let i = 0; i < n; i++) perGen[i] *= keep;
  const dps = buffed * keep, drain = buffed - dps;

  const tap = 1 + 0.05 * matureCount(s, 'tapvine', m.garden);
  let click = (m.clickMult * tap + (m.clickDps / 100) * buffed) * clickBuff;
  if (law(s, 'stillness') || s.challenge === 'handsoff') click = 0;
  return { perGen, dps, dpsNoBuff, click, global, buff, combo, drain, m };
}

// ---------- Prices ----------
export function growth(s: State): number {
  if (s.challenge === 'steep') return 1.2;
  return law(s, 'thrift') ? 1.1 : COST_GROWTH;
}
/** Price of the next one of generator i. */
export function genPrice(s: State, i: number, m: Mods = mods(s)): number {
  return Math.ceil(GENERATORS[i].baseCost * growth(s) ** s.gens[i] * (1 - m.costDiscount / 100));
}
/** Total price of the next `n` of generator i (a geometric series). */
export function bulkPrice(s: State, i: number, n: number, m: Mods = mods(s)): number {
  const g = growth(s), first = GENERATORS[i].baseCost * g ** s.gens[i] * (1 - m.costDiscount / 100);
  return Math.ceil(first * (g ** n - 1) / (g - 1));
}
/** How many of generator i the player can afford right now. */
export function maxAffordable(s: State, i: number, m: Mods = mods(s)): number {
  const g = growth(s), first = GENERATORS[i].baseCost * g ** s.gens[i] * (1 - m.costDiscount / 100);
  if (s.dust < first) return 0;
  let n = Math.floor(Math.log(1 + (s.dust * (g - 1)) / first) / Math.log(g));
  while (n > 0 && bulkPrice(s, i, n, m) > s.dust) n--; // guard against rounding
  return n;
}
/** Refund for selling the last `n` of generator i: half of what each one cost. */
export function sellValue(s: State, i: number, n: number, m: Mods = mods(s)): number {
  n = Math.min(n, s.gens[i]);
  if (n <= 0) return 0;
  const g = growth(s), last = GENERATORS[i].baseCost * g ** (s.gens[i] - 1) * (1 - m.costDiscount / 100);
  return Math.floor(SELL_REFUND * last * (1 - g ** -n) / (1 - 1 / g));
}

export function upgradeCost(s: State, u: UpgradeDef, m: Mods = mods(s)): number {
  return Math.ceil(u.cost * (1 - Math.min(50, m.upgradeDiscount) / 100) * (law(s, 'thrift') ? 10 : 1));
}

export function condMet(s: State, c: Cond): boolean {
  switch (c.k) {
    case 'owned': return s.gens[c.gen] >= c.n;
    case 'ownedBoth': return s.gens[c.a] >= c.n && s.gens[c.b] >= c.n;
    case 'earned': return s.runEarned >= c.amount;
    case 'clicks': return s.runClicks >= c.n;
    case 'clickEarned': return s.runClickEarned >= c.amount;
    case 'ach': return Object.keys(s.ach).length >= c.n;
    case 'comets': return s.comets >= c.n;
    case 'leeches': return s.leechesPopped >= c.n;
  }
}
/** Upgrades the player can see in the shop now (unlocked, not yet bought), cheapest first. */
export function availableUpgrades(s: State, m: Mods = mods(s)): UpgradeDef[] {
  if (s.challenge === 'frugal') return [];
  return UPGRADES.filter(u => !s.upg[u.id] && u.unlock.every(c => condMet(s, c))).sort((a, b) => upgradeCost(s, a, m) - upgradeCost(s, b, m));
}

export const achCount = (s: State) => Object.keys(s.ach).length;
export const ACH_TOTAL = ACHIEVEMENTS.length;
