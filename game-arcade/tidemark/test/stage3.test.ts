import { describe, it, expect } from 'vitest';
import { structureCost, TOWN_CAP, FORT_MULT } from '../src/sim/index.ts';
import { railPairs } from '../src/sim/economy.ts';
import { newGame, run, spawnSpot } from './helpers.ts';

function started() {
  const g = newGame({ bots: 0, tribes: 0 });
  g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) });
  run(g, 15);
  // give the player a decent patch of land
  const p = g.players[1];
  for (let k = 0; k < 6; k++) { let e = -1; for (const t of p.border) g.nb(t, n => { if (g.land(n) && !g.owner[n]) e = n; }); if (e >= 0) g.apply({ pid: 1, type: 'attack', tile: e, ratio: 0.8 }); run(g, 40); }
  return g;
}
const interior = (g: ReturnType<typeof started>, skip = 0) => {
  const p = g.players[1];
  let k = 0;
  for (let t = 0; t < g.owner.length; t++) if (g.owner[t] === 1 && !p.border.has(t) && !g.structAt.has(t) && g.structures.every(s => g.dist2(s.tile, t) >= 36) && k++ >= skip) return t;
  return -1;
};

describe('stage 3: gold and structures', () => {
  it('earns gold every tick, more with more land', () => {
    const g = started(), p = g.players[1];
    const before = p.gold;
    run(g, 10);
    expect(p.gold).toBeGreaterThan(before);
    expect(p.income).toBeGreaterThan(2);
  });

  it('builds a town for gold: the cap rises and the next town costs more', () => {
    const g = started(), p = g.players[1];
    p.gold = 1_000_000;
    const cap = g.cap(p), t = interior(g);
    expect(g.apply({ pid: 1, type: 'build', tile: t, what: 'town' })).toBe(true);
    expect(p.gold).toBe(1_000_000 - structureCost('town', 0));
    expect(g.cap(p)).toBe(cap + TOWN_CAP);
    expect(structureCost('town', 1)).toBe(structureCost('town', 0) * 2);
    // same tile again, or right next to it: refused
    expect(g.apply({ pid: 1, type: 'build', tile: t, what: 'town' })).toBe(false);
    expect(g.apply({ pid: 1, type: 'build', tile: t + 1, what: 'fort' })).toBe(false);
  });

  it('refuses buildings you cannot afford, on land you do not own, and harbors inland', () => {
    const g = started(), p = g.players[1];
    p.gold = 10;
    const t = interior(g);
    expect(g.apply({ pid: 1, type: 'build', tile: t, what: 'town' })).toBe(false);
    p.gold = 1e7;
    const free = g.owner.findIndex((o, i) => !o && g.land(i));
    expect(g.apply({ pid: 1, type: 'build', tile: free, what: 'town' })).toBe(false);
    expect(g.apply({ pid: 1, type: 'build', tile: t, what: 'harbor' })).toBe(false);
  });

  it('forts make nearby land three times as costly to take', () => {
    const g = started(), p = g.players[1];
    const q = g.addPlayer('Raider', 'bot', 'raider', 10); // a stand-in attacker
    q.alive = true; q.spawned = true;
    const t = interior(g);
    const plain = g.tileCost(q, t);
    p.gold = 1e7;
    g.apply({ pid: 1, type: 'build', tile: t, what: 'fort' });
    expect(g.tileCost(q, t)).toBeCloseTo(plain * FORT_MULT, 5);
  });

  it('rail depots link towns and pay income for each pair', () => {
    const g = started(), p = g.players[1];
    p.gold = 1e8;
    const spots: number[] = [];
    for (let k = 0; spots.length < 4 && k < 4000; k += 1) { const t = interior(g, k * 13); if (t >= 0 && spots.every(s => g.dist2(s, t) >= 36)) spots.push(t); }
    expect(spots.length).toBe(4);
    for (const t of spots.slice(0, 3)) expect(g.apply({ pid: 1, type: 'build', tile: t, what: 'town' })).toBe(true);
    expect(railPairs(g, 1)).toBe(0);
    expect(g.apply({ pid: 1, type: 'build', tile: spots[3], what: 'depot' })).toBe(true);
    expect(railPairs(g, 1)).toBe(3);
    run(g, 11);
    expect(p.income).toBeGreaterThan(2 + Math.sqrt(p.tiles) * 1.2 + 10);
  });

  it('captured land carries its buildings over to the new owner', () => {
    const g = started(), p = g.players[1];
    p.gold = 1e7;
    const t = interior(g);
    g.apply({ pid: 1, type: 'build', tile: t, what: 'town' });
    const q = g.addPlayer('Other', 'bot', 'raider', 10);
    g.setOwner(t, q.id);
    expect(g.structures.find(s => s.tile === t)?.owner).toBe(q.id);
  });

  it('bots spend their gold on buildings', () => {
    const g = newGame({ width: 300, height: 160, bots: 8, tribes: 4, seed: 5 });
    run(g, 3000);
    expect(g.structures.filter(s => g.players[s.owner].kind === 'bot').length).toBeGreaterThan(4);
  });
});
