import { describe, it, expect } from 'vitest';
import { Game, DEFAULT_CONFIG, ALLIANCE_TICKS, RENEW_WINDOW, REQUEST_TICKS, TRAITOR_TICKS, STRIKES } from '../src/sim/index.ts';
import { run, spawnSpot } from './helpers.ts';

/** Two human nations, A (1) and B (2), each with a patch of land, plus C (3) for a third party. */
function trio() {
  const g = new Game({ ...DEFAULT_CONFIG, width: 300, height: 160, bots: 0, tribes: 0, seed: 11, humans: ['A', 'B', 'C'] });
  const a = spawnSpot(g);
  g.apply({ pid: 1, type: 'spawn', tile: a });
  // B and C: the best free spots far from A
  for (const pid of [2, 3]) {
    let best = -1, bd = -1;
    for (let t = 0; t < g.owner.length; t += 7) if (g.canSpawnAt(t)) { let near = 1e9; for (let q = 1; q < pid; q++) { const P = g.players[q]; if (P.tiles) near = Math.min(near, g.dist2(t, g.idx(Math.round(P.sumX / P.tiles), Math.round(P.sumY / P.tiles)))); } if (near > bd && near < 1e9) { bd = near; best = t; } }
    g.apply({ pid, type: 'spawn', tile: best });
  }
  run(g, 15);
  return g;
}
const A = 1, B = 2, C = 3;

describe('stage 6a: diplomacy', () => {
  it('requests expire; a matching request forms an alliance that blocks attacks', () => {
    const g = trio();
    expect(g.apply({ pid: A, type: 'ally', to: B })).toBe(true);
    expect(g.requests.has('1>2')).toBe(true);
    run(g, REQUEST_TICKS + 1);
    expect(g.requests.size).toBe(0);
    g.apply({ pid: A, type: 'ally', to: B });
    expect(g.apply({ pid: B, type: 'ally', to: A })).toBe(true);
    expect(g.allied(A, B)).toBe(true);
    const bTile = [...g.players[B].border][0];
    expect(g.startAttack(A, bTile, 1000)).toBe(false);
  });

  it('alliances expire unless both sides renew in the last window', () => {
    const g = trio();
    g.apply({ pid: A, type: 'ally', to: B }); g.apply({ pid: B, type: 'ally', to: A });
    expect(g.apply({ pid: A, type: 'renew', to: B })).toBe(false); // too early
    run(g, ALLIANCE_TICKS - RENEW_WINDOW + 5);
    expect(g.apply({ pid: A, type: 'renew', to: B })).toBe(true);
    expect(g.apply({ pid: B, type: 'renew', to: A })).toBe(true);
    run(g, RENEW_WINDOW + 10);
    expect(g.allied(A, B)).toBe(true); // renewed
    run(g, ALLIANCE_TICKS);
    expect(g.allied(A, B)).toBe(false); // nobody renewed this time
  });

  it('betrayal ends the alliance and marks the traitor: slower growth, cheaper to attack, no new alliances', () => {
    const g = trio();
    g.apply({ pid: A, type: 'ally', to: B }); g.apply({ pid: B, type: 'ally', to: A });
    const t = [...g.players[A].border][0];
    const before = g.tileCost(g.players[C], t);
    expect(g.apply({ pid: A, type: 'breakAlly', to: B })).toBe(true);
    expect(g.allied(A, B)).toBe(false);
    expect(g.players[A].traitorUntil).toBe(g.tick + TRAITOR_TICKS);
    expect(g.tileCost(g.players[C], t)).toBeCloseTo(before * 0.8, 5);
    expect(g.apply({ pid: A, type: 'ally', to: C })).toBe(false);
  });

  it('donations only go to allies; embargoes toggle; chat is broadcast to both', () => {
    const g = trio();
    const a = g.players[A], b = g.players[B];
    a.gold = 1000; a.troops = 5000;
    expect(g.apply({ pid: A, type: 'donate', to: B, troops: 1000, gold: 0 })).toBe(false);
    g.apply({ pid: A, type: 'ally', to: B }); g.apply({ pid: B, type: 'ally', to: A });
    const bt = b.troops;
    expect(g.apply({ pid: A, type: 'donate', to: B, troops: 1000, gold: 400 })).toBe(true);
    expect(b.troops).toBe(bt + 1000); expect(a.gold).toBe(600);
    expect(g.apply({ pid: A, type: 'embargo', to: C, on: true })).toBe(true);
    expect(a.embargo).toEqual([C]);
    expect(g.apply({ pid: A, type: 'embargo', to: C, on: false })).toBe(true);
    expect(a.embargo).toEqual([]);
    g.events = [];
    expect(g.apply({ pid: A, type: 'chat', to: C, msg: 0 })).toBe(true);
    expect(g.events[0].kind).toBe('chat');
    expect(g.events[0].players).toEqual([A, C]);
  });

  it('bots answer requests and make alliances among themselves', () => {
    const g = new Game({ ...DEFAULT_CONFIG, width: 300, height: 160, bots: 14, tribes: 0, seed: 3, humans: ['A'] });
    g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) });
    let formed = 0;
    for (let i = 0; i < 3000; i++) { g.step([]); formed += g.events.filter(e => e.kind === 'ally' && !e.players.includes(1)).length; }
    expect(formed).toBeGreaterThan(0);
  });
});

