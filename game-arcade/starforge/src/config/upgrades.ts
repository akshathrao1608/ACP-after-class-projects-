// All upgrades, built from tables so that prices and unlocks follow one rule per group.
// 150 generator upgrades + 19 synergies + 22 global + 16 click + 10 catalog + 6 comet + 4 leech = 227.
import { GENERATORS } from './generators.ts';
import type { UpgradeDef } from './types.ts';

// Generator upgrades: each doubles one generator. Unlocked by owning 1, 5, 25 … 350 of it.
const TIER_AT = [1, 5, 25, 50, 100, 150, 200, 250, 300, 350];
const TIER_COST = [10, 50, 500, 5e3, 5e5, 5e7, 5e9, 5e11, 5e13, 5e15];
const TIER_WORDS = ['Polished', 'Tuned', 'Annealed', 'Gilded', 'Resonant', 'Hyperfine', 'Lattice-bound', 'Event-horizon', 'Primordial', 'Absolute'];

const genUpgrades: UpgradeDef[] = GENERATORS.flatMap((g, i) => TIER_AT.map((at, t) => ({
  id: `g${i}t${t}`,
  name: `${TIER_WORDS[t]} ${g.name.replace(/s$/, '')}s`,
  desc: i === 0 && t < 3
    ? `${g.name}s and clicking are twice as efficient.`
    : `${g.name}s are twice as efficient.`,
  cost: g.baseCost * TIER_COST[t],
  group: 'gen' as const,
  icon: g.icon,
  unlock: [{ k: 'owned' as const, gen: i, n: at }],
  effects: i === 0 && t < 3 ? [{ k: 'gen' as const, gen: i, mult: 2 }, { k: 'click' as const, mult: 2 }] : [{ k: 'gen' as const, gen: i, mult: 2 }],
})));

// Synergies: a bigger generator gains 5% per smaller one owned, and the smaller gains 0.1% per bigger.
const SYN_PAIRS: [number, number][] = [];
for (let a = 0; a + 4 < GENERATORS.length; a++) SYN_PAIRS.push([a, a + 4]);   // 11 pairs
for (let a = 0; a + 7 < GENERATORS.length; a++) SYN_PAIRS.push([a, a + 7]);   // 8 pairs
const synUpgrades: UpgradeDef[] = SYN_PAIRS.map(([a, b]) => ({
  id: `syn${a}_${b}`,
  name: `${GENERATORS[a].name.split(' ')[0]}–${GENERATORS[b].name.split(' ')[0]} Coupling`,
  desc: `${GENERATORS[b].name}s gain +5% for each ${GENERATORS[a].name}; ${GENERATORS[a].name}s gain +0.1% for each ${GENERATORS[b].name}.`,
  cost: GENERATORS[b].baseCost * 1000,
  group: 'syn',
  icon: '⇄',
  unlock: [{ k: 'ownedBoth', a, b, n: 15 }],
  effects: [{ k: 'syn', to: b, from: a, pct: 5 }, { k: 'syn', to: a, from: b, pct: 0.1 }],
}));

// Global boosts, unlocked by stardust earned this run.
const GLOBAL_PCT = [5, 5, 10, 10, 10, 15, 15, 15, 20, 20, 20, 25, 25, 25, 30, 30, 30, 40, 40, 50, 50, 60];
const GLOBAL_NAMES = ['Faint Glow', 'Warm Glow', 'Amber Haze', 'Golden Haze', 'Corona Bloom', 'Photon Tide', 'Prism Array', 'Halo Lattice', 'Aurora Engine', 'Solar Choir', 'Zodiac Grid', 'Meridian Ring', 'Celestial Gear', 'Ecliptic Drive', 'Sidereal Clock', 'Galactic Arm', 'Cosmic Web', 'Starfall Canon', 'Zenith Forge', 'Infinite Prism', 'Origin Spark', 'Last Light'];
const globalUpgrades: UpgradeDef[] = GLOBAL_PCT.map((pct, k) => {
  const at = 1e4 * 10 ** (k * 1.4);
  return { id: `glob${k}`, name: GLOBAL_NAMES[k], desc: `All production +${pct}%.`, cost: at * 3, group: 'global' as const, icon: '☼', unlock: [{ k: 'earned' as const, amount: at }], effects: [{ k: 'global' as const, pct }] };
});

