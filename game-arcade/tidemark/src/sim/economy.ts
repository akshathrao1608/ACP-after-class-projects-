// Gold and structures: income from land and rail links, and building towns, harbors, forts,
// rail depots, rocket sites and interceptor batteries.
import { Game, type Player } from './game.ts';
import { botHooks } from './bots.ts';
import {
  STRUCTURES, structureCost, FORT_RADIUS, FORT_MULT, DEPOT_RADIUS, DEPOT_PAIR_INCOME, MARKET_BONUS, BONUS_MAX, type StructureType, type Personality, goldRate } from './constants.ts';

export const MIN_SPACING = 5; // tiles between two buildings

export function owned(g: Game, pid: number, type: StructureType) {
  let n = 0;
  for (const s of g.structures) if (s.owner === pid && s.type === type) n++;
  return n;
}

/** Why a building can't go here (or null if it can). Shared by the simulation, the bots and the HUD. */
export function buildProblem(g: Game, p: Player, tile: number, type: StructureType): string | null {
  if (tile < 0 || tile >= g.owner.length || g.owner[tile] !== p.id) return 'You can only build on your own land.';
  if (g.structAt.has(tile)) return 'Something is already built here.';
  if (STRUCTURES[type].coastal && !g.coastal(tile)) return 'Harbors must be on the coast.';
  for (const s of g.structures) if (g.dist2(s.tile, tile) < MIN_SPACING * MIN_SPACING) return 'Too close to another building.';
  if (p.gold < structureCost(type, owned(g, p.id, type))) return 'Not enough gold.';
  return null;
}

export function build(g: Game, p: Player, tile: number, type: StructureType): boolean {
  if (buildProblem(g, p, tile, type)) return false;
  p.gold -= structureCost(type, owned(g, p.id, type));
  const s = { id: g.nextId++, type, owner: p.id, tile, reload: 0 };
  g.structures.push(s);
  g.structAt.set(tile, s.id);
  if (type === 'rocket' || type === 'battery') g.event('build', `${p.name} built a ${STRUCTURES[type].name.toLowerCase()}`, [p.id], tile);
  return true;
}

/** Number of town pairs linked by rail (towns within range of one of the owner's depots). */
export function railPairs(g: Game, pid: number): number {
  let pairs = 0;
  for (const d of g.structures) {
    if (d.owner !== pid || d.type !== 'depot') continue;
    let n = 0;
    for (const s of g.structures) if (s.owner === pid && s.type === 'town' && g.dist2(s.tile, d.tile) <= DEPOT_RADIUS * DEPOT_RADIUS) n++;
    pairs += (n * (n - 1)) / 2;
  }
  return pairs;
}

// Forts: land near a fort is three times as costly to take.
Game.prototype.fortFactor = function (this: Game, t: number, attacker: number) {
  const o = this.owner[t];
  if (!o) return 1;
  for (const s of this.structures) if (s.type === 'fort' && s.owner === o && s.owner !== attacker && this.dist2(s.tile, t) <= FORT_RADIUS * FORT_RADIUS) return FORT_MULT;
  return 1;
};

Game.systems.push({
  name: 'economy',
  tick(g) {
    const markets = new Uint8Array(g.players.length);
    for (const s of g.structures) if (s.type === 'market' && markets[s.owner] < 255) markets[s.owner]++;
    for (let i = 1; i < g.players.length; i++) {
      const p = g.players[i];
      if (!p.alive || !p.spawned) { p.income = 0; continue; }
      if (g.tick % 10 === 0) p.rail = railPairs(g, i); // part of the saved state, so restored games agree
      p.income = (2 + Math.sqrt(p.tiles) * 1.2 + p.rail * DEPOT_PAIR_INCOME) * goldRate(p.focus);
      p.income *= 1 + MARKET_BONUS * Math.min(BONUS_MAX, markets[i]);
      if (p.kind === 'tribe') p.income *= 0.3;
      p.gold += p.income;
    }
  },
  intent(g, it) {
    if (it.type !== 'build') return undefined;
    return build(g, g.players[it.pid], it.tile, it.what);
  },
});

// ---------- Bot spending ----------
const WANTS: Record<Personality, StructureType[]> = {
  builder: ['town', 'market', 'depot', 'town', 'fort', 'battery'],
  turtle: ['fort', 'town', 'barracks', 'fort', 'battery', 'depot'],
  mariner: ['harbor', 'town', 'market', 'harbor', 'depot', 'battery'],
  raider: ['town', 'barracks', 'town', 'rocket', 'fort', 'depot'],
  opportunist: ['town', 'fort', 'market', 'barracks', 'rocket', 'harbor', 'battery'],
};

/** A random own tile suitable for a building (forts go on the border, harbors on the coast). */
export function siteFor(g: Game, p: Player, type: StructureType): number {
  if (type === 'fort' || type === 'harbor') {
    let k = 0;
    const skip = g.rng.int(Math.max(1, p.border.size));
    for (const t of p.border) {
      if (k++ < skip) continue;
      if (type === 'harbor' ? g.coastal(t) : !g.coastal(t)) if (!buildProblemIgnoringGold(g, p, t, type)) return t;
      if (k > skip + 400) break;
    }
    return -1;
  }
  const cx = p.sumX / p.tiles, cy = p.sumY / p.tiles, r = Math.sqrt(p.tiles) * 0.8 + 3;
  for (let k = 0; k < 40; k++) {
    const x = Math.floor(cx + (g.rng.next() * 2 - 1) * r), y = Math.floor(cy + (g.rng.next() * 2 - 1) * r);
    if (!g.inBounds(x, y)) continue;
    const t = g.idx(x, y);
    if (!buildProblemIgnoringGold(g, p, t, type)) return t;
  }
  return -1;
}
function buildProblemIgnoringGold(g: Game, p: Player, t: number, type: StructureType) {
  const gold = p.gold; p.gold = Infinity;
  const r = buildProblem(g, p, t, type);
  p.gold = gold;
  return r;
}

botHooks.economy = (g, p) => {
  if (!p.personality || p.tiles < 80) return;
  const list = WANTS[p.personality];
  // Walk the wish list in order, skipping things it already has enough of for its size.
  for (const type of list) {
    const have = owned(g, p.id, type);
    const enough = type === 'town' ? Math.floor(p.tiles / 900) + 1 : type === 'fort' ? Math.floor(p.tiles / 1500) + 1 : type === 'harbor' ? 2 : type === 'depot' ? Math.floor(owned(g, p.id, 'town') / 3) : 1;
    if (have >= enough) continue;
    if (type === 'depot' && owned(g, p.id, 'town') < 2) continue;
    if ((type === 'rocket' || type === 'battery') && g.tick < 3000) continue;
    const cost = structureCost(type, have);
    if (p.gold < cost * 1.05) return; // save up for the next thing on the list
    const t = siteFor(g, p, type);
    if (t >= 0) build(g, p, t, type);
    return;
  }
};
