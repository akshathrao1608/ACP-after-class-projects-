import { Game, DEFAULT_CONFIG, type GameConfig, type Intent } from '../src/sim/index.ts';
export function newGame(over: Partial<GameConfig> = {}) {
  return new Game({ ...DEFAULT_CONFIG, width: 240, height: 140, bots: 4, tribes: 4, seed: 7, ...over });
}
export function run(g: Game, ticks: number, intents: (tick: number) => Intent[] = () => []) {
  for (let i = 0; i < ticks; i++) g.step(intents(g.tick));
}
/** First land tile where the human can spawn. */
export function spawnSpot(g: Game): number {
  // The free spot with the most land around it (so tests start on a continent, not a rock).
  let best = -1, bestLand = -1;
  for (let t = 0; t < g.owner.length; t += 37) {
    if (!g.canSpawnAt(t)) continue;
    let land = 0;
    const x = g.x(t), y = g.y(t);
    for (let dy = -14; dy <= 14; dy += 2) for (let dx = -14; dx <= 14; dx += 2) if (g.inBounds(x + dx, y + dy) && g.land(g.idx(x + dx, y + dy))) land++;
    if (land > bestLand) { bestLand = land; best = t; }
  }
  if (best < 0) throw new Error('no spawn spot');
  return best;
}