describe('stage 6b: long-range strikes', () => {
  function armed() {
    const g = trio();
    const a = g.players[A];
    // grow A a bit and give it a rocket site
    for (let k = 0; k < 4; k++) { let e = -1; for (const t of a.border) g.nb(t, n => { if (g.land(n) && !g.owner[n]) e = n; }); if (e >= 0) { a.troops = 30_000; g.apply({ pid: A, type: 'attack', tile: e, ratio: 0.6 }); } run(g, 40); }
    a.gold = 1e8;
    let site = -1; for (let t = 0; t < g.owner.length; t++) if (g.owner[t] === A && !a.border.has(t)) { site = t; break; }
    expect(g.apply({ pid: A, type: 'build', tile: site, what: 'rocket' })).toBe(true);
    const b = g.players[B];
    const target = g.idx(Math.round(b.sumX / b.tiles), Math.round(b.sumY / b.tiles));
    return { g, a, b, target };
  }

  it('needs a rocket site and gold', () => {
    const g = trio();
    const b = g.players[B];
    g.players[A].gold = 1e8;
    expect(g.apply({ pid: A, type: 'strike', tile: [...b.border][0], kind: 'shell' })).toBe(false);
  });

  it('a strike flies, then clears land in its radius, wrecks buildings and kills troops', () => {
    const { g, a, b, target } = armed();
    b.gold = 1e6;
    let town = -1; for (let t = 0; t < g.owner.length; t++) if (g.owner[t] === B && g.dist2(t, target) < 9 && !b.border.has(t)) { town = t; break; }
    g.apply({ pid: B, type: 'build', tile: town, what: 'town' });
    const gold = a.gold, tiles = b.tiles, troops = b.troops;
    expect(g.apply({ pid: A, type: 'strike', tile: target, kind: 'shell' })).toBe(true);
    expect(a.gold).toBe(gold - STRIKES.shell.cost);
    expect(g.strikes).toHaveLength(1);
    const dur = g.strikes[0].dur;
    const seen: string[] = [];
    for (let i = 0; i <= dur; i++) { g.step([]); seen.push(...g.events.map(e => e.kind)); }
    expect(g.strikes).toHaveLength(0);
    expect(g.owner[target]).toBe(0);
    expect(b.tiles).toBeLessThan(tiles);
    expect(b.troops).toBeLessThan(troops);
    expect(g.structures.some(s => s.tile === town)).toBe(false);
    expect(seen).toContain('impact');
  });

  it('interceptor batteries can shoot strikes down', () => {
    let downs = 0;
    for (let trial = 0; trial < 6; trial++) {
      const { g, b, target } = armed();
      b.gold = 1e6;
      let spot = -1; for (let t = 0; t < g.owner.length; t++) if (g.owner[t] === B && !b.border.has(t) && g.dist2(t, target) < 400 && !g.structAt.has(t)) { spot = t; break; }
      expect(g.apply({ pid: B, type: 'build', tile: spot, what: 'battery' })).toBe(true);
      g.rng.s = 1000 + trial;
      g.apply({ pid: A, type: 'strike', tile: target, kind: 'shell' });
      let hit = false;
      for (let i = 0; i < 80; i++) { g.step([]); if (g.events.some(e => e.kind === 'intercept')) hit = true; }
      if (hit) downs++;
    }
    expect(downs).toBeGreaterThanOrEqual(3);
  });
});
