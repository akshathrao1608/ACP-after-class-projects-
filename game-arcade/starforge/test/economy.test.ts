import { describe, it, expect } from 'vitest';
import { GENERATORS } from '../src/config/generators.ts';
import { UPGRADES } from '../src/config/upgrades.ts';
import { ACHIEVEMENTS } from '../src/config/achievements.ts';
import { SKILLS, CORE_SCALE, LEECH } from '../src/config/depth.ts';
import { newState, STEP } from '../src/core/state.ts';
import { rates, genPrice, bulkPrice, maxAffordable, sellValue, availableUpgrades, mods } from '../src/core/economy.ts';
import {
  step, advance, click, buy, sell, buyUpgrade, catchComet, spawnComet, checkAchievements, collapse, coresOnCollapse,
  buySkill, supernova, singularitiesOnSupernova, applyOffline, popLeech, plant, harvest, marketBuy, marketSell, castFlare,
  canOwnType, gardenOpen, maxMana,
} from '../src/core/game.ts';
import { migrate, exportCode, importCode, serialize } from '../src/core/save.ts';
import { fmt, fmtTime } from '../src/core/num.ts';

const fresh = () => newState(42, 0);
/** A state with every achievement already unlocked, so production stays constant over time. */
const steady = () => { const s = fresh(); for (const a of ACHIEVEMENTS) s.ach[a.id] = 1; return s; };
const ALL = 1 + ACHIEVEMENTS.length / 100;

describe('stage 1: clicking, generators, saving', () => {
  it('has 15 generators, from Spark Collector to Reality Loom', () => {
    expect(GENERATORS).toHaveLength(15);
    expect(GENERATORS[0].name).toBe('Spark Collector');
    expect(GENERATORS[14].name).toBe('Reality Loom');
  });

  it('prices follow base × 1.14^owned, bulk is the sum of singles, max buys what fits', () => {
    const s = fresh();
    expect(genPrice(s, 0)).toBe(15);
    s.gens[0] = 10;
    expect(genPrice(s, 0)).toBe(Math.ceil(15 * 1.14 ** 10));
    let sum = 0; for (let k = 0; k < 10; k++) sum += 15 * 1.14 ** (10 + k);
    expect(bulkPrice(s, 0, 10)).toBe(Math.ceil(sum));
    s.dust = 1000;
    const n = maxAffordable(s, 0);
    expect(bulkPrice(s, 0, n)).toBeLessThanOrEqual(1000);
    expect(bulkPrice(s, 0, n + 1)).toBeGreaterThan(1000);
    expect(buy(s, 0, 'max')).toBe(n);
    expect(s.gens[0]).toBe(10 + n);
  });

  it('selling refunds half of what the last ones cost', () => {
    const s = fresh();
    s.dust = 1e6; buy(s, 1, 10);
    const before = s.dust, lastPrice = 100 * 1.14 ** 9;
    expect(sellValue(s, 1, 1)).toBe(Math.floor(lastPrice * 0.75));
    sell(s, 1, 1);
    expect(s.dust - before).toBe(Math.floor(lastPrice * 0.75));
    expect(s.gens[1]).toBe(9);
  });

  it('production is base rate × owned; a click gives 1 to start', () => {
    const s = fresh();
    s.gens[0] = 10; s.gens[1] = 2;
    expect(rates(s).dps).toBeCloseTo(10 * 0.1 + 2 * 1);
    expect(click(s)).toBe(1);
    expect(s.dust).toBe(1);
  });

  it('the fixed step is exact: 1000 steps of 0.1 s earn what 100 s should', () => {
    const s = steady(); s.gens[2] = 3; s.cometNext = 1e9;
    advance(s, 100);
    expect(s.dust / (3 * 8 * 100 * ALL)).toBeCloseTo(1, 9);
    expect(s.t).toBeCloseTo(100, 9);
  });

  it('a long background gap catches up in coarse steps with the same total', () => {
    const s = steady(); s.gens[3] = 5; s.cometNext = 1e12;
    advance(s, 10 * 3600);
    expect(s.dust / (5 * 47 * 36000 * ALL)).toBeCloseTo(1, 9);
  });

  it('saves round-trip, old saves migrate, codes export and import, junk is refused', () => {
    const s = fresh(); s.gens[4] = 7; s.dust = 123.5; s.upg.g0t0 = 1;
    expect(migrate(JSON.parse(serialize(s)))).toEqual(s);
    const v1 = { v: 1, dust: 50, total: 900, clicks: 12, gens: [3, 1], t: 60, savedAt: 1 };
    const m = migrate(v1);
    expect(m.v).toBe(3); expect(m.runEarned).toBe(900); expect(m.allEarned).toBe(900);
    expect(m.gens).toHaveLength(15); expect(m.gens[0]).toBe(3); expect(m.cores).toBe(0); expect(m.upg).toEqual({});
    expect(importCode(exportCode(s))).toEqual(s);
    expect(() => importCode('hello')).toThrow();
    expect(() => migrate({ v: 99, gens: [] })).toThrow(/newer/);
  });

  it('offline progress pays half rate, capped at 8 hours', () => {
    const s = fresh(); s.gens[1] = 10; // 10/s
    s.savedAt = 0;
    const r = applyOffline(s, 3600 * 1000);
    expect(r.seconds).toBe(3600); expect(r.earned).toBeCloseTo(10 * 3600 * 0.75);
    const s2 = fresh(); s2.gens[1] = 10; s2.savedAt = 0;
    expect(applyOffline(s2, 48 * 3600 * 1000).seconds).toBe(12 * 3600);
  });

  it('formats big numbers readably', () => {
    expect(fmt(999)).toBe('999'); expect(fmt(1234567)).toBe('1.23M'); expect(fmt(4.56e15)).toBe('4.56 Qa');
    expect(fmt(1e33)).toBe('1.00 Dc'); expect(fmt(2e45, 'sci')).toBe('2.00e45'); expect(fmt(1.5e9, 'long')).toBe('1.50 billion');
    expect(fmtTime(3725)).toBe('1h 02m');
    expect(fmt(999_999_000_000)).toBe('1.00T'); expect(fmt(999_960)).toBe('999,960'); expect(fmt(9.9996e5, 'sci')).toBe('1.00e6');
  });
});

