// Shared rules and numbers. Everything here is plain data so the server, the browser and the tests agree.

export const TICK_MS = 100; // 10 ticks per second
export const TPS = 10;

// Terrain codes (Uint8 per tile)
export const DEEP = 0, SHALLOW = 1, LOWLAND = 2, HILLS = 3, HIGHLAND = 4, MOUNTAIN = 5;
export const isLand = (t: number) => t >= LOWLAND;
/** Troops it costs to take one empty tile, and how many "steps" of an attack's budget it uses. */
export const TERRAIN_COST = [0, 0, 1, 1.5, 2.2, 3.5];
export const TERRAIN_STEPS = [0, 0, 1, 1, 2, 3];

export const SPAWN_TICKS = 120; // 12 s to pick a starting spot
export const SPAWN_RADIUS = 4;
export const START_TROOPS = 2500;

export type StructureType = 'town' | 'harbor' | 'fort' | 'depot' | 'rocket' | 'battery' | 'market' | 'barracks';
export const STRUCTURES: Record<StructureType, { name: string; base: number; coastal?: boolean; info: string }> = {
  town: { name: 'Town', base: 40_000, info: '+60k troop cap' },
  harbor: { name: 'Harbor', base: 30_000, coastal: true, info: 'Sends trade ships; builds warships' },
  fort: { name: 'Fort', base: 25_000, info: 'Land within 25 tiles costs attackers 3×' },
  depot: { name: 'Rail depot', base: 60_000, info: 'Links your towns within 120 tiles for income' },
  rocket: { name: 'Rocket site', base: 150_000, info: 'Launches long-range strikes' },
  battery: { name: 'Interceptor', base: 100_000, info: 'Shoots down strikes aimed within 90 tiles' },
  market: { name: 'Market', base: 50_000, info: '+20% gold income each (up to 5)' },
  barracks: { name: 'Barracks', base: 45_000, info: '+15% troop growth each (up to 5)' },
};
export const MARKET_BONUS = 0.2, BARRACKS_BONUS = 0.15, BONUS_MAX = 5;
export const STRUCTURE_TYPES = Object.keys(STRUCTURES) as StructureType[];
/** Each extra building of the same type costs one more base price, capped at 6×. */
export const structureCost = (type: StructureType, owned: number) => STRUCTURES[type].base * Math.min(6, owned + 1);

// Troops or gold: each nation splits its people between soldiers and workers. Focus is the share of
// soldiers, 0–100. At 50 both run at normal speed; all-out on one side gives 1.75× of it and 0.25× of the other.
export const FOCUS_DEFAULT = 50;
export const troopRate = (focus: number) => 0.25 + 1.5 * (focus / 100);
export const goldRate = (focus: number) => 0.25 + 1.5 * (1 - focus / 100);

export const TOWN_CAP = 60_000;
export const FORT_RADIUS = 25, FORT_MULT = 3;
export const DEPOT_RADIUS = 120, DEPOT_PAIR_INCOME = 6;
export const BATTERY_RADIUS = 90, BATTERY_RELOAD = 80, BATTERY_HIT = 0.75;

export const BOAT_MAX = 3, BOAT_SPEED = 1; // coarse cells per tick
export const COARSE = 4; // water navigation grid cell size, in tiles
export const WARSHIP_COST = 80_000, WARSHIP_RANGE = 16, WARSHIP_PATROL = 60, WARSHIP_HP = 3;
export const TRADE_EVERY = 150; // ticks between trade-ship launches per harbor (on average)

export type StrikeType = 'shell' | 'hammer';
export const STRIKES: Record<StrikeType, { name: string; cost: number; radius: number; speed: number }> = {
  shell: { name: 'Shell', cost: 500_000, radius: 14, speed: 24 },
  hammer: { name: 'Hammer', cost: 2_500_000, radius: 42, speed: 16 },
};

export const ALLIANCE_TICKS = 3000; // 5 minutes
export const RENEW_WINDOW = 300; // can renew during the last 30 s
export const REQUEST_TICKS = 300;
export const TRAITOR_TICKS = 1200; // 2 minutes of penalties after breaking an alliance

export const CHAT = [
  'Hello!', 'Let\'s be allies.', 'Attack them together?', 'Please stop attacking me.',
  'Thank you!', 'Need troops.', 'Need gold.', 'Watch out for strikes.', 'Good game.',
] as const;

