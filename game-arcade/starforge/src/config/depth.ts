// Comets, the skill tree, laws (second prestige layer), challenges, minigames and void leeches.
import type { Effect } from './types.ts';
import { GEN_INDEX } from './generators.ts';

// ---------- Comets ----------
export const COMET = {
  minGap: 90, maxGap: 210,  // seconds between comets, before bonuses
  life: 13,                  // seconds a comet stays clickable
  /** Each extra comet buff running at once adds this % to every comet multiplier (a combo). */
  comboPct: 10,
};
export type CometKind = 'flare' | 'windfall' | 'surge' | 'resonance';
export const COMET_EFFECTS: { id: CometKind; name: string; weight: number; desc: string; mult: number; dur: number }[] = [
  { id: 'flare', name: 'Stellar Flare', weight: 45, mult: 5, dur: 60, desc: 'Production ×5 for 60 s.' },
  { id: 'windfall', name: 'Windfall', weight: 40, mult: 0, dur: 0, desc: '+15% of your stardust (at most 15 minutes of production).' },
  { id: 'surge', name: 'Hand Surge', weight: 8, mult: 333, dur: 12, desc: 'Clicks ×333 for 12 s.' },
  { id: 'resonance', name: 'Resonance', weight: 7, mult: 0, dur: 30, desc: 'One generator gets +10% per one you own for 30 s.' },
];

// ---------- Prestige: collapsing the star ----------
/** Cores you would hold after gathering `allEarned` stardust in total: ∛(allEarned / CORE_SCALE). */
export const CORE_SCALE = 1e11;
/** Each core ever earned adds this % to production, spent or not. */
export const CORE_HEAT_PCT = 1;

export interface SkillDef { id: string; name: string; desc: string; cost: number; req: string[]; x: number; y: number; effects: Effect[] }
// x: -3 … 3 across (left: hand, middle: engine, right: sky); y: 0 … 6 down.
export const SKILLS: SkillDef[] = [
  { id: 'root', name: 'Kindling', desc: 'Production ×1.25.', cost: 1, req: [], x: 0, y: 0, effects: [{ k: 'globalMult', mult: 1.25 }] },
  { id: 'h1', name: 'Ember Hands', desc: 'Clicks ×2.', cost: 1, req: ['root'], x: -2, y: 1, effects: [{ k: 'click', mult: 2 }] },
  { id: 'h2', name: 'Sunlit Palms', desc: 'Each click also gives +2% of production.', cost: 3, req: ['h1'], x: -3, y: 2, effects: [{ k: 'clickDps', pct: 2 }] },
  { id: 'h3', name: 'Steady Rhythm', desc: 'Clicks ×3.', cost: 10, req: ['h2'], x: -3, y: 3, effects: [{ k: 'click', mult: 3 }] },
  { id: 'h4', name: 'Corona Fist', desc: 'Each click also gives +3% of production.', cost: 40, req: ['h3'], x: -3, y: 4, effects: [{ k: 'clickDps', pct: 3 }] },
  { id: 'h5', name: 'Hand of Fate', desc: 'Comets arrive 15% sooner.', cost: 120, req: ['h4'], x: -2, y: 5, effects: [{ k: 'cometFreq', pct: 15 }] },
  { id: 'e1', name: 'Warm Start', desc: 'Each run starts with 10,000 stardust.', cost: 1, req: ['root'], x: 0, y: 1, effects: [{ k: 'startDust', amount: 1e4 }] },
  { id: 'e2', name: 'Spare Parts', desc: 'Keep 5 of each generator when you collapse.', cost: 5, req: ['e1'], x: -1, y: 2, effects: [{ k: 'keepGens', count: 5 }] },
  { id: 'e3', name: 'Lean Foundry', desc: 'Generators cost 5% less.', cost: 8, req: ['e1'], x: 0, y: 2, effects: [{ k: 'costDiscount', pct: 5 }] },
  { id: 'e5', name: 'Dream Shift', desc: 'Offline earnings +25 points and +4 hours.', cost: 6, req: ['e1'], x: 1, y: 2, effects: [{ k: 'offlineRate', pct: 25 }, { k: 'offlineCap', hours: 4 }] },
  { id: 'e4', name: 'Overclock', desc: 'Production ×1.5.', cost: 15, req: ['e3'], x: 0, y: 3, effects: [{ k: 'globalMult', mult: 1.5 }] },
  { id: 'e6', name: 'Bulk Contracts', desc: 'Upgrades cost 10% less.', cost: 25, req: ['e2'], x: -1, y: 4, effects: [{ k: 'upgradeDiscount', pct: 10 }] },
  { id: 'e7', name: 'Core Furnace', desc: 'Collapsing gives 10% more cores.', cost: 60, req: ['e4'], x: 0, y: 4, effects: [{ k: 'coreGain', pct: 10 }] },
  { id: 'e9', name: 'Perpetual Motion', desc: 'Offline earnings +25 points and +12 hours.', cost: 300, req: ['e5'], x: 1, y: 4, effects: [{ k: 'offlineRate', pct: 25 }, { k: 'offlineCap', hours: 12 }] },
  { id: 'e8', name: 'Deep Engine', desc: 'Production ×2.', cost: 150, req: ['e7'], x: 0, y: 5, effects: [{ k: 'globalMult', mult: 2 }] },
  { id: 's1', name: 'Comet Lure', desc: 'Comets arrive 10% sooner.', cost: 1, req: ['root'], x: 2, y: 1, effects: [{ k: 'cometFreq', pct: 10 }] },
  { id: 's2', name: 'Long Exposure', desc: 'Comet buffs last 20% longer.', cost: 4, req: ['s1'], x: 3, y: 2, effects: [{ k: 'cometDur', pct: 20 }] },
  { id: 's3', name: 'Heavy Ice', desc: 'Comet rewards are 25% bigger.', cost: 12, req: ['s2'], x: 3, y: 3, effects: [{ k: 'cometPower', pct: 25 }] },
  { id: 's4', name: 'Lucky Orbits', desc: 'Comets arrive 15% sooner.', cost: 35, req: ['s3'], x: 3, y: 4, effects: [{ k: 'cometFreq', pct: 15 }] },
  { id: 's5', name: 'Star Garden', desc: 'Garden plants grow 25% faster.', cost: 20, req: ['s1'], x: 2, y: 2, effects: [{ k: 'garden', pct: 25 }] },
  { id: 's6', name: 'Trade Winds', desc: '+5 market storage per Comet Net.', cost: 20, req: ['s5'], x: 2, y: 3, effects: [{ k: 'market', slots: 5 }] },
  { id: 's7', name: 'Solar Coil', desc: 'Magnetism for solar flares +25%.', cost: 20, req: ['s5'], x: 1, y: 3, effects: [{ k: 'mana', pct: 25 }] },
  { id: 's8', name: 'Leech Lore', desc: 'Popped void leeches pay back 50% more.', cost: 80, req: ['s4'], x: 2, y: 5, effects: [{ k: 'leechPay', pct: 50 }] },
  { id: 'cap', name: 'Binary Star', desc: 'Production ×3.', cost: 500, req: ['e8', 's4', 'h4'], x: 0, y: 6, effects: [{ k: 'globalMult', mult: 3 }] },
];

