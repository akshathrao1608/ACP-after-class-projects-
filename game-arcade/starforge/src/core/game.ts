// The simulation: a fixed 0.1-second step, plus every action a player can take.
// UI code calls these functions and reads the state; nothing in here touches the page.
import { GENERATORS, CARRY_SHARE } from '../config/generators.ts';
import { UPGRADE_BY_ID } from '../config/upgrades.ts';
import { ACHIEVEMENTS, type AchDef } from '../config/achievements.ts';
import {
  COMET, COMET_EFFECTS, CORE_SCALE, SKILLS, LAWS, CHALLENGES, SUPERNOVA_MIN_CORES, SUPERNOVA_SCALE,
  SEEDS, GOODS, MARKET_TICK, MARKET_SLOTS, FLARES, FLARE_BACKFIRE, LEECH,
  GARDEN_GEN, MARKET_GEN, FLARE_GEN, type CometKind, type SeedId, type GoodId, type FlareId, type LawId, type ChallengeId,
} from '../config/depth.ts';
import { STEP, rand, randRange, newState, type State, type Buff } from './state.ts';
import {
  mods, rates, genPrice, bulkPrice, maxAffordable, sellValue, upgradeCost, availableUpgrades, plotState, law, type Mods,
} from './economy.ts';

// ---------- Events for the UI (floating text, toasts, sounds) ----------
export type GameEvent =
  | { k: 'ach'; def: AchDef }
  | { k: 'comet'; kind: CometKind; text: string; amount?: number }
  | { k: 'leech'; amount: number; golden: boolean }
  | { k: 'challenge'; id: ChallengeId }
  | { k: 'flare'; id: FlareId; ok: boolean; text: string }
  | { k: 'harvest'; seed: SeedId; amount: number }
  | { k: 'info'; text: string };
export const events: GameEvent[] = [];
const emit = (e: GameEvent) => { events.push(e); if (events.length > 100) events.shift(); };

// ---------- Unlocks ----------
export const gardenOpen = (s: State) => s.gens[GARDEN_GEN] > 0;
export const marketOpen = (s: State) => s.gens[MARKET_GEN] > 0;
export const flaresOpen = (s: State) => s.gens[FLARE_GEN] > 0;
export const leechesActive = (s: State) => s.runEarned >= LEECH.startAt || law(s, 'hunger') || s.challenge === 'leechstorm';
export const cometsAllowed = (s: State) => s.challenge !== 'drought';

// ---------- Step ----------
/** Advances the game by dt seconds (normally STEP). */
export function step(s: State, dt = STEP) {
  const m = mods(s);
  const r = rates(s, m);
  s.t += dt;
  s.stats.playTime += dt;
  const gain = r.dps * dt;
  earn(s, gain);
  for (let i = 0; i < GENERATORS.length; i++) s.genEarned[i] += r.perGen[i] * dt;
  if (r.dpsNoBuff > s.stats.bestDps) s.stats.bestDps = r.dpsNoBuff;
  // leeches store what they take
  if (s.leeches.length && r.drain > 0) { const each = (r.drain * dt) / s.leeches.length; for (const l of s.leeches) l.drained += each; }
  // buffs run out
  if (s.buffs.length) s.buffs = s.buffs.filter(b => b.until > s.t);
  // comets
  if (s.comet && s.t >= s.comet.until) { s.comet = null; scheduleComet(s, m); }
  if (!s.comet && cometsAllowed(s) && s.t >= s.cometNext) spawnComet(s);
  if (s.comet) { s.comet.x += s.comet.vx * dt; s.comet.y += s.comet.vy * dt; }
  // leeches arrive
  if (leechesActive(s)) {
    const cap = s.challenge === 'leechstorm' ? 10 : LEECH.max;
    if (!s.leechNext) s.leechNext = s.t + randRange(s, LEECH.minGap, LEECH.maxGap) * (s.challenge === 'leechstorm' ? 0.3 : 1);
    if (s.t >= s.leechNext) {
      if (s.leeches.length < cap) s.leeches.push({ id: ++s.leechSeq, drained: 0, golden: rand(s) < LEECH.goldenChance, x: randRange(s, 0.12, 0.88), y: randRange(s, 0.12, 0.88), born: s.t });
      s.leechNext = s.t + randRange(s, LEECH.minGap, LEECH.maxGap) * (s.challenge === 'leechstorm' ? 0.3 : 1);
    }
  }
  // market prices move once a minute
  if (marketOpen(s) && s.t >= s.market.next) { marketTick(s); s.market.next = s.t + MARKET_TICK; }
  // magnetism refills fully in 5 minutes
  if (flaresOpen(s)) s.mana = Math.min(maxMana(s, m), s.mana + (maxMana(s, m) / 300) * dt);
  // challenge goal
  if (s.challenge) { const c = CHALLENGES.find(x => x.id === s.challenge)!; if (s.runEarned >= c.goal) { s.done[c.id] = 1; s.flags.challenge = 1; s.challenge = null; emit({ k: 'challenge', id: c.id }); } }
  s.achT += dt;
  if (s.achT >= 1) { s.achT = 0; checkAchievements(s, r.dpsNoBuff); }
}

