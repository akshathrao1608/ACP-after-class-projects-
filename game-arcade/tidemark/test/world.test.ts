import { describe, it, expect } from 'vitest';
import { Game, DEFAULT_CONFIG, snapshot, restore } from '../src/sim/index.ts';
import { lonLatToTile } from '../src/sim/mapgen.ts';
import { WORLD } from '../src/sim/world.ts';

describe('the World chart (real continents)', () => {
  const cfg = { ...DEFAULT_CONFIG, map: 'world' as const, width: 800, height: 400, bots: 12, tribes: 6, seed: 3, humans: ['You'] };

  it('puts land where the continents are and sea where the oceans are', () => {
    const g = new Game(cfg);
    const at = (lon: number, lat: number) => { const [x, y] = lonLatToTile(lon, lat, g.W, g.H); return g.idx(Math.floor(x), Math.floor(y)); };
    for (const [lon, lat] of [[20, 0], [-100, 45], [-60, -10], [100, 60], [134, -25], [-40, 72]]) expect(g.land(at(lon, lat))).toBe(true); // Africa, N. America, S. America, Siberia, Australia, Greenland
    for (const [lon, lat] of [[-30, 30], [-140, 0], [80, -20], [160, 30], [51, 42]]) expect(g.land(at(lon, lat))).toBe(false); // Atlantic, Pacific, Indian Ocean, Pacific, Caspian
    expect(g.map.landTiles / (g.W * g.H)).toBeGreaterThan(0.25);
    expect(g.map.landTiles / (g.W * g.H)).toBeLessThan(0.36);
  });

  it('names bots after real nations and starts them near their capitals', () => {
    const g = new Game(cfg);
    for (let i = 0; i < 12; i++) {
      const p = g.players[2 + i], [name, lon, lat] = WORLD.nations[i];
      expect(p.name).toBe(name);
      const [x, y] = lonLatToTile(lon, lat, g.W, g.H);
      const d = Math.hypot(p.sumX / p.tiles - x, p.sumY / p.tiles - y);
      expect(d).toBeLessThan(40);
    }
  });

  it('is the same map on every run, and snapshots restore it', () => {
    const a = new Game(cfg), b = new Game(cfg);
    expect(a.hash()).toBe(b.hash());
    expect(Buffer.from(a.map.terrain).equals(Buffer.from(b.map.terrain))).toBe(true);
    for (let i = 0; i < 300; i++) a.step([]);
    const c = restore(JSON.parse(JSON.stringify(snapshot(a))));
    expect(c.hash()).toBe(a.hash());
    for (let i = 0; i < 200; i++) { a.step([]); c.step([]); }
    expect(c.hash()).toBe(a.hash());
  });
});
