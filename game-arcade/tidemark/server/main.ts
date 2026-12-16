// Tidemark multiplayer server: lobbies over WebSockets, plus a static file server for the arcade.
// The server runs the authoritative simulation at 10 ticks per second. Clients send intents;
// the server checks them and broadcasts each tick's accepted intents as a "turn". Every client
// runs the same deterministic simulation from those turns, so only intents travel over the wire.
// Run with:  npm run server   (Node 23.6+ runs this TypeScript file directly)
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { Game, DEFAULT_CONFIG, TICK_MS, sanitize, snapshot, type GameConfig, type Intent } from '../src/sim/index.ts';

const MAX_PLAYERS = 16;
const INTENTS_PER_SECOND = 20;
const SIZES: Record<string, [number, number]> = { small: [800, 400], medium: [1600, 800], large: [2400, 1200] };

interface Client {
  id: string;
  token: string;
  name: string;
  ws: WebSocket | null;
  lobby: Lobby | null;
  pid: number;
  budget: number; // intents left this second
}

interface Lobby {
  code: string;
  host: string;
  members: Client[];
  settings: { size: string; map: 'continents' | 'world'; bots: number; tribes: number; winPct: number; difficulty: GameConfig['difficulty'] };
  game: Game | null;
  pending: Intent[];
  timer: ReturnType<typeof setInterval> | null;
  emptySince: number;
}

const send = (ws: WebSocket | null, msg: unknown) => { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); };
const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);

