// Pacing simulator: plays Starforge with a simple, reasonable strategy and reports when things happen.
//   node tools/pacing.ts [hours=8] [clicksPerSec=3] [catchRate=0.8] [runs=1]
// Strategy: every few seconds buy whatever pays for itself soonest (time to afford + cost / gain),
// counting both production and clicking; catch comets a few seconds after they appear; buy skills
// cheapest-first after collapsing. Collapse when the run's cores would at least double what we hold
// and the core rate has stopped improving (or at the time limit).
import { GENERATORS } from '../src/config/generators.ts';
import { UPGRADE_BY_ID } from '../src/config/upgrades.ts';
import { SKILLS } from '../src/config/depth.ts';
import { newState, type State } from '../src/core/state.ts';
import { rates, genPrice, availableUpgrades, upgradeCost, mods } from '../src/core/economy.ts';
import { step, click, buy, buyUpgrade, catchComet, coresOnCollapse, collapse, buySkill, events } from '../src/core/game.ts';
import { fmt, fmtTime } from '../src/core/num.ts';

const [hours = 8, cps = 3, catchRate = 0.8, runs = 1] = process.argv.slice(2).map(Number);
const DT = 1; // one-second steps are plenty for pacing; production is linear within a step

function income(s: State, rr = rates(s)) { return rr.dps + cps * rr.click; }

function bestBuy(s: State): { kind: 'gen' | 'upg'; id: number | string; cost: number; score: number } | null {
  const m = mods(s), base = income(s);
  let best: { kind: 'gen' | 'upg'; id: number | string; cost: number; score: number } | null = null;
  const consider = (kind: 'gen' | 'upg', id: number | string, cost: number, gain: number) => {
    if (gain <= 0) return;
    const score = Math.max(0, cost - s.dust) / Math.max(base, 1e-9) + cost / gain;
    if (!best || score < best.score) best = { kind, id, cost, score };
  };
  for (let i = 0; i < GENERATORS.length; i++) {
    if (i > 0 && s.gens[i - 1] === 0) break; // only one tier beyond what we own
    const cost = genPrice(s, i, m);
    s.gens[i]++; const after = income(s); s.gens[i]--;
    consider('gen', i, cost, after - base);
  }
  for (const u of availableUpgrades(s, m)) {
    const cost = upgradeCost(s, u, m);
    s.upg[u.id] = 1; const after = income(s); delete s.upg[u.id];
    // upgrades with no direct gain (comet, catalog) still help: value them at 0.5% of income
    consider('upg', u.id, cost, Math.max(after - base, base * 0.005));
  }
  return best;
}

interface RunReport { hours: number; cores: number; firstAt: Record<string, number>; coreAt: Record<number, number> }

function playRun(s: State, limitH: number, collapseRule: boolean): RunReport {
  const start = s.t, firstAt: Record<string, number> = {}, coreAt: Record<number, number> = {};
  let cometSeen = -1, clickAcc = 0, lastRate = 0;
  const milestones = [1, 5, 10, 15, 20, 30, 50, 100, 200, 500, 1000, 2000];
  for (let sec = 0; sec < limitH * 3600; sec += DT) {
    step(s, DT);
    clickAcc += cps * DT;
    while (clickAcc >= 1) { click(s); clickAcc--; }
    if (s.comet) {
      if (cometSeen < 0) cometSeen = s.t;
      if (s.t - cometSeen >= 3) { if (Math.random() < catchRate) catchComet(s); else s.comet = null; cometSeen = -1; }
    } else cometSeen = -1;
    if (sec % 3 === 0) for (let k = 0; k < 20; k++) {
      const b = bestBuy(s);
      if (!b || b.cost > s.dust) break;
      if (b.kind === 'gen') { buy(s, b.id as number, 1); const g = GENERATORS[b.id as number]; if (!(g.id in firstAt)) firstAt[g.id] = (s.t - start) / 3600; }
      else buyUpgrade(s, b.id as string);
    }
    const c = coresOnCollapse(s) + s.coresEarned;
    for (const n of milestones) if (c >= n && !(n in coreAt)) coreAt[n] = (s.t - start) / 3600;
    // collapse rule: cores per hour of this run has peaked, and we'd at least double our cores
    if (collapseRule && sec % 300 === 0 && sec > 0) {
      const gain = coresOnCollapse(s), rate = gain / ((s.t - start) / 3600);
      if (gain >= Math.max(10, s.coresEarned) && rate < lastRate * 0.98) break;
      lastRate = Math.max(lastRate, rate);
    }
  }
  events.length = 0;
  return { hours: (s.t - start) / 3600, cores: coresOnCollapse(s), firstAt, coreAt };
}

const s = newState(12345);
for (let run = 1; run <= runs; run++) {
  const rep = playRun(s, hours, runs > 1);
  const r = rates(s);
  console.log(`\n=== Run ${run}: ${rep.hours.toFixed(2)} h, earned ${fmt(s.runEarned)} this run, ${fmt(r.dpsNoBuff)}/s, ${Object.keys(s.upg).length} upgrades, ${Object.keys(s.ach).length} achievements, ${s.comets} comets caught`);
  console.log('First of each generator (h):', Object.entries(rep.firstAt).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · '));
  console.log('Cores available by (h):', Object.entries(rep.coreAt).map(([k, v]) => `${k}→${v.toFixed(2)}`).join(' · '));
  if (runs > 1) {
    const gain = collapse(s);
    for (const k of [...SKILLS].sort((a, b) => a.cost - b.cost)) buySkill(s, k.id);
    console.log(`Collapsed for ${gain} cores (total ${s.coresEarned}); skills: ${Object.keys(s.skills).join(', ')}; ${fmtTime(0)}`);
  }
}
void UPGRADE_BY_ID;
