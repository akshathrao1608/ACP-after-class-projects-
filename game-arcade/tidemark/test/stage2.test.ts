import { describe, it, expect } from 'vitest';
import { Game, DEFAULT_CONFIG } from '../src/sim/index.ts';
import { newGame, run, spawnSpot } from './helpers.ts';

/** Two humans side by side on the same land, already touching. */
function duel() {
  const g = new Game({ ...DEFAULT_CONFIG, width: 240, height: 140, bots: 0, tribes: 0, seed: 7, humans: ['A', 'B'] });
  const a = spawnSpot(g);
  g.apply({ pid: 1, type: 'spawn', tile: a });
  // B starts a little to the east of A, on land
  let b = -1;
  for (let dx = 13; dx < 40 && b < 0; dx++) { const t = a + dx; if (g.canSpawnAt(t)) b = t; }
  if (b < 0) throw new Error('no room for B');
  g.apply({ pid: 2, type: 'spawn', tile: b });
  run(g, 15);
  // both expand into empty land until they touch
  for (let k = 0; k < 40; k++) {
    const touching = [...g.players[1].border].some(t => { let x = false; g.nb(t, n => { if (g.owner[n] === 2) x = true; }); return x; });
    if (touching) break;
    for (const pid of [1, 2]) {
      const p = g.players[pid];
      let e = -1; for (const t of p.border) g.nb(t, n => { if (g.land(n) && !g.owner[n]) e = n; });
      if (e >= 0) g.apply({ pid, type: 'attack', tile: e, ratio: 0.5 });
    }
    run(g, 20);
  }
  return g;
}

describe('stage 2: bots, combat, win condition', () => {
  it('a stronger attacker takes land from a defender, tile by tile', () => {
    const g = duel();
    const A = g.players[1], B = g.players[2];
    let contact = -1;
    for (const t of A.border) g.nb(t, n => { if (g.owner[n] === 2) contact = n; });
    expect(contact).toBeGreaterThanOrEqual(0);
    A.troops = 60_000; B.troops = 2_000;
    const bTiles = B.tiles, aTiles = A.tiles;
    expect(g.apply({ pid: 1, type: 'attack', tile: contact, ratio: 0.9 })).toBe(true);
    run(g, 5);
    const mid = B.tiles;
    expect(mid).toBeLessThan(bTiles);
    expect(mid).toBeGreaterThan(0); // not instant: it moves along the border
    run(g, 200);
    expect(B.tiles).toBeLessThan(mid);
    expect(A.tiles).toBeGreaterThan(aTiles);
  });

  it('a weak attack stalls and the troops are spent', () => {
    const g = duel();
    const A = g.players[1], B = g.players[2];
    let contact = -1;
    for (const t of A.border) g.nb(t, n => { if (g.owner[n] === 2) contact = n; });
    A.troops = 300; B.troops = 40_000;
    const bTiles = B.tiles;
    g.apply({ pid: 1, type: 'attack', tile: contact, ratio: 1 });
    run(g, 50);
    expect(B.tiles).toBeGreaterThan(bTiles - 15);
    expect(g.attacks.filter(a => a.attacker === 1)).toHaveLength(0);
  });

  it('attacks can be called back and the troops come home', () => {
    const g = duel();
    const A = g.players[1];
    let e = -1; for (const t of A.border) g.nb(t, n => { if (g.land(n) && !g.owner[n]) e = n; });
    if (e < 0) for (const t of A.border) g.nb(t, n => { if (g.owner[n] === 2) e = n; });
    A.troops = 10_000;
    g.apply({ pid: 1, type: 'attack', tile: e, ratio: 0.5 });
    const at = g.attacks.find(a => a.attacker === 1)!;
    const before = A.troops;
    expect(g.apply({ pid: 1, type: 'cancel', attack: at.id })).toBe(true);
    expect(A.troops).toBeGreaterThan(before + 4000);
  });

  it('bots expand and fight; tribes stay small and never attack anyone', () => {
    const g = newGame({ width: 300, height: 160, bots: 8, tribes: 8, seed: 3 });
    g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) });
    let tribeAttacks = 0;
    for (let i = 0; i < 1500; i++) {
      g.step([]);
      for (const a of g.attacks) if (g.players[a.attacker].kind === 'tribe' && a.target !== 0) tribeAttacks++;
    }
    const bots = g.players.filter(p => p && p.kind === 'bot');
    expect(Math.max(...bots.map(b => b.tiles))).toBeGreaterThan(600);
    expect(tribeAttacks).toBe(0);
    for (const t of g.players.filter(p => p && p.kind === 'tribe')) expect(t.tiles).toBeLessThan(t.tribeLimit + 200);
    // some bot attacked another player at some point (land changed hands between nations)
    const attackedPlayers = bots.some(b => b.tiles > 0) && g.players.some(p => p && p.kind !== 'human' && !p.alive || g.attacks.some(a => a.target !== 0));
    expect(attackedPlayers).toBe(true);
  });

  it('declares a winner once a nation holds the target share of land', () => {
    const g = newGame({ winPct: 0.2 });
    run(g, 130);
    expect(g.winner).toBe(0);
    const p = g.players[2];
    let need = Math.ceil(g.map.landTiles * 0.2) - p.tiles;
    for (let t = 0; t < g.owner.length && need > 0; t++) if (g.land(t) && !g.owner[t]) { g.setOwner(t, 2); need--; }
    g.step([]);
    expect(g.winner).toBe(2);
    expect(g.events.some(e => e.kind === 'win')).toBe(true);
    // once won, nothing else is accepted
    expect(g.apply({ pid: 1, type: 'attack', tile: 0, ratio: 1 })).toBe(false);
  });

  it('a full bot game on a small chart ends with a winner', () => {
    const g = new Game({ ...DEFAULT_CONFIG, width: 180, height: 100, bots: 4, tribes: 2, seed: 11, winPct: 0.4, difficulty: 'hard' });
    let i = 0;
    while (!g.winner && i++ < 12000) g.step([]);
    expect(g.winner).toBeGreaterThan(1);
    expect(g.players[g.winner].kind).toBe('bot');
  });
});