export function startServer(port: number, opts: { staticRoot?: string; quiet?: boolean } = {}) {
  const lobbies = new Map<string, Lobby>();
  const byToken = new Map<string, Client>();
  const log = (...a: unknown[]) => { if (!opts.quiet) console.log(...a); };

  const here = dirname(fileURLToPath(import.meta.url));
  const root = opts.staticRoot ?? normalize(join(here, '..', '..'));
  const http: Server = createServer(async (req, res) => {
    // Static files: lets friends open http://<your-ip>:<port>/games/tidemark/index.html
    const url = new URL(req.url ?? '/', 'http://x');
    let path = decodeURIComponent(url.pathname);
    if (path === '/') { res.writeHead(302, { Location: '/games/tidemark/index.html' }); res.end(); return; }
    const file = normalize(join(root, path));
    if (!file.startsWith(root) || file.includes('node_modules') || /\/\.|\.ts$|\.json$/.test(path)) { res.writeHead(404); res.end(); return; }
    try {
      const body = await readFile(file);
      const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
      res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  const wss = new WebSocketServer({ server: http, maxPayload: 64 * 1024 });

  function lobbyState(l: Lobby) {
    return { t: 'lobby', code: l.code, host: l.host, started: !!l.game, settings: l.settings, members: l.members.map(m => ({ id: m.id, name: m.name, online: !!m.ws })) };
  }
  const broadcast = (l: Lobby, msg: unknown) => { const s = JSON.stringify(msg); for (const m of l.members) if (m.ws?.readyState === WebSocket.OPEN) m.ws.send(s); };

  function newCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let c = '';
    do { c = Array.from({ length: 4 }, () => A[randomBytes(1)[0] % A.length]).join(''); } while (lobbies.has(c));
    return c;
  }

  function leave(c: Client) {
    const l = c.lobby;
    if (!l) return;
    if (!l.game) {
      l.members = l.members.filter(m => m !== c);
      if (l.host === c.id && l.members.length) l.host = l.members[0].id;
      if (!l.members.length) lobbies.delete(l.code); else broadcast(l, lobbyState(l));
    }
    c.lobby = null;
  }

  function startGame(l: Lobby) {
    const [w, h] = SIZES[l.settings.size] ?? SIZES.medium;
    const cfg: GameConfig = {
      ...DEFAULT_CONFIG, seed: randomBytes(4).readUInt32LE(0), width: w, height: h, map: l.settings.map,
      bots: l.settings.bots, tribes: l.settings.tribes, winPct: l.settings.winPct, difficulty: l.settings.difficulty,
      humans: l.members.map(m => m.name),
    };
    l.members.forEach((m, i) => { m.pid = i + 1; });
    l.game = new Game(cfg);
    for (const m of l.members) send(m.ws, { t: 'start', cfg, you: m.pid, tick: 0 });
    log(`lobby ${l.code}: started ${w}×${h} with ${l.members.length} players, ${cfg.bots} bots`);
    l.timer = setInterval(() => tick(l), TICK_MS);
  }

  function tick(l: Lobby) {
    const g = l.game!;
    const intents = l.pending; l.pending = [];
    const k = g.tick;
    g.step(intents);
    broadcast(l, { t: 'turn', k, i: intents });
    if (g.tick % 50 === 0) broadcast(l, { t: 'hash', k: g.tick, h: g.hash() });
    if (g.tick % 10 === 0) for (const m of l.members) m.budget = INTENTS_PER_SECOND;
    // Close games nobody is connected to any more (after 5 minutes) or that ended a minute ago.
    const online = l.members.some(m => m.ws);
    if (online) l.emptySince = 0; else if (!l.emptySince) l.emptySince = Date.now();
    if ((l.emptySince && Date.now() - l.emptySince > 300_000) || (g.winner && g.tick > 0 && l.members.every(m => !m.ws))) closeLobby(l);
  }

  function closeLobby(l: Lobby) {
    if (l.timer) clearInterval(l.timer);
    for (const m of l.members) { m.lobby = null; byToken.delete(m.token); }
    lobbies.delete(l.code);
    log(`lobby ${l.code}: closed`);
  }

  wss.on('connection', ws => {
    let me: Client | null = null;
    ws.on('message', raw => {
      let msg: Record<string, unknown>;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hello') {
        const name = String(msg.name ?? 'Captain').replace(/[^\p{L}\p{N} '._-]/gu, '').trim().slice(0, 20) || 'Captain';
        const old = typeof msg.token === 'string' ? byToken.get(msg.token) : undefined;
        if (old) {
          // Reconnect: take over the old seat and, if a game is running, catch up from a snapshot.
          if (old.ws && old.ws !== ws) old.ws.close();
          me = old; me.ws = ws;
          send(ws, { t: 'welcome', id: me.id, token: me.token, reconnected: true });
          const l = me.lobby;
          if (l?.game) send(ws, { t: 'snapshot', you: me.pid, state: snapshot(l.game) });
          if (l) broadcast(l, lobbyState(l));
          log(`${me.name} reconnected`);
          return;
        }
        me = { id: randomBytes(6).toString('hex'), token: randomBytes(16).toString('hex'), name, ws, lobby: null, pid: 0, budget: INTENTS_PER_SECOND };
        byToken.set(me.token, me);
        send(ws, { t: 'welcome', id: me.id, token: me.token });
        return;
      }
      if (!me) return send(ws, { t: 'error', msg: 'Say hello first.' });
      const c = me;
      switch (msg.t) {
        case 'create': {
          leave(c);
          const l: Lobby = { code: newCode(), host: c.id, members: [c], settings: { size: 'medium', map: 'continents', bots: 16, tribes: 20, winPct: 0.6, difficulty: 'normal' }, game: null, pending: [], timer: null, emptySince: 0 };
          lobbies.set(l.code, l); c.lobby = l;
          send(ws, lobbyState(l));
          return;
        }
        case 'join': {
          const l = lobbies.get(String(msg.code ?? '').toUpperCase());
          if (!l) return send(ws, { t: 'error', msg: 'No lobby with that code.' });
          if (l.game) return send(ws, { t: 'error', msg: 'That game has already started.' });
          if (l.members.length >= MAX_PLAYERS) return send(ws, { t: 'error', msg: 'That lobby is full.' });
          leave(c); l.members.push(c); c.lobby = l;
          broadcast(l, lobbyState(l));
          return;
        }
        case 'settings': {
          const l = c.lobby;
          if (!l || l.host !== c.id || l.game) return;
          const s = msg.settings as Record<string, unknown> ?? {};
          l.settings = {
            size: typeof s.size === 'string' && s.size in SIZES ? s.size : l.settings.size,
            map: s.map === 'world' || s.map === 'continents' ? s.map : l.settings.map,
            bots: clamp(s.bots, 0, 100, l.settings.bots), tribes: clamp(s.tribes, 0, 60, l.settings.tribes),
            winPct: [0.4, 0.6, 0.8].includes(s.winPct as number) ? s.winPct as number : l.settings.winPct,
            difficulty: ['easy', 'normal', 'hard'].includes(s.difficulty as string) ? s.difficulty as GameConfig['difficulty'] : l.settings.difficulty,
          };
          broadcast(l, lobbyState(l));
          return;
        }
        case 'start': {
          const l = c.lobby;
          if (!l || l.host !== c.id || l.game) return;
          startGame(l);
          broadcast(l, lobbyState(l));
          return;
        }
        case 'leave': leave(c); send(ws, { t: 'left' }); return;
        case 'resync': { const l = c.lobby; if (l?.game) send(ws, { t: 'snapshot', you: c.pid, state: snapshot(l.game) }); return; }
        case 'ping': send(ws, { t: 'pong', at: msg.at }); return;
        case 'intent': {
          const l = c.lobby;
          if (!l?.game) return;
          if (c.budget-- <= 0) return send(ws, { t: 'reject', reason: 'Too many actions; slow down.' });
          // 1. Shape check (and the player id always comes from the connection, never the message).
          const it = sanitize(msg.i, c.pid, l.game.owner.length, l.game.players.length);
          if (!it) return send(ws, { t: 'reject', reason: 'Malformed action.' });
          // 2. Is it plausible right now? (The simulation re-checks everything when it applies it.)
          if (!l.game.validate(it)) return send(ws, { t: 'reject', reason: 'Not allowed right now.' });
          l.pending.push(it);
          return;
        }
      }
    });
    ws.on('close', () => {
      if (!me) return;
      if (me.ws === ws) me.ws = null;
      const l = me.lobby;
      if (l && !l.game) leave(me);
      else if (l) broadcast(l, lobbyState(l));
    });
  });

  return new Promise<{ port: number; close: () => Promise<void>; lobbies: Map<string, Lobby> }>(resolve => {
    http.listen(port, () => {
      const addr = http.address();
      const p = typeof addr === 'object' && addr ? addr.port : port;
      log(`Tidemark server on http://localhost:${p}/  (WebSocket on the same port)`);
      resolve({
        port: p, lobbies,
        close: () => new Promise<void>(r => { for (const l of lobbies.values()) if (l.timer) clearInterval(l.timer); for (const c of wss.clients) c.terminate(); wss.close(); http.close(() => r()); }),
      });
    });
  });
}

// Started directly (npm run server) rather than imported by the tests
if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  startServer(Number(process.env.PORT) || 8787);
}