function earn(s: State, amount: number) {
  if (!(amount > 0)) return;
  s.dust += amount; s.runEarned += amount; s.allEarned += amount;
}

/** Runs `seconds` of game time. Uses fixed steps; very long spans use coarser steps so a tab that
 *  was asleep for hours catches up in a moment without changing what was earned. */
export function advance(s: State, seconds: number) {
  if (seconds <= 0) return;
  const steps = seconds / STEP;
  if (steps <= 3000) { let left = seconds; while (left > 1e-9) { const d = Math.min(STEP, left); step(s, d); left -= d; } return; }
  const chunk = seconds / 3000; // at most 3000 steps however long the gap
  for (let i = 0; i < 3000; i++) step(s, chunk);
}

// ---------- Clicking ----------
export function click(s: State): number {
  const r = rates(s);
  if (r.click <= 0) return 0;
  s.runClicks++; s.clicks++;
  s.clickEarned += r.click; s.runClickEarned += r.click;
  earn(s, r.click);
  return r.click;
}

// ---------- Buying and selling ----------
export function canOwnType(s: State, i: number) {
  if (s.challenge !== 'narrow' || s.gens[i] > 0) return true;
  return s.gens.filter(n => n > 0).length < 3;
}
/** Buys up to `n` (or as many as affordable when n is 'max'). Returns how many were bought. */
export function buy(s: State, i: number, n: number | 'max'): number {
  if (!canOwnType(s, i)) return 0;
  const m = mods(s);
  const want = n === 'max' ? maxAffordable(s, i, m) : n;
  if (want <= 0) return 0;
  const cost = bulkPrice(s, i, want, m);
  if (cost > s.dust) return 0;
  s.dust -= cost; s.gens[i] += want;
  if (want >= 100) s.flags.buy100 = 1;
  return want;
}
export function sell(s: State, i: number, n: number | 'max'): number {
  const k = n === 'max' ? s.gens[i] : Math.min(n, s.gens[i]);
  if (k <= 0) return 0;
  s.dust += sellValue(s, i, k);
  s.gens[i] -= k;
  s.flags.sold = 1;
  return k;
}
export function buyUpgrade(s: State, id: string): boolean {
  const u = UPGRADE_BY_ID[id];
  if (!u || s.upg[id] || s.challenge === 'frugal') return false;
  const m = mods(s);
  if (!availableUpgrades(s, m).includes(u)) return false;
  const cost = upgradeCost(s, u, m);
  if (s.dust < cost) return false;
  s.dust -= cost; s.upg[id] = 1;
  return true;
}
/** Buys every affordable upgrade, cheapest first. */
export function buyAllUpgrades(s: State): number {
  let n = 0;
  for (const u of availableUpgrades(s)) if (buyUpgrade(s, u.id)) n++;
  return n;
}

// ---------- Comets ----------
export function scheduleComet(s: State, m: Mods = mods(s)) {
  let gap = randRange(s, COMET.minGap, COMET.maxGap) * 100 / (100 + m.cometFreq + 4 * countMature(s, 'cometbloom', m));
  if (law(s, 'storms')) gap /= 3;
  s.cometNext = s.t + gap;
}
const countMature = (s: State, seed: SeedId, m: Mods) => s.garden.plots.filter((_, i) => s.garden.plots[i].seed === seed && plotState(s, i, m.garden) === 'mature').length;

