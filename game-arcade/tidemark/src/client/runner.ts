// A runner owns a Game and moves it forward. LocalRunner steps it in this tab (single player);
// NetRunner (net.ts) steps it from the server's turn messages (multiplayer).
import { Game, TICK_MS, type Intent, type GameEvent } from '../sim/index.ts';

export type IntentBody = Intent extends infer I ? I extends Intent ? Omit<I, 'pid'> : never : never;

export interface Runner {
  game: Game;
  me: number;
  paused: boolean;
  simMs: number; // average milliseconds per tick
  /** How far we are towards the next tick (0–1), for drawing moving things smoothly between ticks. */
  alpha: number;
  status: string; // shown in the HUD (connection state etc.)
  events: GameEvent[]; // new events for the HUD to show
  send(i: IntentBody): void;
  update(now: number): void;
  setPaused?(p: boolean): void;
  /** Single player only: game speed multiplier (1, 2 or 4). */
  speed?: number;
  close?(): void;
}

export class LocalRunner implements Runner {
  game: Game;
  me = 1;
  paused = false;
  simMs = 0;
  status = 'Single player';
  events: GameEvent[] = [];
  speed = 1;
  alpha = 0;
  private queue: Intent[] = [];
  private acc = 0;
  private last = 0;

  constructor(game: Game) { this.game = game; }
  send(i: IntentBody) { this.queue.push({ ...i, pid: this.me } as Intent); }
  setPaused(p: boolean) { this.paused = p; }
  update(now: number) {
    if (!this.last) this.last = now;
    const dt = Math.max(0, Math.min(500, now - this.last)); // never negative, even if the clock steps back
    this.last = now;
    if (this.paused || this.game.winner && this.game.tick > 0 && this.acc < 0) return;
    this.acc += dt * this.speed;
    // Step as many ticks as are due, but stop after ~30 ms of simulation so a slow
    // machine at 4× slows the game down instead of freezing the page.
    const start = performance.now();
    while (this.acc >= TICK_MS && performance.now() - start < 30) {
      this.acc -= TICK_MS;
      const t0 = performance.now();
      const intents = this.queue; this.queue = [];
      this.game.step(intents);
      this.simMs = this.simMs * 0.9 + (performance.now() - t0) * 0.1;
      if (this.game.events.length) this.events.push(...this.game.events);
    }
    if (this.acc > TICK_MS * 8) this.acc = TICK_MS * 8; // fell behind: drop the backlog rather than spiral
    this.alpha = Math.max(0, Math.min(1, this.acc / TICK_MS));
  }
}
