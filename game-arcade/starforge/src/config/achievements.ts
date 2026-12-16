// 192 achievements. Each one adds +1% to all production, for good (it survives collapses),
// and the Star Catalog upgrades make that +1% stronger.
import { GENERATORS } from './generators.ts';

export type AchCond =
  | { k: 'owned'; gen: number; n: number }
  | { k: 'allEarned'; amount: number }
  | { k: 'dps'; amount: number }
  | { k: 'clicks'; n: number }          // all time
  | { k: 'clickEarned'; amount: number } // all time
  | { k: 'comets'; n: number }
  | { k: 'collapses'; n: number }
  | { k: 'cores'; n: number }           // cores earned, all time
  | { k: 'upgrades'; n: number }        // bought this run
  | { k: 'flag'; flag: string };        // a one-off event (see FLAGS)

export interface AchDef { id: string; name: string; desc: string; cond: AchCond; hidden?: boolean }

export const ACH_BONUS_PCT = 1;

const OWN_AT = [1, 50, 100, 150, 200, 300];
const OWN_WORDS = ['First', 'Fifty', 'A Hundred', 'Bulk Order', 'Two Hundred', 'Fleet of'];
const ownAch: AchDef[] = GENERATORS.flatMap((g, i) => OWN_AT.map((n, t) => ({
  id: `own${i}_${n}`,
  name: t === 0 ? `First ${g.name}` : `${OWN_WORDS[t]} ${g.name}s`.replace('Fleet of', 'A Fleet of'),
  desc: `Own ${n} ${g.name}${n > 1 ? 's' : ''}.`,
  cond: { k: 'owned' as const, gen: i, n },
})));

const EARN_NAMES = ['Glimmer', 'Handful of Dust', 'Pocket Nebula', 'Dust Devil', 'Stellar Savings', 'Sun Hoard', 'Brightness', 'Starlit Vault', 'Pulsar Purse', 'Solar Mass', 'Cluster Fortune', 'Galactic Treasury', 'Supercluster', 'Filament Wealth', 'Observable Riches',
  'Beyond Counting', 'Dust Unending', 'The Bright Ledger', 'Ten Thousand Suns', 'A Sky of Gold', 'Nebular Empire', 'Constellation Bank', 'Light-Year Ledger', 'Cosmic Surplus', 'Horizon of Plenty', 'Edge of Numbers', 'The Long Glow', 'Endless Ember', 'Everything Shines', 'Absolute Radiance'];
const earnAch: AchDef[] = EARN_NAMES.map((name, k) => {
  const amount = 1e3 * 100 ** k;
  return { id: `earn${k}`, name, desc: `Gather ${fmtShort(amount)} stardust in total.`, cond: { k: 'allEarned' as const, amount } };
});

const DPS_NAMES = ['Trickle', 'Stream', 'Brook', 'River', 'Torrent', 'Cascade', 'Flood', 'Deluge', 'Tidal Bore', 'Maelstrom', 'Jetstream', 'Solar Wind', 'Stellar Gale', 'Galactic Current', 'Cosmic Tide'];
const dpsAch: AchDef[] = DPS_NAMES.map((name, k) => {
  const amount = 10 * 100 ** k;
  return { id: `dps${k}`, name, desc: `Make ${fmtShort(amount)} stardust per second.`, cond: { k: 'dps' as const, amount } };
});

const CLICK_AT = [1, 100, 1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000];
const CLICK_NAMES = ['Spark', 'Tapper', 'Drummer', 'Metronome', 'Woodpecker', 'Hammer', 'Piston', 'Jackhammer', 'Pulsar Finger', 'Unstoppable'];
const clickAch: AchDef[] = CLICK_AT.map((n, k) => ({ id: `clk${k}`, name: CLICK_NAMES[k], desc: `Click the star ${n.toLocaleString('en-US')} time${n > 1 ? 's' : ''}.`, cond: { k: 'clicks' as const, n } }));

const CLICKE_NAMES = ['Hands On', 'Handiwork', 'Manual Labour', 'Elbow Grease', 'Calloused', 'Iron Grip', 'Star Smith', 'Fist of the Sun', 'Hand of Creation', 'The Clicker'];
const clickEarnAch: AchDef[] = CLICKE_NAMES.map((name, k) => {
  const amount = 1e3 * 1e4 ** k;
  return { id: `clke${k}`, name, desc: `Gather ${fmtShort(amount)} stardust by clicking.`, cond: { k: 'clickEarned' as const, amount } };
});

