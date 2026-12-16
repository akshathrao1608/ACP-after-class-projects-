import { describe, it, expect } from 'vitest';
import { sanitize, troopRate, goldRate } from '../src/sim/index.ts';
import { newGame, run, spawnSpot } from './helpers.ts';

function started(focus: number) {
  const g = newGame({ bots: 0, tribes: 0 });
  g.apply({ pid: 1, type: 'spawn', tile: spawnSpot(g) });
  run(g, 15);
  const p = g.players[1];
  expect(g.apply({ pid: 1, type: 'focus', value: focus })).toBe(true);
  p.troops = 100; p.gold = 0; // well below the cap, so growth is not capped
  run(g, 50);
  return p;
}

describe('troops or gold focus', () => {
  it('at 50 both rates are normal; the ends trade one for the other', () => {
    expect(troopRate(50)).toBe(1); expect(goldRate(50)).toBe(1);
    expect(troopRate(100)).toBe(1.75); expect(goldRate(100)).toBe(0.25);
    expect(troopRate(0)).toBe(0.25); expect(goldRate(0)).toBe(1.75);
  });

  it('more troop focus grows troops faster and earns less gold', () => {
    const war = started(100), even = started(50), trade = started(0);
    expect(war.troops).toBeGreaterThan(even.troops);
    expect(even.troops).toBeGreaterThan(trade.troops);
    expect(trade.gold).toBeGreaterThan(even.gold);
    expect(even.gold).toBeGreaterThan(war.gold);
    expect(trade.gold / war.gold).toBeCloseTo(7, 0); // 1.75 / 0.25
  });

  it('only whole numbers 0–100 get through from the network; bots lean by personality', () => {
    expect(sanitize({ type: 'focus', value: 70 }, 1, 100, 5)).toEqual({ pid: 1, type: 'focus', value: 70 });
    expect(sanitize({ type: 'focus', value: 101 }, 1, 100, 5)).toBeNull();
    expect(sanitize({ type: 'focus', value: 3.5 }, 1, 100, 5)).toBeNull();
    const g = newGame();
    const raider = g.players.find(p => p && p.personality === 'raider')!, builder = g.players.find(p => p && p.personality === 'builder')!;
    expect(raider.focus).toBeGreaterThan(builder.focus);
  });
});