export function spawnComet(s: State, called = false) {
  const fromLeft = rand(s) < 0.5;
  s.comet = { until: s.t + COMET.life, x: fromLeft ? 0.08 : 0.92, y: randRange(s, 0.15, 0.75), vx: (fromLeft ? 1 : -1) * randRange(s, 0.025, 0.045), vy: randRange(s, -0.012, 0.012), called };
}

/** Catches the comet on screen. Returns what it did. */
export function catchComet(s: State): GameEvent | null {
  if (!s.comet) return null;
  const m = mods(s), r = rates(s, m);
  s.comet = null; s.comets++;
  scheduleComet(s, m);
  // weighted pick
  let roll = rand(s) * COMET_EFFECTS.reduce((a, e) => a + e.weight, 0), fx = COMET_EFFECTS[0];
  for (const e of COMET_EFFECTS) { roll -= e.weight; if (roll < 0) { fx = e; break; } }
  const power = 1 + m.cometPower / 100;
  const dur = fx.dur * (1 + m.cometDur / 100) * (law(s, 'storms') ? 0.5 : 1);
  let ev: GameEvent;
  if (fx.id === 'windfall') {
    const amount = (Math.min(s.dust * 0.15, r.dpsNoBuff * 900) + 13) * power;
    earn(s, amount);
    ev = { k: 'comet', kind: 'windfall', text: `Windfall! +`, amount };
  } else if (fx.id === 'resonance') {
    const owned = [...s.gens.keys()].filter(i => s.gens[i] > 0);
    if (!owned.length) { const amount = 13 * power; earn(s, amount); ev = { k: 'comet', kind: 'windfall', text: 'Windfall! +', amount }; }
    else {
      const g = owned[Math.floor(rand(s) * owned.length)];
      const mult = 1 + s.gens[g] * 0.1 * power;
      addBuff(s, { id: 'resonance', name: `Resonance: ${GENERATORS[g].name}`, kind: 'gen', gen: g, mult, until: s.t + dur, total: dur, comet: true });
      ev = { k: 'comet', kind: 'resonance', text: `${GENERATORS[g].name}s ×${mult.toFixed(1)} for ${Math.round(dur)} s` };
    }
  } else {
    const mult = 1 + (fx.mult - 1) * power;
    addBuff(s, { id: fx.id, name: fx.name, kind: fx.id === 'surge' ? 'click' : 'prod', mult, until: s.t + dur, total: dur, comet: true });
    ev = { k: 'comet', kind: fx.id, text: `${fx.name}! ${fx.id === 'surge' ? 'Clicks' : 'Production'} ×${+mult.toFixed(1)} for ${Math.round(dur)} s` };
  }
  const combo = s.buffs.filter(b => b.comet).length;
  if (combo > s.bestCombo) s.bestCombo = combo;
  if (combo >= 3) s.flags.combo3 = 1;
  if (combo >= 5) s.flags.combo5 = 1;
  emit(ev);
  return ev;
}
function addBuff(s: State, b: Buff) {
  // the same buff again stacks its time instead of its multiplier
  const same = s.buffs.find(x => x.id === b.id && x.gen === b.gen);
  if (same && b.id !== 'resonance') { same.until += b.total; same.total += b.total; return; }
  s.buffs.push(b);
}

// ---------- Achievements ----------
export function checkAchievements(s: State, dps = rates(s).dpsNoBuff): AchDef[] {
  const got: AchDef[] = [];
  const upgN = Object.keys(s.upg).length;
  for (const a of ACHIEVEMENTS) {
    if (s.ach[a.id]) continue;
    const c = a.cond;
    const ok = c.k === 'owned' ? s.gens[c.gen] >= c.n
      : c.k === 'allEarned' ? s.allEarned >= c.amount
      : c.k === 'dps' ? dps >= c.amount
      : c.k === 'clicks' ? s.clicks >= c.n
      : c.k === 'clickEarned' ? s.clickEarned >= c.amount
      : c.k === 'comets' ? s.comets >= c.n
      : c.k === 'collapses' ? s.collapses >= c.n
      : c.k === 'cores' ? s.coresEarned >= c.n || s.sing > 0 && c.n <= 1
      : c.k === 'upgrades' ? upgN >= c.n
      : !!s.flags[c.flag];
    if (ok) { s.ach[a.id] = 1; got.push(a); emit({ k: 'ach', def: a }); }
  }
  return got;
}

