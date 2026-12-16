# Starforge: balance formulas and pacing

All numbers live in `src/config/`. The simulator `tools/pacing.ts` plays the game with the real economy code. Run it with `npm run pacing -- [hours] [clicks/s] [comet catch rate] [runs]`.

## Formulas

**Generators.** There are 15 tiers. Each costs about 11–13× the one before and produces about 6–7× as much, so every tier takes longer to pay back than the last. Base payback is 150 s for the Spark Collector and about 1.2 million s for the Reality Loom. Later tiers only pay off once upgrades multiply them.

| # | Generator | Base cost | Dust/s |
|---|---|---|---|
| 1 | Spark Collector | 15 | 0.1 |
| 2 | Dust Siphon | 100 | 1 |
| 3 | Ember Kiln | 1,100 | 8 |
| 4 | Comet Net | 12,000 | 47 |
| 5 | Nebula Pump | 130,000 | 260 |
| 6 | Solar Lens | 1.4 M | 1,400 |
| 7 | Gravity Well | 20 M | 7,800 |
| 8 | Pulsar Forge | 330 M | 44,000 |
| 9 | Ion Choir | 5.1 B | 260,000 |
| 10 | Quasar Mill | 75 B | 1.6 M |
| 11 | Dark Matter Press | 1 T | 10 M |
| 12 | Wormhole Dock | 14 T | 65 M |
| 13 | Star Seeder | 170 T | 430 M |
| 14 | Chrono Lathe | 2.1 Qa | 2.9 B |
| 15 | Reality Loom | 26 Qa | 21 B |

**Prices.**
- Next generator: `baseCost × 1.14^owned × (1 − discount)`.
- Buying *n* at once: `price × (1.14ⁿ − 1) / 0.14`.
- Buy max: `n = ⌊log(1 + dust × 0.14 / price) / log 1.14⌋`.
- Selling refunds 50% of what each of the last *n* cost.

**Production per second.**

```
Σ baseRate × owned × genMult × (1 + Σ synergy% × owned_partner / 100)
× (1 + global%/100) × globalMult
× (1 + achievements × 1% × (1 + catalog%/100))
× (1 + coresEarned × 1%) × 1.5^singularities
× buffs × combo × (1 − leech drain) × law/challenge modifiers
```

**Clicks.** `clickMult × (1 + tapvines × 5%) + clickDps% × production`, times click buffs. The first click upgrades double the base. Later ones add 1% of production per click each, so clicking keeps pace with production.

**Upgrades (227).**
- **Generator (150):** each doubles one generator. They unlock at 1, 5, 25, 50, 100 … 350 owned and cost `baseCost × 10, 50, 500, 5e3, 5e5 … 5e15`.
- **Synergies (19):** the bigger generator gains +5% per smaller one owned; the smaller gains +0.1% per bigger one. They need 15 of each and cost 1,000× the bigger one's base.
- **Global (22):** +5% to +60% each, unlocked by stardust earned (×10^1.4 apart).
- **Click (16):** 4 doublings, then 12 that each add +1% of production per click.
- **Star catalog (10):** strengthen the achievement bonus.
- **Comet (6) and leech (4).**

**Achievements (192).** Each gives +1% production, permanently; catalog upgrades make each one stronger.

**Comets.**
- One arrives every 90–210 s and stays 13 s. Upgrades and skills shorten the gap.
- **Effects:**
  - Stellar Flare: ×5 production for 60 s (45% of comets).
  - Windfall: +15% of stardust, capped at 15 minutes of production (40%).
  - Hand Surge: ×333 clicks for 12 s (8%).
  - Resonance: one generator +10% per one owned, for 30 s (7%).
- **Combos:** each extra comet buff running at the same time adds +10% to every comet multiplier. Catching the same effect again extends its time instead of stacking.

**Prestige (collapse).**
- `cores held = ⌊∛(stardust earned, all time / 1e11)⌋`; a collapse gives the difference from the cores already earned.
- Each core earned adds +1% production for good, and cores are also spent on a 24-node skill tree with three branches (hand, engine, sky).

**Second prestige layer (supernova).**
- Needs 5,000 cores earned. It gives `⌊√(cores / 500)⌋` singularities, each ×1.5 production.
- It resets cores, skills and the all-time stardust count.
- Singularities unlock **laws**, rules that change a run (no clicking but ×3; cheaper generators but ×10 upgrades; triple comets with half-length buffs; and others). Law slots: 1, rising by 1 every 3 supernovas, to 3.

**Offline progress.** 50% of production (without buffs), capped at 8 hours. Skills raise both.

## Pacing target and what the simulator found

**Target:** first collapse at about 4–6 hours of play, with about 10 cores (enough for the first ring of the skill tree).

Engaged player: 3 clicks a second, catching 80% of comets, buying whatever pays back soonest.

| Run | Length | Cores gained (total) | Notes |
|---|---|---|---|
| 1 | 5.9 h | 10 (10) | 1 core at 2.0 h, 5 at 4.4 h, 10 at 5.9 h; up to the Pulsar Forge |
| 2 | 5.0 h | 14 (24) | reaches the Ion Choir |
| 3 | 14 h (cap) | 162 (186) | |
| 4 | 14 h (cap) | 2,897 (3,083) | the skill tree is nearly complete |
| 5 | 0.75 h | 3,352 (6,435) | supernova unlocked (5,000 cores), about 39 h in |

A lighter player (1 click a second, catching 50% of comets) reaches 10 cores at 6.25 h.

**Adjustments made during tuning:**
- The core scale went from 1e12 to 1e11. At 1e12, 10 cores would have taken about 9 hours.
- The supernova requirement went from 2,000 to 5,000 cores, so the second layer arrives around the fifth run instead of the fourth.

**Limits of the simulator:** it ignores the minigames, challenges and leeches, which add on top. Real players also collapse at different points; the simulator collapses once its cores per hour start to fall.