const COMET_AT = [1, 7, 27, 77, 177, 377, 777, 1777];
const COMET_NAMES = ['First Sighting', 'Comet Spotter', 'Tail Chaser', 'Sky Watcher', 'Comet Wrangler', 'Halley’s Heir', 'Oort Shepherd', 'Master of the Sky'];
const cometAch: AchDef[] = COMET_AT.map((n, k) => ({ id: `com${k}`, name: COMET_NAMES[k], desc: `Catch ${n} comet${n > 1 ? 's' : ''}.`, cond: { k: 'comets' as const, n } }));

const COLLAPSE_AT = [1, 5, 10, 25, 50, 100];
const COLLAPSE_NAMES = ['Collapse', 'Rekindled', 'Serial Supernovae', 'Star Cycler', 'Old Flame', 'Eternal Return'];
const collapseAch: AchDef[] = COLLAPSE_AT.map((n, k) => ({ id: `col${k}`, name: COLLAPSE_NAMES[k], desc: `Collapse your star ${n} time${n > 1 ? 's' : ''}.`, cond: { k: 'collapses' as const, n } }));

const CORE_AT = [1, 10, 100, 1000, 10000, 100000];
const CORE_NAMES = ['Hot Core', 'Core Sample', 'Core Hoard', 'Core Mountain', 'Core Planet', 'Core Galaxy'];
const coreAch: AchDef[] = CORE_AT.map((n, k) => ({ id: `core${k}`, name: CORE_NAMES[k], desc: `Earn ${n.toLocaleString('en-US')} core${n > 1 ? 's' : ''} in total.`, cond: { k: 'cores' as const, n } }));

const UPG_AT = [10, 25, 50, 100, 150, 200];
const UPG_NAMES = ['Tinkerer', 'Engineer', 'Architect', 'Master Builder', 'Grand Designer', 'Foundry Sovereign'];
const upgAch: AchDef[] = UPG_AT.map((n, k) => ({ id: `upg${k}`, name: UPG_NAMES[k], desc: `Own ${n} upgrades in one run.`, cond: { k: 'upgrades' as const, n } }));

/** One-off events the game sets in state.flags. */
export const FLAGS = {
  sold: 'Sell a generator.',
  buy100: 'Buy 100 of something at once.',
  combo3: 'Have 3 comet buffs running at once.',
  combo5: 'Have 5 comet buffs running at once.',
  leech: 'Pop a void leech.',
  leech50: 'Pop 50 void leeches.',
  harvest: 'Harvest a fully grown plant.',
  profit: 'Sell market goods for more than you paid.',
  flare: 'Cast a solar flare.',
  challenge: 'Complete a challenge.',
  supernova: 'Go supernova.',
};
const FLAG_NAMES: Record<keyof typeof FLAGS, string> = {
  sold: 'Buyer’s Remorse', buy100: 'Wholesale', combo3: 'Comet Combo', combo5: 'Perfect Storm', leech: 'Pop!', leech50: 'Exterminator',
  harvest: 'Green Thumb', profit: 'Market Maker', flare: 'Solar Sorcerer', challenge: 'Proven', supernova: 'Supernova',
};
const flagAch: AchDef[] = (Object.keys(FLAGS) as (keyof typeof FLAGS)[]).map(f => ({ id: `f_${f}`, name: FLAG_NAMES[f], desc: FLAGS[f], cond: { k: 'flag' as const, flag: f } }));

export const ACHIEVEMENTS: AchDef[] = [...ownAch, ...earnAch, ...dpsAch, ...clickAch, ...clickEarnAch, ...cometAch, ...collapseAch, ...coreAch, ...upgAch, ...flagAch];

// Local formatter (config files must not depend on UI code).
function fmtShort(n: number): string {
  const units = ['', ' thousand', ' million', ' billion', ' trillion', ' quadrillion', ' quintillion', ' sextillion', ' septillion', ' octillion', ' nonillion', ' decillion'];
  const g = Math.floor(Math.log10(n) / 3);
  if (g < units.length) { const m = n / 10 ** (g * 3); return `${+m.toFixed(1)}${units[g]}`; }
  return `1e${Math.round(Math.log10(n))}`;
}