// ---------- Prestige: collapse ----------
/** Cores you'd have in total from everything gathered so far. */
export function coresTotalFor(s: State, m: Mods = mods(s)): number {
  return Math.floor(Math.cbrt(s.allEarned / CORE_SCALE) * (1 + m.coreGain / 100));
}
export const coresOnCollapse = (s: State) => Math.max(0, coresTotalFor(s) - s.coresEarned);
/** Stardust (all time) needed for the next core. */
export function nextCoreAt(s: State, m: Mods = mods(s)): number {
  const target = coresTotalFor(s, m) + 1;
  return (target / (1 + m.coreGain / 100)) ** 3 * CORE_SCALE;
}

/** Collapses the star: gain cores, reset the run. Optionally start a challenge or pick new laws. */
export function collapse(s: State, opts: { challenge?: ChallengeId | null; laws?: LawId[] } = {}): number {
  const gain = coresOnCollapse(s);
  s.cores += gain; s.coresEarned += gain; s.collapses++;
  const runTime = s.t - s.runStart;
  if (gain > 0 && (!s.stats.fastestCollapse || runTime < s.stats.fastestCollapse)) s.stats.fastestCollapse = runTime;
  if (opts.laws) setLaws(s, opts.laws);
  resetRun(s, opts.challenge ?? null);
  checkAchievements(s, 0);
  return gain;
}
function resetRun(s: State, challenge: ChallengeId | null) {
  s.challenge = challenge;
  s.upg = {};
  const m = mods(s); // skills and rewards only now
  const keep = challenge === 'narrow' ? 0 : m.keepGens;
  s.gens = s.gens.map(() => keep);
  // afterglow: a slice of the last run's earnings carries over, so a new run gets going faster
  const carry = challenge ? 0 : Math.floor(Math.min(s.runEarned * CARRY_SHARE, GENERATORS[5].baseCost));
  s.dust = m.startDust + carry; s.runEarned = 0; s.runClicks = 0; s.runClickEarned = 0;
  s.genEarned = s.genEarned.map(() => 0);
  s.buffs = []; s.comet = null; scheduleComet(s, m);
  s.leeches = []; s.leechNext = 0; s.lullUntil = 0;
  s.garden.plots = s.garden.plots.map(() => ({ seed: null, planted: 0 }));
  for (const g of GOODS) { s.market.held[g.id] = 0; s.market.paid[g.id] = 0; }
  s.mana = 0;
  s.runStart = s.t;
}

export function buySkill(s: State, id: string): boolean {
  const k = SKILLS.find(x => x.id === id);
  if (!k || s.skills[id] || s.cores < k.cost || !k.req.every(r => s.skills[r])) return false;
  s.cores -= k.cost; s.skills[id] = 1;
  return true;
}

// ---------- Second layer: supernova ----------
export const singularitiesOnSupernova = (s: State) => s.coresEarned < SUPERNOVA_MIN_CORES ? 0 : Math.floor(Math.sqrt(s.coresEarned / SUPERNOVA_SCALE));
export const lawSlots = (s: State) => Math.min(3, s.supernovas === 0 ? 0 : 1 + Math.floor(s.supernovas / 3));
export const lawUnlocked = (s: State, id: LawId) => s.sing >= LAWS.find(l => l.id === id)!.cost;
export function supernova(s: State, laws: LawId[] = []): number {
  const gain = singularitiesOnSupernova(s);
  if (gain <= 0) return 0;
  s.sing += gain; s.supernovas++; s.flags.supernova = 1;
  s.cores = 0; s.coresEarned = 0; s.skills = {}; s.collapses++;
  setLaws(s, laws);
  s.allEarned = 0; // cores are counted from all-time stardust, so a new cycle starts from zero
  resetRun(s, null);
  checkAchievements(s, 0);
  return gain;
}
export function setLaws(s: State, laws: LawId[]) {
  s.activeLaws = [...new Set(laws)].filter(l => lawUnlocked(s, l)).slice(0, lawSlots(s));
}

