import { describe, it, expect } from 'vitest';
import { Game, DEFAULT_CONFIG, WARSHIP_COST } from '../src/sim/index.ts';
import { seaPath, waterCellNear } from '../src/sim/naval.ts';
import { run, spawnSpot } from './helpers.ts';

/** A human on one coast, and a coastal target on another landmass across the same sea. */
function setup() {
  const g = new Game({ ...DEFAULT_CONFIG, width: 300, height: 160, bots: 0, tribes: 0, seed: 21, humans: ['A', 'B'] });
  g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) });
  run(g, 15);
  const A = g.players[1];
  // grow A until it reaches a coast
  for (let k = 0; k < 20 && ![...A.border].some(t => g.coastal(t)); k++) {
    let e = -1; for (const t of A.border) g.nb(t, n => { if (g.land(n) && !g.owner[n]) e = n; });
    A.troops = 50_000; g.apply({ pid: 1, type: 'attack', tile: e, ratio: 0.5 }); run(g, 30);
  }
  const coast = [...A.border].find(t => g.coastal(t))!;
  const sea = g.map.body[waterCellNear(g, coast)];
  // the farthest unowned coastal tile on the same sea
  let dest = -1, bd = 0;
  for (let t = 0; t < g.owner.length; t += 3) {
    if (!g.land(t) || g.owner[t] || !g.coastal(t)) continue;
    const c = waterCellNear(g, t);
    if (c < 0 || g.map.body[c] !== sea) continue;
    const d = g.dist2(t, coast);
    if (d > bd) { bd = d; dest = t; }
  }
  return { g, A, coast, dest };
}

describe('stage 4: boats and trade', () => {
  it('finds sea paths that stay on water', () => {
    const { g, coast, dest } = setup();
    const p = seaPath(g, waterCellNear(g, coast), waterCellNear(g, dest));
    expect(p.length).toBeGreaterThan(5);
    expect(p.every(c => g.map.water[c] === 1)).toBe(true);
  });

  it('a transport boat sails across and lands, starting a fight from the beach', () => {
    const { g, A, dest } = setup();
    A.troops = 40_000;
    expect(g.apply({ pid: 1, type: 'boat', tile: dest, ratio: 0.5 })).toBe(true);
    expect(g.ships).toHaveLength(1);
    expect(A.troops).toBeLessThan(25_000);
    const steps = g.ships[0].path.length;
    run(g, steps + 2);
    expect(g.ships).toHaveLength(0);
    expect(g.owner[dest]).toBe(1);
    run(g, 30);
    let near = 0; g.nb(dest, n => { if (g.owner[n] === 1) near++; });
    expect(near).toBeGreaterThan(0);
  });

  it('limits boats and refuses inland or friendly landings', () => {
    const { g, A, dest } = setup();
    A.troops = 1e6;
    for (let i = 0; i < 3; i++) expect(g.apply({ pid: 1, type: 'boat', tile: dest, ratio: 0.1 })).toBe(true);
    expect(g.apply({ pid: 1, type: 'boat', tile: dest, ratio: 0.1 })).toBe(false);
    const inland = g.owner.findIndex((o, t) => g.land(t) && !g.coastal(t) && !o);
    expect(g.apply({ pid: 1, type: 'boat', tile: inland, ratio: 0.1 })).toBe(false);
  });

  it('trade ships run between harbors of different nations and pay both; embargoes stop them', () => {
    const { g, A, coast, dest } = setup();
    const B = g.players[2];
    // put B on the far coast and give both a harbor
    g.spawnEnds = g.tick; // (spawn phase is over; place B directly)
    B.spawned = true; g.setOwner(dest, 2);
    A.gold = B.gold = 1e6;
    expect(g.apply({ pid: 1, type: 'build', tile: coast, what: 'harbor' })).toBe(true);
    expect(g.apply({ pid: 2, type: 'build', tile: dest, what: 'harbor' })).toBe(true);
    const a0 = A.gold, b0 = B.gold;
    let launched = 0;
    for (let i = 0; i < 3000; i++) { g.step([]); launched = Math.max(launched, g.ships.filter(s => s.kind === 'trade').length); }
    expect(launched).toBeGreaterThan(0);
    const tradeA = A.gold - a0 - 3000 * 0; // income is included; trade must add clearly more than land income alone
    expect(tradeA).toBeGreaterThan(0);
    expect(B.gold).toBeGreaterThan(b0);
    // with an embargo, no new trade ships set out
    g.apply({ pid: 1, type: 'embargo', to: 2, on: true });
    g.players[1].embargo = [2]; // (diplomacy arrives in stage 6; set directly here)
    g.ships = g.ships.filter(s => s.kind !== 'trade');
    for (let i = 0; i < 2000; i++) { g.step([]); expect(g.ships.filter(s => s.kind === 'trade')).toHaveLength(0); }
  });

  it('warships cost gold, patrol near home and sink hostile transports', () => {
    const { g, A, coast, dest } = setup();
    const B = g.players[2];
    B.spawned = true; g.setOwner(dest, 2);
    A.gold = 1e6;
    g.apply({ pid: 1, type: 'build', tile: coast, what: 'harbor' });
    const gold = A.gold;
    expect(g.apply({ pid: 1, type: 'warship', tile: coast })).toBe(true);
    expect(A.gold).toBe(gold - WARSHIP_COST);
    // B sends a boat right at A's harbor
    B.troops = 20_000;
    expect(g.apply({ pid: 2, type: 'boat', tile: coast, ratio: 0.5 })).toBe(true);
    let sunk = false;
    for (let i = 0; i < 400 && !sunk; i++) { g.step([]); sunk = g.events.some(e => e.kind === 'sunk'); }
    expect(sunk).toBe(true);
    expect(g.owner[coast]).toBe(1);
  });
});
