import { describe, it, expect } from 'vitest';
import { snapshot, restore } from '../src/sim/index.ts';
import { newGame, run, spawnSpot } from './helpers.ts';

describe('snapshots', () => {
  it('a restored game is identical and stays in lockstep with the original', () => {
    const g = newGame({ width: 260, height: 150, bots: 8, tribes: 6, seed: 4 });
    g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) });
    run(g, 1700);
    const snap = JSON.parse(JSON.stringify(snapshot(g)));
    const h = restore(snap, g.map);
    expect(h.hash()).toBe(g.hash());
    expect([...h.players[3].border].sort()).toEqual([...g.players[3].border].sort());
    run(g, 400); run(h, 400);
    expect(h.hash()).toBe(g.hash());
    expect(h.structures.length).toBe(g.structures.length);
  });
});