// ---------- Orbital garden ----------
export const plotCount = (s: State) => Math.min(9, 3 + Math.floor(s.gens[GARDEN_GEN] / 25));
export const seedUnlocked = (s: State, id: SeedId) => s.garden.harvests >= SEEDS.find(x => x.id === id)!.unlockHarvests;
export const seedCost = (s: State, id: SeedId) => SEEDS.find(x => x.id === id)!.cost * Math.max(1, rates(s).dpsNoBuff);
function syncPlots(s: State) { while (s.garden.plots.length < plotCount(s)) s.garden.plots.push({ seed: null, planted: 0 }); }
export function plant(s: State, plot: number, seed: SeedId): boolean {
  syncPlots(s);
  if (!gardenOpen(s) || !seedUnlocked(s, seed) || plot >= plotCount(s) || s.garden.plots[plot].seed) return false;
  const cost = seedCost(s, seed);
  if (s.dust < cost) return false;
  s.dust -= cost; s.garden.plots[plot] = { seed, planted: s.t };
  return true;
}
/** Harvests a plot: a mature plant pays out; a growing or withered one is just cleared. */
export function harvest(s: State, plot: number): number {
  const p = s.garden.plots[plot];
  if (!p?.seed) return 0;
  const st = plotState(s, plot), seed = SEEDS.find(x => x.id === p.seed)!;
  let amount = 0;
  if (st === 'mature') {
    amount = seed.harvest * rates(s).dpsNoBuff;
    earn(s, amount);
    s.garden.harvests++; s.flags.harvest = 1;
    if (seed.id === 'voidthorn') for (const l of [...s.leeches]) popLeech(s, l.id);
    emit({ k: 'harvest', seed: seed.id, amount });
  }
  s.garden.plots[plot] = { seed: null, planted: 0 };
  return amount;
}

// ---------- Resource market ----------
export const marketCap = (s: State, m: Mods = mods(s)) => s.gens[MARKET_GEN] * (MARKET_SLOTS + m.marketSlots);
/** Dust per unit: prices are quoted in seconds of production, so they keep pace with the run. */
export const unitPrice = (s: State, good: GoodId) => s.market.price[good] * Math.max(1, s.stats.bestDps > 0 ? rates(s).dpsNoBuff : 1);
function marketTick(s: State) {
  for (const g of GOODS) {
    let p = s.market.price[g.id], tr = s.market.trend[g.id];
    if (rand(s) < 0.15) tr = (rand(s) - 0.5) * g.vol * 0.6;            // new trend now and then
    const pull = (g.base - p) / g.base * 0.05;                       // drifts back towards its base
    p *= 1 + tr + pull + (rand(s) - 0.5) * 2 * g.vol;
    s.market.price[g.id] = Math.min(g.base * 4, Math.max(g.base * 0.2, p));
    s.market.trend[g.id] = tr;
  }
}
export function marketBuy(s: State, good: GoodId, n: number): number {
  const room = marketCap(s) - s.market.held[good];
  const unit = unitPrice(s, good);
  const k = Math.max(0, Math.min(n, room, Math.floor(s.dust / unit)));
  if (!k) return 0;
  s.dust -= k * unit; s.market.held[good] += k; s.market.paid[good] += k * unit;
  return k;
}
export function marketSell(s: State, good: GoodId, n: number): number {
  const k = Math.min(n, s.market.held[good]);
  if (!k) return 0;
  const unit = unitPrice(s, good), avg = s.market.paid[good] / s.market.held[good];
  const value = k * unit;
  earn(s, value);
  s.market.profit += value - k * avg;
  if (unit > avg) s.flags.profit = 1;
  s.market.paid[good] -= k * avg; s.market.held[good] -= k;
  return value;
}