// ---------- Second prestige layer: supernova and laws ----------
/** Going supernova needs this many cores earned in total; it gives ⌊√(cores / SUPERNOVA_SCALE)⌋ singularities. */
export const SUPERNOVA_MIN_CORES = 5000;
export const SUPERNOVA_SCALE = 500;
/** Each singularity held multiplies production by this. */
export const SINGULARITY_MULT = 1.5;

export type LawId = 'stillness' | 'thrift' | 'storms' | 'hunger' | 'austerity' | 'momentum';
export const LAWS: { id: LawId; name: string; cost: number; desc: string }[] = [
  { id: 'stillness', name: 'Law of Stillness', cost: 1, desc: 'You cannot click the star, but production is ×3.' },
  { id: 'thrift', name: 'Law of Thrift', cost: 1, desc: 'Generator prices rise 10% per purchase instead of 14%, but upgrades cost ×10.' },
  { id: 'storms', name: 'Law of Storms', cost: 2, desc: 'Comets come three times as often, but their buffs last half as long.' },
  { id: 'hunger', name: 'Law of Hunger', cost: 2, desc: 'Void leeches arrive from the start and drain twice as hard, but pay back three times as much.' },
  { id: 'austerity', name: 'Law of Austerity', cost: 3, desc: 'Only your five most-owned kinds of generator produce, but they produce ×4.' },
  { id: 'momentum', name: 'Law of Momentum', cost: 3, desc: 'Production starts at ×0.5 and gains +1% every minute of the run, up to ×3.5.' },
];

// ---------- Challenges ----------
export type ChallengeId = 'handsoff' | 'frugal' | 'drought' | 'steep' | 'dim' | 'narrow' | 'leechstorm';
export const CHALLENGES: { id: ChallengeId; name: string; goal: number; desc: string; reward: string; effects: Effect[] }[] = [
  { id: 'handsoff', name: 'Hands Off', goal: 1e12, desc: 'Clicking the star does nothing.', reward: 'Production ×1.1', effects: [{ k: 'globalMult', mult: 1.1 }] },
  { id: 'frugal', name: 'Frugal', goal: 1e10, desc: 'You cannot buy upgrades.', reward: 'Upgrades cost 5% less', effects: [{ k: 'upgradeDiscount', pct: 5 }] },
  { id: 'drought', name: 'Drought', goal: 1e12, desc: 'No comets appear.', reward: 'Comets arrive 10% sooner', effects: [{ k: 'cometFreq', pct: 10 }] },
  { id: 'steep', name: 'Steep Prices', goal: 1e11, desc: 'Generator prices rise 20% per purchase.', reward: 'Generators cost 3% less', effects: [{ k: 'costDiscount', pct: 3 }] },
  { id: 'dim', name: 'Dim Star', goal: 1e12, desc: 'Production ×0.1.', reward: 'Production ×1.25', effects: [{ k: 'globalMult', mult: 1.25 }] },
  { id: 'narrow', name: 'Narrow Foundry', goal: 1e10, desc: 'You can own at most three kinds of generator.', reward: 'Keep 5 of each generator on collapse', effects: [{ k: 'keepGens', count: 5 }] },
  { id: 'leechstorm', name: 'Leech Storm', goal: 1e13, desc: 'Void leeches swarm from the start (up to 10).', reward: 'Leeches pay back 50% more', effects: [{ k: 'leechPay', pct: 50 }] },
];