export type Personality = 'raider' | 'builder' | 'turtle' | 'mariner' | 'opportunist';
export const PERSONALITIES: Personality[] = ['raider', 'builder', 'turtle', 'mariner', 'opportunist'];

export type PlayerKind = 'human' | 'bot' | 'tribe';

export type MapKind = 'continents' | 'world';
/** Look and naming of a game: the inked sea chart, a modern satellite map, or a neon future. The rules are the same. */
export type Era = 'classic' | 'modern' | 'future';
export const ERAS: Era[] = ['classic', 'modern', 'future'];
export interface GameConfig {
  seed: number;
  map?: MapKind; // 'world' = real continents; default: procedural continents
  width: number;
  height: number;
  bots: number; // bot nations
  tribes: number; // passive neutral tribes
  winPct: number; // share of land to win, 0–1
  humans: string[]; // names of human players, in pid order starting at 1
  difficulty: 'easy' | 'normal' | 'hard';
  era?: Era; // default classic
}

export const DEFAULT_CONFIG: GameConfig = { seed: 1, width: 1200, height: 600, bots: 24, tribes: 40, winPct: 0.6, humans: ['You'], difficulty: 'normal' };

export const NATION_NAMES = [
  'Aldmere', 'Brackwater', 'Corvane', 'Dunmarrow', 'Eastreach', 'Fenhollow', 'Galecrest', 'Harrowmoor', 'Ironsands', 'Jadeport',
  'Kestrel Isles', 'Lowmarch', 'Mistral', 'Northwatch', 'Oakhaven', 'Pellmora', 'Quillsea', 'Redcliff', 'Saltreach', 'Thornwick',
  'Umberfell', 'Valewind', 'Westerly', 'Yarrowgate', 'Zephyrine', 'Ashcombe', 'Brightwater', 'Coldharbour', 'Driftmark', 'Emberlee',
  'Foxmere', 'Greywake', 'Hollowtide', 'Isenmoor', 'Juniper Bay', 'Kingsfall', 'Larkspur', 'Morrowind Reach', 'Nettlebed', 'Oldcastle',
  'Pinecrest', 'Quarry Hill', 'Ravenmouth', 'Stormhaven', 'Tidewell', 'Upper Marsh', 'Vantage', 'Whitecap', 'Yewfield', 'Zinnford',
];
export const NATION_NAMES_MODERN = [
  'Port Calder', 'New Arlen', 'Velmora', 'Kestport', 'Sundale', 'Marrovia', 'Corvel', 'Eastmark Union', 'Halden', 'Isolde Bay',
  'Juniper Federation', 'Karst Republic', 'Lumen City', 'Meridia', 'Norvane', 'Ostlund', 'Pacifica', 'Quorra', 'Riverton', 'Solano',
  'Tarrow', 'Union of Vale', 'Westport', 'Yardley', 'Zelmont', 'Ardent', 'Baycrest', 'Cinder Coast', 'Delmont', 'Everline',
  'Fairhaven', 'Granton', 'Highpoint', 'Ironbridge', 'Kingsway', 'Larchmont', 'Midvale', 'Northgate', 'Oakridge', 'Prescott',
];
export const NATION_NAMES_FUTURE = [
  'Nova Prime', 'Helix', 'Axiom', 'Cygnet', 'Driftcore', 'Echelon', 'Fluxlight', 'Gridline', 'Halo Station', 'Ion Reach',
  'Kepler Ring', 'Lattice', 'Meridian-7', 'Nexus', 'Obsidian', 'Prismatic', 'Quanta', 'Radiant', 'Synthea', 'Tessera',
  'Umbra', 'Vector', 'Xenith', 'Zenith Array', 'Aurora-9', 'Byte Haven', 'Chromium', 'Datum', 'Eon', 'Fractal',
  'Graviton', 'Hyperion', 'Isotope', 'Jovian', 'Krypton Dome', 'Luxor-3', 'Monolith', 'Neon Delta', 'Orion Arc', 'Pulsar',
];
export const nationNames = (era: Era = 'classic') => era === 'modern' ? NATION_NAMES_MODERN : era === 'future' ? NATION_NAMES_FUTURE : NATION_NAMES;
export const TRIBE_WORD: Record<Era, string> = { classic: 'tribe', modern: 'militia', future: 'colony' };
export const TRIBE_NAMES = ['Reed', 'Stone', 'Elk', 'Heron', 'Moss', 'Flint', 'Otter', 'Birch', 'Hawk', 'Willow', 'Badger', 'Fern', 'Crane', 'Lynx', 'Sedge'];