// ---------- Solar flares ----------
export const maxMana = (s: State, m: Mods = mods(s)) => (10 + 4 * s.gens[FLARE_GEN] ** 0.6) * (1 + m.mana / 100);
export const flareCost = (s: State, id: FlareId) => { const f = FLARES.find(x => x.id === id)!; return f.flat + f.share * maxMana(s); };
export function castFlare(s: State, id: FlareId): GameEvent | null {
  const cost = flareCost(s, id);
  if (!flaresOpen(s) || s.mana < cost) return null;
  s.mana -= cost; s.flaresCast++; s.flags.flare = 1;
  const ok = rand(s) >= FLARE_BACKFIRE;
  const r = rates(s);
  let text = '';
  if (id === 'harvest') {
    if (ok) { const a = Math.min(s.dust * 0.15, r.dpsNoBuff * 1800); earn(s, a); text = `Sunspot Harvest: +${Math.round(a)}`; }
    else { const a = Math.min(s.dust * 0.05, r.dpsNoBuff * 900); s.dust -= a; text = 'Backfire! Some stardust burned away.'; }
  } else if (id === 'call') {
    if (ok) { spawnComet(s, true); text = 'Corona Call: a comet appears!'; } else text = 'Backfire! The comet fizzled out.';
  } else if (id === 'prominence') {
    if (ok) { addBuff(s, { id: 'prominence', name: 'Prominence', kind: 'prod', mult: 2, until: s.t + 120, total: 120, comet: false }); text = 'Prominence: production ×2 for 2 minutes.'; }
    else { addBuff(s, { id: 'dimmed', name: 'Dimmed', kind: 'prod', mult: 0.5, until: s.t + 60, total: 60, comet: false }); text = 'Backfire! Production ×0.5 for a minute.'; }
  } else {
    if (ok) { s.lullUntil = s.t + 300; text = 'Magnetic Lull: leeches stop draining for 5 minutes.'; } else text = 'Backfire! Nothing happened.';
  }
  const ev: GameEvent = { k: 'flare', id, ok, text };
  emit(ev);
  return ev;
}

// ---------- Void leeches ----------
export function popLeech(s: State, id: number): number {
  const i = s.leeches.findIndex(l => l.id === id);
  if (i < 0) return 0;
  const l = s.leeches[i], m = mods(s);
  const thorns = s.garden.plots.filter((_, k) => s.garden.plots[k].seed === 'voidthorn' && plotState(s, k, m.garden) === 'mature').length;
  const amount = l.drained * LEECH.payback * (l.golden ? LEECH.goldenPay : 1) * (1 + (m.leechPay + 10 * thorns) / 100) * (law(s, 'hunger') ? 3 : 1);
  s.leeches.splice(i, 1);
  earn(s, amount);
  s.leechesPopped++; s.flags.leech = 1;
  if (s.leechesPopped >= 50) s.flags.leech50 = 1;
  emit({ k: 'leech', amount, golden: l.golden });
  return amount;
}

// ---------- Offline progress ----------
/** Credits time away: production without buffs, at the offline rate, up to the offline cap. */
export function applyOffline(s: State, now = Date.now()): { seconds: number; earned: number } {
  const away = Math.max(0, (now - s.savedAt) / 1000);
  s.savedAt = now;
  if (away < 10) return { seconds: 0, earned: 0 };
  const m = mods(s);
  const seconds = Math.min(away, m.offlineCap * 3600);
  const r = rates(s, m);
  const earned = r.dpsNoBuff * seconds * Math.min(100, m.offlineRate) / 100;
  earn(s, earned);
  s.stats.offlineEarned += earned;
  // time moves on for plants, prices and magnetism (but no comets or leeches arrive while away)
  s.t += seconds; s.runStart = Math.min(s.runStart, s.t);
  s.buffs = s.buffs.filter(b => b.until > s.t);
  s.comet = null; scheduleComet(s, m);
  if (s.leechNext) s.leechNext = s.t + LEECH.minGap;
  if (marketOpen(s)) { const ticks = Math.min(60, Math.floor(seconds / MARKET_TICK)); for (let i = 0; i < ticks; i++) marketTick(s); s.market.next = s.t + MARKET_TICK; }
  if (flaresOpen(s)) s.mana = maxMana(s, m);
  return { seconds, earned };
}

export { newState, genPrice, bulkPrice, maxAffordable, sellValue, upgradeCost, availableUpgrades };