describe('stage 2: upgrades and achievements', () => {
  it('has over 200 upgrades and 150 achievements, with unique ids', () => {
    expect(UPGRADES.length).toBeGreaterThanOrEqual(200);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(150);
    expect(new Set(UPGRADES.map(u => u.id)).size).toBe(UPGRADES.length);
    expect(new Set(ACHIEVEMENTS.map(a => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('generator upgrades double output; spark upgrades double clicks too', () => {
    const s = fresh(); s.gens[0] = 1; s.dust = 1000;
    expect(availableUpgrades(s).map(u => u.id)).toContain('g0t0');
    expect(buyUpgrade(s, 'g0t0')).toBe(true);
    expect(rates(s).dps).toBeCloseTo(0.2);
    expect(rates(s).click).toBe(2);
    expect(buyUpgrade(s, 'g0t0')).toBe(false); // already bought
  });

  it('synergies add per partner owned', () => {
    const s = fresh(); s.gens[0] = 15; s.gens[4] = 15; s.upg.syn0_4 = 1;
    const r = rates(s);
    expect(r.perGen[4]).toBeCloseTo(260 * 15 * (1 + 0.05 * 15));
    expect(r.perGen[0]).toBeCloseTo(0.1 * 15 * (1 + 0.001 * 15));
  });

  it('click upgrades make clicks scale with production', () => {
    const s = fresh(); s.gens[5] = 10; s.upg.click4 = 1; s.upg.click5 = 1;
    expect(rates(s).click).toBeCloseTo(1 + 0.02 * 14000);
  });

  it('achievements unlock and each adds 1% production for good', () => {
    const s = fresh(); s.gens[1] = 50;
    const before = rates(s).dps;
    const got = checkAchievements(s);
    expect(got.map(a => a.id)).toEqual(expect.arrayContaining(['own1_1', 'own1_50']));
    expect(rates(s).dps).toBeCloseTo(before * (1 + got.length / 100));
    s.upg.cat0 = 1; // catalog: each achievement 10% stronger
    expect(rates(s).dps).toBeCloseTo(before * (1 + got.length * 1.1 / 100));
  });
});

describe('stage 3: comets and buffs', () => {
  it('comets appear on schedule and vanish if not caught', () => {
    const s = fresh(); s.cometNext = 5;
    advance(s, 5.05); expect(s.comet).not.toBeNull();
    advance(s, 14); expect(s.comet).toBeNull();
    expect(s.cometNext).toBeGreaterThan(s.t);
  });

  it('catching comets gives buffs that combo when they overlap', () => {
    const s = fresh(); s.gens[1] = 10;
    let flares = 0, guard = 0;
    while (flares < 1 && guard++ < 200) { spawnComet(s); const e = catchComet(s); if (e?.k === 'comet' && e.kind === 'flare') flares++; }
    expect(flares).toBe(1);
    expect(s.buffs.some(b => b.id === 'flare')).toBe(true);
    // exactly one flare plus one other comet buff: the flare gets +10% of its bonus
    s.buffs = [{ id: 'flare', name: 'Stellar Flare', kind: 'prod', mult: 5, until: s.t + 60, total: 60, comet: true }];
    expect(rates(s).buff).toBe(5);
    s.buffs.push({ id: 'surge', name: 'Hand Surge', kind: 'click', mult: 333, until: s.t + 10, total: 10, comet: true });
    expect(rates(s).combo).toBe(2);
    expect(rates(s).buff).toBeCloseTo(1 + 4 * 1.1);
  });

  it('the same buff again adds time rather than stacking', () => {
    const s = fresh(); s.gens[1] = 1;
    s.buffs.push({ id: 'flare', name: 'Stellar Flare', kind: 'prod', mult: 5, until: 60, total: 60, comet: true });
    for (let i = 0; i < 300 && s.buffs.length < 2; i++) { spawnComet(s); catchComet(s); }
    expect(s.buffs.filter(b => b.id === 'flare')).toHaveLength(1);
  });
});

describe('stage 4: prestige and the skill tree', () => {
  it('cores are the cube root of all-time stardust over the scale', () => {
    const s = fresh(); s.allEarned = CORE_SCALE * 1000;
    expect(coresOnCollapse(s)).toBe(10);
    s.coresEarned = 4;
    expect(coresOnCollapse(s)).toBe(6);
  });

  it('collapsing banks cores, keeps achievements and resets the run', () => {
    const s = fresh(); s.allEarned = s.runEarned = CORE_SCALE * 27; s.gens[3] = 40; s.upg.g3t0 = 1; s.dust = 5e9; s.ach.own0_1 = 1;
    expect(collapse(s)).toBe(3);
    expect(s.cores).toBe(3); expect(s.gens.every(n => n === 0)).toBe(true); expect(s.upg).toEqual({});
    expect(s.dust).toBe(GENERATORS[5].baseCost);   // afterglow: 1% of the run, capped at the 6th generator's price
    expect(s.ach.own0_1).toBe(1);
    s.gens[1] = 1; expect(rates(s).dps).toBeCloseTo(1 * (1 + 3 / 100) * (1 + Object.keys(s.ach).length / 100));
  });

  it('a small run carries over 1% of its earnings; challenges carry nothing', () => {
    const s = fresh(); s.allEarned = s.runEarned = 5e5;
    collapse(s);
    expect(s.dust).toBe(5e3);
    s.runEarned = 1e9; collapse(s, { challenge: 'narrow' as never });
    expect(s.dust).toBe(0);
  });

  it('skills need their parents and enough cores', () => {
    const s = fresh(); s.cores = 3;
    expect(buySkill(s, 'h1')).toBe(false);  // needs root
    expect(buySkill(s, 'root')).toBe(true);
    expect(buySkill(s, 'h1')).toBe(true);
    expect(buySkill(s, 'h2')).toBe(false); // costs 3, 1 left
    expect(SKILLS.length).toBeGreaterThanOrEqual(20);
    s.skills.e1 = 1; s.skills.e2 = 1; collapse(s);
    expect(s.dust).toBe(1e4); expect(s.gens[0]).toBe(5);
  });

  it('supernova needs 5000 cores and swaps cores for singularities', () => {
    const s = fresh(); s.coresEarned = 4999;
    expect(singularitiesOnSupernova(s)).toBe(0);
    s.coresEarned = 8000; s.cores = 100; s.skills.root = 1;
    expect(supernova(s)).toBe(4);
    expect(s.sing).toBe(4); expect(s.cores).toBe(0); expect(s.skills).toEqual({});
    s.gens[1] = 1; expect(rates(s).global).toBeCloseTo(1.5 ** 4 * (1 + Object.keys(s.ach).length / 100));
  });

  it('laws change the rules of a run', () => {
    const s = fresh(); s.sing = 3; s.supernovas = 1; s.gens[1] = 1;
    collapse(s, { laws: ['stillness'] });
    s.gens[1] = 1;
    expect(rates(s).click).toBe(0);
    expect(rates(s).global).toBeCloseTo(3 * 1.5 ** 3 * (1 + Object.keys(s.ach).length / 100));
    collapse(s, { laws: ['thrift'] });
    s.gens[0] = 10; expect(genPrice(s, 0)).toBe(Math.ceil(15 * 1.1 ** 10));
  });
});

describe('stage 5: minigames, challenges, leeches', () => {
  it('challenges restrict the run and pay a reward when the goal is reached', () => {
    const s = fresh(); s.allEarned = CORE_SCALE;
    collapse(s, { challenge: 'handsoff' });
    expect(click(s)).toBe(0);
    s.gens[1] = 5;
    s.runEarned = 1e12; step(s);
    expect(s.challenge).toBeNull(); expect(s.done.handsoff).toBe(1);
    expect(mods(s).globalMult).toBeCloseTo(1.1);
    collapse(s, { challenge: 'frugal' }); s.gens[0] = 1; s.dust = 1e9;
    expect(availableUpgrades(s)).toEqual([]); expect(buyUpgrade(s, 'g0t0')).toBe(false);
    collapse(s, { challenge: 'narrow' }); s.gens[0] = s.gens[1] = s.gens[2] = 1;
    expect(canOwnType(s, 3)).toBe(false); expect(canOwnType(s, 0)).toBe(true);
  });

  it('void leeches drain production and pay back more when popped', () => {
    const s = steady(); s.gens[5] = 10; s.runEarned = LEECH.startAt; s.cometNext = 1e9;
    s.leeches.push({ id: 1, drained: 0, golden: false, x: .5, y: .5, born: 0 }, { id: 2, drained: 0, golden: false, x: .5, y: .5, born: 0 });
    const r = rates(s);
    expect(r.dps).toBeCloseTo(r.dpsNoBuff * 0.92);
    s.leechNext = 1e9;
    advance(s, 100);
    const drained = s.leeches[0].drained;
    expect(drained).toBeCloseTo(r.dpsNoBuff * 0.04 * 100, 0);
    const before = s.dust;
    expect(popLeech(s, 1)).toBeCloseTo(drained * 1.25);
    expect(s.dust - before).toBeCloseTo(drained * 1.25);
  });

  it('the garden grows plants that pay when harvested ripe', () => {
    const s = fresh(); s.gens[4] = 1; s.dust = 1e9;
    expect(gardenOpen(s)).toBe(true);
    expect(plant(s, 0, 'glowcap')).toBe(true);
    expect(harvest(s, 0)).toBe(0); // still growing: just cleared
    plant(s, 0, 'glowcap'); s.cometNext = 1e9;
    advance(s, 181);
    const before = rates(s).dpsNoBuff;
    expect(before).toBeCloseTo(260 * 1.02 * (1 + Object.keys(s.ach).length / 100));
    expect(harvest(s, 0)).toBeCloseTo(600 * before);
    expect(s.garden.harvests).toBe(1);
  });

  it('the market buys and sells within storage limits', () => {
    const s = fresh(); s.gens[3] = 2; s.dust = 1e9;
    expect(marketBuy(s, 'ice', 1000)).toBe(20); // 10 per Comet Net
    s.market.price.ice *= 2;
    const gain = marketSell(s, 'ice', 20);
    expect(gain).toBeGreaterThan(0); expect(s.market.profit).toBeGreaterThan(0); expect(s.flags.profit).toBe(1);
  });

  it('solar flares spend magnetism', () => {
    const s = fresh(); s.gens[5] = 1; s.cometNext = 1e9;
    advance(s, 301);
    expect(s.mana).toBeCloseTo(maxMana(s), 3);
    expect(castFlare(s, 'call')).not.toBeNull();
    expect(s.mana).toBeLessThan(maxMana(s));
    expect(s.flaresCast).toBe(1);
  });

  it('a whole simulated hour is deterministic for a given seed', () => {
    const play = () => {
      const s = newState(7, 0);
      for (let i = 0; i < 36000; i++) { step(s, STEP); if (i % 5 === 0) click(s); if (s.comet) catchComet(s); if (i % 50 === 0) for (let g = 14; g >= 0; g--) buy(s, g, 'max'); }
      return serialize(s);
    };
    expect(play()).toBe(play());
  });
});
