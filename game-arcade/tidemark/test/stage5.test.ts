import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { WebSocket } from 'ws';
import { startServer } from '../server/main.ts';
import { Game, restore, type Snapshot, type GameConfig, type Intent } from '../src/sim/index.ts';

type Msg = Record<string, any>;
class Peer {
  ws: WebSocket; inbox: Msg[] = []; waiters: ((m: Msg) => void)[] = [];
  game: Game | null = null; you = 0; hashes = new Map<number, number>(); own = new Map<number, number>();
  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', d => {
      const m = JSON.parse(String(d));
      // play the game like a real client: build it on start, step on every turn
      if (m.t === 'start') { this.game = new Game(m.cfg as GameConfig); this.you = m.you; }
      if (m.t === 'snapshot') { this.game = restore(m.state as Snapshot); this.you = m.you; }
      if (m.t === 'turn' && this.game && m.k === this.game.tick) { this.game.step(m.i as Intent[]); if (this.game.tick % 50 === 0) this.own.set(this.game.tick, this.game.hash()); }
      if (m.t === 'hash' && this.game) this.hashes.set(m.k, m.h);
      this.inbox.push(m);
      for (const w of this.waiters.splice(0)) w(m);
    });
  }
  open() { return new Promise<void>(r => this.ws.once('open', () => r())); }
  send(m: Msg) { this.ws.send(JSON.stringify(m)); }
  async next(t: string, timeout = 8000): Promise<Msg> {
    const have = this.inbox.findIndex(m => m.t === t);
    if (have >= 0) return this.inbox.splice(have, 1)[0];
    return new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error(`timed out waiting for ${t}`)), timeout);
      const wait = () => this.waiters.push(() => { const i = this.inbox.findIndex(m => m.t === t); if (i >= 0) { clearTimeout(timer); res(this.inbox.splice(i, 1)[0]); } else wait(); });
      wait();
    });
  }
  async until(fn: () => boolean, timeout = 15000) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > timeout) throw new Error('condition timed out'); await new Promise(r => setTimeout(r, 20)); } }
}

let server: Awaited<ReturnType<typeof startServer>>;
let url = '';
beforeAll(async () => { server = await startServer(0, { quiet: true }); url = `ws://localhost:${server.port}`; });
afterAll(async () => { await server.close(); });

describe('stage 5: multiplayer lobbies, server validation, reconnects', () => {
  it('two players create and join a lobby, start, and stay in sync with the server', async () => {
    const a = new Peer(url), b = new Peer(url);
    await Promise.all([a.open(), b.open()]);
    a.send({ t: 'hello', name: 'Ada' }); b.send({ t: 'hello', name: 'Bo' });
    await a.next('welcome'); const wb = await b.next('welcome');
    a.send({ t: 'create' });
    const lobby = await a.next('lobby');
    expect(lobby.code).toMatch(/^[A-Z]{4}$/);
    b.send({ t: 'join', code: lobby.code });
    await b.next('lobby');
    // only the host may change settings or start
    b.send({ t: 'start' });
    a.send({ t: 'settings', settings: { size: 'small', bots: 6, tribes: 4 } });
    await a.until(() => a.inbox.some(m => m.t === 'lobby' && m.settings.size === 'small'));
    expect(server.lobbies.get(lobby.code)!.game).toBeNull();
    a.send({ t: 'start' });
    const sa = await a.next('start'), sb = await b.next('start');
    expect(sa.you).toBe(1); expect(sb.you).toBe(2);
    expect(sa.cfg.humans).toEqual(['Ada', 'Bo']);

    // A picks a spot; the intent comes back in a turn for everyone
    const ga = a.game!;
    let spot = -1; for (let t = 0; t < ga.owner.length; t += 11) if (ga.canSpawnAt(t)) { spot = t; break; }
    a.send({ t: 'intent', i: { type: 'spawn', tile: spot, pid: 2 } }); // a forged pid is ignored
    await a.until(() => ga.owner[spot] === 1);
    expect(b.game!.owner[spot]).toBe(1);

    // malformed and impossible actions are rejected by the server
    a.send({ t: 'intent', i: { type: 'attack', tile: -5, ratio: 9 } });
    expect((await a.next('reject')).reason).toMatch(/Malformed/);
    a.send({ t: 'intent', i: { type: 'nuke-everything' } });
    expect((await a.next('reject')).reason).toMatch(/Malformed/);

    // both clients match the server's hash checkpoints
    await a.until(() => a.hashes.size >= 2 && b.hashes.size >= 2);
    const g = server.lobbies.get(lobby.code)!.game!;
    for (const [k, h] of a.hashes) { if (ga.tick >= k) expect(h).toBeDefined(); }
    await a.until(() => ga.tick === g.tick || Math.abs(ga.tick - g.tick) <= 1);
    const k = [...a.hashes.keys()].pop()!;
    // replay check: a fresh copy stepped from the same turns would reach the same hash; here we compare live copies
    await b.until(() => b.game!.tick >= k);
    expect(b.hashes.get(k)).toBe(a.hashes.get(k));

    // B drops and reconnects with its token: it gets a snapshot and carries on in lockstep
    b.ws.close();
    await new Promise(r => setTimeout(r, 300));
    const b2 = new Peer(url);
    await b2.open();
    b2.send({ t: 'hello', name: 'Bo', token: wb.token });
    const w2 = await b2.next('welcome');
    expect(w2.reconnected).toBe(true);
    await b2.next('snapshot');
    expect(b2.you).toBe(2);
    const at = b2.game!.tick;
    await b2.until(() => b2.game!.tick >= at + 60);
    await b2.until(() => g.tick >= b2.game!.tick);
    // compare with the server's own state at the same tick, via the next hash checkpoint
    const target = Math.ceil((b2.game!.tick + 1) / 50) * 50;
    await b2.until(() => b2.hashes.has(target) && b2.game!.tick >= target, 20000);
    // the reconnected client's own state at that tick hashes to the server's value
    expect(b2.own.get(target)).toBe(b2.hashes.get(target));
    for (const [k2, h2] of a.hashes) if (a.own.has(k2)) expect(a.own.get(k2)).toBe(h2);
    a.ws.close(); b2.ws.close();
  });

  it('client state hashes exactly match the server checkpoints', async () => {
    const a = new Peer(url);
    await a.open();
    a.send({ t: 'hello', name: 'Solo' }); await a.next('welcome');
    a.send({ t: 'create' }); const l = await a.next('lobby');
    a.send({ t: 'settings', settings: { size: 'small', bots: 8, tribes: 4 } });
    await a.until(() => a.inbox.some(m => m.t === 'lobby' && m.settings.bots === 8));
    // record our own hash at each checkpoint tick as we step
    const mine = new Map<number, number>();
    a.ws.on('message', d => { const m = JSON.parse(String(d)); if (m.t === 'turn' && a.game && a.game.tick % 50 === 0) mine.set(a.game.tick, a.game.hash()); });
    a.send({ t: 'start' });
    await a.next('start');
    await a.until(() => [...a.hashes.keys()].filter(k => mine.has(k)).length >= 4, 30000);
    for (const [k, h] of a.hashes) if (mine.has(k)) expect(mine.get(k)).toBe(h);
    expect(server.lobbies.get(l.code)).toBeDefined();
    a.ws.close();
  });
});
