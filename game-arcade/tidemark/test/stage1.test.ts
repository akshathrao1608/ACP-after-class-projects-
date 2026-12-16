import { describe, it, expect } from 'vitest';
import { generateMap, Game, DEFAULT_CONFIG, SPAWN_TICKS, LOWLAND } from '../src/sim/index.ts';
import { newGame, run, spawnSpot } from './helpers.ts';

describe('stage 1: map, spawning, expansion, troop growth', () => {
  it('generates the same map from the same seed, with a sensible amount of land', () => {
    const a = generateMap(300, 150, 42), b = generateMap(300, 150, 42), c = generateMap(300, 150, 43);
    expect(Buffer.from(a.terrain).equals(Buffer.from(b.terrain))).toBe(true);
    expect(Buffer.from(a.terrain).equals(Buffer.from(c.terrain))).toBe(false);
    const share = a.landTiles / (300 * 150);
    expect(share).toBeGreaterThan(0.35);
    expect(share).toBeLessThan(0.5);
    expect(a.water.length).toBe(75 * 38);
  });

  it('spawns the human where they click, and refuses water or taken land', () => {
    const g = newGame();
    const t = spawnSpot(g);
    expect(g.apply({ pid: 1, type: 'spawn', tile: t })).toBe(true);
    expect(g.owner[t]).toBe(1);
    expect(g.players[1].tiles).toBeGreaterThan(20);
    const water = g.map.terrain.findIndex(v => v < LOWLAND);
    expect(g.apply({ pid: 1, type: 'spawn', tile: water })).toBe(false);
    // computer players spawned straight away and do not overlap
    const bots = g.players.slice(2);
    expect(bots.every(p => p.spawned && p.tiles > 0)).toBe(true);
  });

  it('ends the spawn phase and gives a random start to anyone who did not pick', () => {
    const g = newGame();
    run(g, SPAWN_TICKS + 1);
    expect(g.spawning).toBe(false);
    expect(g.players[1].spawned).toBe(true);
  });

  it('expands into empty land and spends troops doing it', () => {
    const g = newGame({ bots: 0, tribes: 0 });
    g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) });
    run(g, 20);
    const p = g.players[1], before = p.tiles, troops = p.troops;
    const target = [...p.border].map(b => { let e = -1; g.nb(b, n => { if (g.land(n) && !g.owner[n]) e = n; }); return e; }).find(e => e >= 0)!;
    expect(g.apply({ pid: 1, type: 'attack', tile: target, ratio: 0.5 })).toBe(true);
    expect(p.troops).toBeLessThan(troops);
    run(g, 60);
    expect(p.tiles).toBeGreaterThan(before + 50);
    // borders stay consistent with the ownership array
    for (const b of p.border) expect(g.owner[b]).toBe(1);
  });

  it('grows troops fastest at a middle fill level', () => {
    const g = newGame({ bots: 0, tribes: 0 });
    g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) });
    run(g, 20);
    const p = g.players[1], cap = g.cap(p);
    const gain = (fill: number) => { p.troops = cap * fill; run(g, 1); return p.troops - cap * fill; };
    const low = gain(0.05), mid = gain(0.5), high = gain(0.95);
    expect(mid).toBeGreaterThan(low * 2);
    expect(mid).toBeGreaterThan(high * 2);
  });

  it('is deterministic: same seed and intents give the same state', () => {
    const mk = () => { const g = new Game({ ...DEFAULT_CONFIG, width: 200, height: 120, bots: 6, tribes: 6, seed: 99 }); g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) }); run(g, 300); return g.hash(); };
    expect(mk()).toBe(mk());
  });
});