// ---------- Minigames ----------
export const GARDEN_GEN = GEN_INDEX.pump;   // Orbital garden: needs a Nebula Pump
export const MARKET_GEN = GEN_INDEX.net;    // Resource market: needs a Comet Net
export const FLARE_GEN = GEN_INDEX.lens;    // Solar flares: needs a Solar Lens

export type SeedId = 'glowcap' | 'dustroot' | 'tapvine' | 'cometbloom' | 'voidthorn' | 'starfruit';
/** grow: seconds to mature. cost and harvest are in seconds of production. Passive bonuses apply while mature. */
export const SEEDS: { id: SeedId; name: string; grow: number; cost: number; harvest: number; unlockHarvests: number; passive: string; icon: string }[] = [
  { id: 'glowcap', name: 'Glowcap', grow: 180, cost: 60, harvest: 600, unlockHarvests: 0, passive: '+2% production', icon: '♣' },
  { id: 'dustroot', name: 'Dustroot', grow: 480, cost: 300, harvest: 2700, unlockHarvests: 0, passive: 'none', icon: '♠' },
  { id: 'tapvine', name: 'Tapvine', grow: 300, cost: 120, harvest: 300, unlockHarvests: 3, passive: '+5% click power', icon: '❦' },
  { id: 'cometbloom', name: 'Cometbloom', grow: 600, cost: 240, harvest: 600, unlockHarvests: 6, passive: 'comets 4% sooner', icon: '✿' },
  { id: 'voidthorn', name: 'Voidthorn', grow: 900, cost: 400, harvest: 900, unlockHarvests: 10, passive: 'leeches pay 10% more; harvesting pops every leech', icon: '✥' },
  { id: 'starfruit', name: 'Starfruit', grow: 1800, cost: 900, harvest: 7200, unlockHarvests: 20, passive: 'none', icon: '✹' },
];
/** A mature plant withers after this many times its growing time. */
export const WITHER_AFTER = 2;

export type GoodId = 'ice' | 'iron' | 'helium' | 'plasma' | 'exotic';
/** base: the price goods drift back towards; vol: how jumpy they are. Prices are in seconds of production. */
export const GOODS: { id: GoodId; name: string; base: number; vol: number }[] = [
  { id: 'ice', name: 'Comet Ice', base: 10, vol: 0.06 },
  { id: 'iron', name: 'Meteor Iron', base: 25, vol: 0.08 },
  { id: 'helium', name: 'Helium-3', base: 40, vol: 0.1 },
  { id: 'plasma', name: 'Plasma Cells', base: 60, vol: 0.13 },
  { id: 'exotic', name: 'Exotic Matter', base: 90, vol: 0.18 },
];
export const MARKET_TICK = 60;     // seconds between price moves
export const MARKET_SLOTS = 10;    // storage per good per Comet Net

export type FlareId = 'harvest' | 'call' | 'prominence' | 'lull';
/** cost = flat + share of maximum magnetism. Maximum is 14 with one Solar Lens, so every flare fits from the start. */
export const FLARES: { id: FlareId; name: string; flat: number; share: number; desc: string; backfire: string }[] = [
  { id: 'harvest', name: 'Sunspot Harvest', flat: 8, share: 0.2, desc: 'Gain 15% of your stardust (at most 30 minutes of production).', backfire: 'Lose 5% of your stardust (at most 15 minutes of production).' },
  { id: 'call', name: 'Corona Call', flat: 8, share: 0.3, desc: 'A comet appears right away.', backfire: 'The comet fizzles out.' },
  { id: 'prominence', name: 'Prominence', flat: 6, share: 0.1, desc: 'Production ×2 for 2 minutes.', backfire: 'Production ×0.5 for 1 minute.' },
  { id: 'lull', name: 'Magnetic Lull', flat: 5, share: 0.15, desc: 'Void leeches stop draining for 5 minutes.', backfire: 'Nothing happens.' },
];
export const FLARE_BACKFIRE = 0.1;

// ---------- Void leeches (late-game hazard) ----------
export const LEECH = {
  startAt: 1e18,        // stardust earned this run before leeches appear
  minGap: 120, maxGap: 300,
  max: 6,
  drainPct: 4,          // each leech takes this % of production
  payback: 1.25,        // popping returns what it drained × this
  goldenChance: 0.03, goldenPay: 4,
};
