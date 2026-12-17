// Voltline match room: the authoritative server loop, shared by the Node server (server.js) and the
// in-page offline server. Talks to connections through `conn.send(obj)`; messages are plain JSON objects.
(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.VoltSim;
  const SNAP_EVERY = 2;            // 60 ticks/s -> 30 snapshots/s
  const ROSTER_EVERY = 30;
  const BOT_NAMES = ['Volta', 'Ohm', 'Tesla', 'Faraday', 'Ampere', 'Kelvin', 'Joule', 'Hertz', 'Watt', 'Coulomb', 'Henry', 'Siemens'];
  const r2 = v => Math.round(v * 100) / 100;

  class Room {
    constructor(opts = {}) {
      this.opts = { mode: 'ffa', map: 'kiln', bots: 7, difficulty: 'normal', rotate: true, maxPlayers: S.C.MAX_PLAYERS, time: S.C.MATCH_TIME, ...opts };
      this.conns = new Set();
      this.acc = 0;
      this.mapIndex = Math.max(0, S.ARENA_IDS.indexOf(this.opts.map));
      this.newMatch(this.opts.map);
    }
    newMatch(mapId) {
      const old = this.game ? [...this.game.players.values()].filter(p => !p.bot) : [];
      this.game = new S.Game({ map: mapId, mode: this.opts.mode, time: this.opts.time, seed: (Math.random() * 1e9) | 0 });
      for (const c of this.conns) {
        const prev = old.find(p => p.id === c.playerId);
        const p = this.game.addPlayer({ name: c.name, cls: prev ? prev.nextCls : c.cls });
        c.playerId = p.id;
        this.welcome(c);
      }
      this.fillBots();
    }
    humanCount() { return this.conns.size; }
    fillBots() {
      if (this.opts.mode === 'course') return;
      const g = this.game, want = Math.min(this.opts.maxPlayers, this.humanCount() + this.opts.bots);
      let bots = [...g.players.values()].filter(p => p.bot);
      while (g.players.size > want && bots.length) { g.removePlayer(bots.pop().id); }
      let i = 0;
      while (g.players.size < want) {
        const used = new Set([...g.players.values()].map(p => p.name));
        let name = BOT_NAMES.find(n => !used.has(n)) || 'Bot ' + (++i);
        g.addPlayer({ name, cls: S.CLASS_IDS[g.nextId % S.CLASS_IDS.length], bot: true, difficulty: this.opts.difficulty });
      }
    }
    welcome(c) {
      const g = this.game;
      c.send({ t: 'welcome', id: c.playerId, map: g.mapId, mode: g.mode, tick: g.tick, rate: S.TICK_RATE, time: g.timeLeft, matchTime: g.matchTime });
      this.sendRoster(c);
    }
    join(conn, hello = {}) {
      if (this.humanCount() >= this.opts.maxPlayers) { conn.send({ t: 'full' }); return false; }
      conn.name = String(hello.name || 'Player').replace(/[^\w .\-]/g, '').slice(0, 16) || 'Player';
      conn.cls = S.CLASSES[hello.cls] ? hello.cls : 'runner';
      this.conns.add(conn);
      if (this.game.players.size >= this.opts.maxPlayers) { const b = [...this.game.players.values()].find(p => p.bot); if (b) this.game.removePlayer(b.id); }
      const p = this.game.addPlayer({ name: conn.name, cls: conn.cls });
      conn.playerId = p.id;
      this.fillBots();
      this.welcome(conn);
      this.game.events.push({ k: 'join', id: p.id, name: p.name });
      return true;
    }
    leave(conn) {
      if (!this.conns.delete(conn)) return;
      const p = this.game.players.get(conn.playerId);
      if (p) { this.game.events.push({ k: 'leave', id: p.id, name: p.name }); this.game.removePlayer(p.id); }
      this.fillBots();
    }
    message(conn, msg) {
      if (!msg || typeof msg !== 'object') return;
      const g = this.game;
      if (msg.t === 'in' && Array.isArray(msg.i)) { for (const inp of msg.i.slice(0, 12)) g.pushInput(conn.playerId, inp); }
      else if (msg.t === 'cls') g.setClass(conn.playerId, msg.cls);
      else if (msg.t === 'ping') conn.send({ t: 'pong', c: msg.c, tick: g.tick });
      else if (msg.t === 'reset' && g.mode === 'course') { const p = g.players.get(conn.playerId); if (p) g.resetCourse(p); }
      else if (msg.t === 'respawn' && g.mode === 'course') { const p = g.players.get(conn.playerId); if (p) g.spawn(p); }
    }
    /** Advance real time; runs whole ticks at 60 Hz and sends snapshots. */
    update(dt) {
      this.acc = Math.min(this.acc + dt, 0.25);
      while (this.acc >= S.DT) {
        this.acc -= S.DT;
        this.tickOnce();
      }
    }
    tickOnce() {
      const g = this.game;
      g.step();
      if (g.phase === 'end' && g.timeLeft <= 0) {
        if (this.opts.rotate && g.mode !== 'course') this.mapIndex = (this.mapIndex + 1) % S.ARENA_IDS.length;
        this.newMatch(g.mode === 'course' ? 'course' : S.ARENA_IDS[this.mapIndex]);
        return;
      }
      if (g.tick % SNAP_EVERY === 0) this.broadcast();
      if (g.tick % ROSTER_EVERY === 0) for (const c of this.conns) this.sendRoster(c);
    }
    sendRoster(c) {
      const g = this.game;
      c.send({ t: 'roster', players: [...g.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, cls: p.cls, bot: p.bot, k: p.kills, d: p.deaths, s: Math.round(p.score), streak: p.streak })),
        teamScore: g.teamScore, cp: { active: g.cp.active, t: Math.ceil(g.cp.t), progress: g.cp.progress.map(v => Math.floor(v)), holder: g.cp.holder } });
    }
    broadcast() {
      const g = this.game, ev = g.events; g.events = [];
      const others = [];
      for (const p of g.players.values()) others.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), p.low ? 1 : 0, p.alive ? 1 : 0, p.cls, p.team, p.cloakT > 0 ? 1 : 0, p.hp, p.grappleT > 0 ? [r2(p.gx), r2(p.gy), r2(p.gz)] : 0, p.slideT > 0 ? 1 : 0, p.onGround ? 1 : 0, p.protectT > 0 ? 1 : 0]);
      const proj = g.projectiles.map(q => [q.id, r2(q.x), r2(q.y), r2(q.z)]);
      const shields = g.shields.map(s => [s.id, r2(s.x), r2(s.y), r2(s.z), r2(s.yaw), s.team, Math.round(s.hp)]);
      const pads = g.pads.map(d => [d.id, r2(d.x), r2(d.y), r2(d.z)]);
      for (const c of this.conns) {
        const p = g.players.get(c.playerId);
        if (!p) continue;
        const you = {};
        for (const f of S.MOVE_FIELDS) you[f] = p[f];
        Object.assign(you, { seq: p.lastSeq, hp: p.hp, fireCd: p.fireCd, charge: p.charge, cloakT: p.cloakT, protectT: p.protectT, respawnT: p.respawnT, burstLeft: p.burstLeft, nextCls: p.nextCls, team: p.team, course: p.course || null, yaw: p.yaw, pitch: p.pitch });
        c.send({ t: 'snap', tick: g.tick, time: Math.max(0, g.timeLeft), phase: g.phase, you, pl: others, proj, sh: shields, pads, ev });
      }
    }
  }
  const api = { Room, SNAP_EVERY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VoltNet = api;
})(typeof window !== 'undefined' ? window : globalThis);
