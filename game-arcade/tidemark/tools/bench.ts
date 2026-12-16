// Simulation benchmark (args: ticks, width, 'world'): default a 2400×1200 chart with 100 players
// (1 human, 60 bot nations, 39 tribes). Reports milliseconds per tick; the budget at
// 10 ticks/s inside a 60 fps client is a few ms per tick.
import { Game, DEFAULT_CONFIG } from '../src/sim/index.ts';

const t0 = performance.now();
const g = new Game({ ...DEFAULT_CONFIG, width: Number(process.argv[3] ?? 2400), height: Number(process.argv[3] ?? 2400) / 2, bots: 60, tribes: 39, seed: 99, map: process.argv[4] === 'world' ? 'world' : 'continents', humans: ['Bench'] });
console.log(`map + setup: ${(performance.now() - t0).toFixed(0)} ms, ${g.map.landTiles.toLocaleString()} land tiles, ${g.players.length - 1} players`);

const TICKS = Number(process.argv[2] ?? 3000);
const times: number[] = [];
for (let i = 0; i < TICKS && !g.winner; i++) {
  const s = performance.now();
  g.step([]);
  times.push(performance.now() - s);
  if ((i + 1) % 500 === 0) {
    const w = times.slice(-500).sort((a, b) => a - b);
    const alive = g.players.filter(p => p && p.alive).length;
    console.log(`tick ${i + 1}: avg ${(w.reduce((a, b) => a + b, 0) / w.length).toFixed(2)} ms, p99 ${w[Math.floor(w.length * 0.99)].toFixed(2)} ms, ` +
      `${alive} alive, ${g.structures.length} buildings, ${g.ships.length} ships, ${g.attacks.length} attacks`);
  }
}
const all = [...times].sort((a, b) => a - b);
console.log(`overall: avg ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(2)} ms/tick, p99 ${all[Math.floor(all.length * 0.99)].toFixed(2)} ms, max ${all[all.length - 1].toFixed(1)} ms`);
