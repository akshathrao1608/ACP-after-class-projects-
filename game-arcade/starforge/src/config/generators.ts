// The 15 generators. Each tier costs about 11–13× the one before and produces about 6–7× as much,
// so every tier takes longer to pay for itself than the last (payback grows from ~150 s to ~1.2 M s
// at base): later tiers are worth it only once upgrades multiply them.
export interface GeneratorDef {
  id: string;
  name: string;
  /** Short flavour line for the tooltip. */
  blurb: string;
  /** Price of the first one; each extra costs COST_GROWTH times more. */
  baseCost: number;
  /** Stardust per second from one, before any multiplier. */
  baseRate: number;
  /** Line-art glyph used in the list. */
  icon: string;
}

export const COST_GROWTH = 1.14;
/** Selling refunds this share of what the last one cost. */
export const SELL_REFUND = 0.75;
/** Share of the last run's earnings a new run starts with after a collapse, capped at the 6th generator's base price. */
export const CARRY_SHARE = 0.01;

export const GENERATORS: GeneratorDef[] = [
  { id: 'spark', name: 'Spark Collector', blurb: 'A copper loop that catches sparks as they fall off the star.', baseCost: 15, baseRate: 0.1, icon: '✦' },
  { id: 'siphon', name: 'Dust Siphon', blurb: 'Draws loose dust out of the corona.', baseCost: 100, baseRate: 1, icon: '⌇' },
  { id: 'kiln', name: 'Ember Kiln', blurb: 'Bakes embers into dense, bright grains.', baseCost: 1_100, baseRate: 8, icon: '♨' },
  { id: 'net', name: 'Comet Net', blurb: 'Strings of light that snag passing ice.', baseCost: 12_000, baseRate: 47, icon: '⋔' },
  { id: 'pump', name: 'Nebula Pump', blurb: 'Pulls whole clouds of gas into the foundry.', baseCost: 130_000, baseRate: 260, icon: '☁' },
  { id: 'lens', name: 'Solar Lens', blurb: 'Focuses starlight into a cutting beam.', baseCost: 1.4e6, baseRate: 1_400, icon: '◎' },
  { id: 'well', name: 'Gravity Well', blurb: 'A pit in space that dust falls into by itself.', baseCost: 2e7, baseRate: 7_800, icon: '◉' },
  { id: 'pulsar', name: 'Pulsar Forge', blurb: 'Hammers matter in time with a spinning neutron star.', baseCost: 3.3e8, baseRate: 44_000, icon: '⟁' },
  { id: 'choir', name: 'Ion Choir', blurb: 'Charged particles singing in perfect resonance.', baseCost: 5.1e9, baseRate: 260_000, icon: '≋' },
  { id: 'quasar', name: 'Quasar Mill', blurb: 'Grinds the jets of a feeding black hole.', baseCost: 7.5e10, baseRate: 1.6e6, icon: '⊛' },
  { id: 'press', name: 'Dark Matter Press', blurb: 'Squeezes the matter nobody can see.', baseCost: 1e12, baseRate: 1e7, icon: '▣' },
  { id: 'dock', name: 'Wormhole Dock', blurb: 'Ships dust in from galaxies next door.', baseCost: 1.4e13, baseRate: 6.5e7, icon: '⊘' },
  { id: 'seeder', name: 'Star Seeder', blurb: 'Plants new stars and harvests them young.', baseCost: 1.7e14, baseRate: 4.3e8, icon: '✺' },
  { id: 'lathe', name: 'Chrono Lathe', blurb: 'Turns tomorrow’s dust into today’s.', baseCost: 2.1e15, baseRate: 2.9e9, icon: '⧗' },
  { id: 'loom', name: 'Reality Loom', blurb: 'Weaves stardust out of the rules themselves.', baseCost: 2.6e16, baseRate: 2.1e10, icon: '⌘' },
];

export const GEN_INDEX: Record<string, number> = Object.fromEntries(GENERATORS.map((g, i) => [g.id, i]));