// Click upgrades: four doublings, then each click also yields a slice of production.
const CLICK_NAMES = ['Steady Hand', 'Kindled Palm', 'Starlit Touch', 'Corona Grip', 'Flare Tap', 'Ember Strike', 'Pulse Fingers', 'Nova Touch', 'Quasar Knuckle', 'Gravity Palm', 'Event Hand', 'Seeding Touch', 'Chrono Tap', 'Woven Fingers', 'Loom Hand', 'The Last Click'];
const clickUpgrades: UpgradeDef[] = CLICK_NAMES.map((name, k) => k < 4
  ? { id: `click${k}`, name, desc: 'Clicking is twice as strong.', cost: [100, 1500, 4e4, 1e6][k], group: 'click' as const, icon: '☝', unlock: [{ k: 'clicks' as const, n: [1, 50, 400, 2000][k] }], effects: [{ k: 'click' as const, mult: 2 }] }
  : { id: `click${k}`, name, desc: `Each click also gives +1% of your stardust per second.`, cost: 5e4 * 1000 ** (k - 4), group: 'click' as const, icon: '☝', unlock: [{ k: 'clickEarned' as const, amount: 1e3 * 1000 ** (k - 4) }], effects: [{ k: 'clickDps' as const, pct: 1 }] });

// Star catalog: makes every achievement's +1% bonus stronger.
const CATALOG_AT = [10, 20, 35, 50, 70, 90, 110, 130, 155, 180];
const CATALOG_PCT = [10, 15, 15, 20, 20, 25, 25, 30, 30, 40];
const catalogUpgrades: UpgradeDef[] = CATALOG_AT.map((n, k) => ({
  id: `cat${k}`, name: `Star Catalog, Vol. ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][k]}`,
  desc: `Each achievement's production bonus is ${CATALOG_PCT[k]}% stronger.`,
  cost: 1e4 * 30 ** (k * 1.6), group: 'catalog', icon: '☰', unlock: [{ k: 'ach', n }], effects: [{ k: 'catalog', pct: CATALOG_PCT[k] }],
}));

const cometUpgrades: UpgradeDef[] = [
  { id: 'com0', name: 'Wide-Field Lens', desc: 'Comets arrive 10% sooner.', cost: 7.7e4, group: 'comet', icon: '☄', unlock: [{ k: 'comets', n: 3 }], effects: [{ k: 'cometFreq', pct: 10 }] },
  { id: 'com1', name: 'Long Tails', desc: 'Comet buffs last 15% longer.', cost: 7.7e6, group: 'comet', icon: '☄', unlock: [{ k: 'comets', n: 7 }], effects: [{ k: 'cometDur', pct: 15 }] },
  { id: 'com2', name: 'Comet Almanac', desc: 'Comets arrive 10% sooner.', cost: 7.7e8, group: 'comet', icon: '☄', unlock: [{ k: 'comets', n: 27 }], effects: [{ k: 'cometFreq', pct: 10 }] },
  { id: 'com3', name: 'Ion Tails', desc: 'Comet buffs last 15% longer.', cost: 7.7e10, group: 'comet', icon: '☄', unlock: [{ k: 'comets', n: 77 }], effects: [{ k: 'cometDur', pct: 15 }] },
  { id: 'com4', name: 'Heavy Nuclei', desc: 'Comet rewards are 25% bigger.', cost: 7.7e13, group: 'comet', icon: '☄', unlock: [{ k: 'comets', n: 177 }], effects: [{ k: 'cometPower', pct: 25 }] },
  { id: 'com5', name: 'Oort Lure', desc: 'Comets arrive 10% sooner.', cost: 7.7e16, group: 'comet', icon: '☄', unlock: [{ k: 'comets', n: 377 }], effects: [{ k: 'cometFreq', pct: 10 }] },
];

const leechUpgrades: UpgradeDef[] = [
  { id: 'lee0', name: 'Leech Traps', desc: 'Popped void leeches pay back 25% more.', cost: 1e18, group: 'leech', icon: '◌', unlock: [{ k: 'leeches', n: 1 }], effects: [{ k: 'leechPay', pct: 25 }] },
  { id: 'lee1', name: 'Siphon Lining', desc: 'Popped void leeches pay back 25% more.', cost: 1e21, group: 'leech', icon: '◌', unlock: [{ k: 'leeches', n: 10 }], effects: [{ k: 'leechPay', pct: 25 }] },
  { id: 'lee2', name: 'Void Distillery', desc: 'Popped void leeches pay back 50% more.', cost: 1e25, group: 'leech', icon: '◌', unlock: [{ k: 'leeches', n: 50 }], effects: [{ k: 'leechPay', pct: 50 }] },
  { id: 'lee3', name: 'Abyssal Bargain', desc: 'Popped void leeches pay back 100% more.', cost: 1e30, group: 'leech', icon: '◌', unlock: [{ k: 'leeches', n: 200 }], effects: [{ k: 'leechPay', pct: 100 }] },
];

export const UPGRADES: UpgradeDef[] = [...genUpgrades, ...synUpgrades, ...globalUpgrades, ...clickUpgrades, ...catalogUpgrades, ...cometUpgrades, ...leechUpgrades];
export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
