// Whole-game snapshots, used when a player reconnects mid-game (and in tests).
// The map is not included: it is regenerated from the seed. Ownership is run-length encoded.
import { Game, type Player, type Attack } from './game.ts';
import type { GameConfig } from './constants.ts';

export interface Snapshot {
  v: 1;
  cfg: GameConfig;
  tick: number; rng: number; nextId: number; winner: number; spawnEnds: number;
  owner: number[]; // [value, run length, value, run length, …]
  players: (Omit<Player, 'border' | 'sumX' | 'sumY' | 'tiles'> & { borderList: number[] })[];
  attacks: Omit<Attack, 'candSet'>[];
  structures: Game['structures'];
  ships: Game['ships'];
  strikes: Game['strikes'];
  alliances: [string, number][];
  requests: [string, number][];
  renewals: string[];
}

export function snapshot(g: Game): Snapshot {
  const runs: number[] = [];
  let cur = g.owner[0], n = 0;
  for (let t = 0; t < g.owner.length; t++) { if (g.owner[t] === cur) n++; else { runs.push(cur, n); cur = g.owner[t]; n = 1; } }
  runs.push(cur, n);
  return {
    v: 1, cfg: g.cfg, tick: g.tick, rng: g.rng.s, nextId: g.nextId, winner: g.winner, spawnEnds: g.spawnEnds,
    owner: runs,
    // Border order is kept: bots read border tiles in set order, so it is part of the deterministic state.
    players: g.players.slice(1).map(({ border, sumX: _x, sumY: _y, tiles: _t, ...rest }) => ({ ...rest, embargo: [...rest.embargo], borderList: [...border] })),
    attacks: g.attacks.map(({ candSet: _c, ...a }) => ({ ...a, cand: [...a.cand] })),
    structures: g.structures.map(s => ({ ...s })),
    ships: g.ships.map(s => ({ ...s, path: [...s.path] })),
    strikes: g.strikes.map(s => ({ ...s })),
    alliances: [...g.alliances], requests: [...g.requests], renewals: [...g.renewals],
  };
}

export function restore(s: Snapshot, map?: Game['map']): Game {
  const g = new Game(s.cfg, map);
  // Undo what the constructor did (computer spawns) and load the snapshot instead.
  g.owner.fill(0);
  g.players = [g.players[0]];
  for (const { borderList, ...p } of s.players) g.players.push({ ...p, embargo: [...p.embargo], border: new Set(borderList), sumX: 0, sumY: 0, tiles: 0 });
  let t = 0;
  for (let i = 0; i < s.owner.length; i += 2) { g.owner.fill(s.owner[i], t, t + s.owner[i + 1]); t += s.owner[i + 1]; }
  for (let k = 0; k < g.owner.length; k++) {
    const o = g.owner[k];
    if (!o) continue;
    const p = g.players[o];
    p.tiles++; p.sumX += k % g.W; p.sumY += (k / g.W) | 0;
  }
  g.tick = s.tick; g.rng.s = s.rng; g.nextId = s.nextId; g.winner = s.winner; g.spawnEnds = s.spawnEnds;
  g.attacks = s.attacks.map(a => ({ ...a, cand: [...a.cand], candSet: new Set(a.cand) }));
  g.structures = s.structures.map(q => ({ ...q }));
  g.structAt = new Map(g.structures.map(q => [q.tile, q.id]));
  g.ships = s.ships.map(q => ({ ...q, path: [...q.path] }));
  g.strikes = s.strikes.map(q => ({ ...q }));
  g.alliances = new Map(s.alliances); g.requests = new Map(s.requests); g.renewals = new Set(s.renewals);
  return g;
}
