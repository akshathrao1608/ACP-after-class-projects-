// Multiplayer client: one WebSocket connection (with automatic reconnects) and a runner that
// steps the local copy of the game from the server's turns.
import { Game, restore, type Intent, type GameEvent, type GameConfig, type Snapshot, TICK_MS } from '../sim/index.ts';
import type { Runner, IntentBody } from './runner.ts';

type Msg = Record<string, any>;
const TOKEN_KEY = 'arcadeshelf.tidemark.token';

export class Connection {
  url: string;
  name: string;
  ws: WebSocket | null = null;
  token = sessionStorage.getItem(TOKEN_KEY) ?? '';
  onMessage: (m: Msg) => void = () => {};
  onState: (s: 'connecting' | 'online' | 'offline') => void = () => {};
  private retry = 0;
  private closed = false;
  ping = 0;

  constructor(url: string, name: string) { this.url = url; this.name = name; this.open(); }

  private open() {
    this.onState('connecting');
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => { this.retry = 0; ws.send(JSON.stringify({ t: 'hello', name: this.name, token: this.token || undefined })); this.onState('online'); };
    ws.onmessage = e => {
      const m = JSON.parse(String(e.data)) as Msg;
      if (m.t === 'welcome') { this.token = m.token; sessionStorage.setItem(TOKEN_KEY, m.token); }
      if (m.t === 'pong') this.ping = performance.now() - m.at;
      this.onMessage(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.onState('offline');
      if (this.closed) return;
      // Reconnect with growing gaps; the server recognises us by our token and sends a snapshot.
      const wait = Math.min(8000, 500 * 2 ** this.retry++);
      setTimeout(() => { if (!this.closed) this.open(); }, wait);
    };
  }
  send(m: Msg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  close() { this.closed = true; this.ws?.close(); sessionStorage.removeItem(TOKEN_KEY); }
}

export class NetRunner implements Runner {
  game: Game;
  me: number;
  paused = false;
  simMs = 0;
  alpha = 0;
  private lastStepAt = 0;
  status = 'Online';
  events: GameEvent[] = [];
  conn: Connection;
  onReset: (r: NetRunner) => void = () => {};
  private turns: { k: number; i: Intent[] }[] = [];
  private own = new Map<number, number>();
  private theirs = new Map<number, number>();
  private lastPing = 0;

  constructor(conn: Connection, game: Game, me: number) {
    this.conn = conn; this.game = game; this.me = me;
  }
  static fromStart(conn: Connection, cfg: GameConfig, you: number) { return new NetRunner(conn, new Game(cfg), you); }
  static fromSnapshot(conn: Connection, s: Snapshot, you: number) { return new NetRunner(conn, restore(s), you); }

  handle(m: Msg) {
    if (m.t === 'turn') this.turns.push({ k: m.k, i: m.i });
    else if (m.t === 'hash') { this.theirs.set(m.k, m.h); this.checkHash(m.k); }
    else if (m.t === 'reject') this.events.push({ kind: 'info', text: `Server: ${m.reason}`, players: [this.me] });
    else if (m.t === 'snapshot') {
      // Rejoined (or resynced): rebuild from the server's state.
      this.game = restore(m.state as Snapshot); this.me = m.you; this.turns = []; this.own.clear(); this.theirs.clear();
      this.onReset(this);
    }
  }
  private checkHash(k: number) {
    const a = this.own.get(k), b = this.theirs.get(k);
    if (a === undefined || b === undefined) return;
    if (a !== b) { this.events.push({ kind: 'info', text: 'Out of sync with the server; reloading the game state…', players: [this.me] }); this.conn.send({ t: 'resync' }); }
    this.own.delete(k); this.theirs.delete(k);
  }
  send(i: IntentBody) { this.conn.send({ t: 'intent', i }); }
  update(now: number) {
    // Apply every turn we have (catching up after a stall); turns arrive in order.
    let n = 0;
    while (this.turns.length && n < 300) {
      const t = this.turns.shift()!;
      if (t.k < this.game.tick) continue; // already applied (from a snapshot)
      if (t.k > this.game.tick) { this.conn.send({ t: 'resync' }); this.turns = []; break; }
      const t0 = performance.now();
      this.game.step(t.i);
      this.lastStepAt = now;
      this.simMs = this.simMs * 0.9 + (performance.now() - t0) * 0.1;
      if (this.game.events.length) this.events.push(...this.game.events);
      if (this.game.tick % 50 === 0) { this.own.set(this.game.tick, this.game.hash()); this.checkHash(this.game.tick); }
      n++;
    }
    if (now - this.lastPing > 2000) { this.lastPing = now; this.conn.send({ t: 'ping', at: performance.now() }); }
    const st = this.conn.ws?.readyState === WebSocket.OPEN ? `Online · ${Math.round(this.conn.ping)} ms` : 'Reconnecting…';
    this.status = st + (this.turns.length > 5 ? ` · catching up ${this.turns.length}` : '');
    this.alpha = this.lastStepAt ? Math.max(0, Math.min(1, (now - this.lastStepAt) / TICK_MS)) : 0;
  }
  close() { this.conn.close(); }
}
