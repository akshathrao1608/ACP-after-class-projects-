'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../games/voltline/sim.js');
const { Room } = require('../games/voltline/net.js');
const { createServer, decodeFrames } = require('../games/voltline/server.js');

function solo(cls = 'runner', map = 'kiln', mode = 'ffa') {
  const g = new S.Game({ map, mode, seed: 1 });
  const p = g.addPlayer({ name: 'T', cls });
  return { g, p };
}
// drive one player by stepping the movement code directly
function run(p, map, ticks, inp) { for (let i = 0; i < ticks; i++) S.move(p, typeof inp === 'function' ? inp(i) : inp, map, map.pads); }

test('ground speed is 7 m/s; slide boosts and lasts 0.7 s', () => {
  const map = S.MAPS.course, p = S.newPlayer(1, 'a', 'runner', 0);
  Object.assign(p, { x: 0, y: 1, z: 30, yaw: Math.PI });
  run(p, map, 60, { mz: 1, yaw: Math.PI });
  assert.ok(Math.abs(Math.hypot(p.vx, p.vz) - 7) < 1e-6);
  let slideTicks = 0;
  run(p, map, 60, i => ({ mz: 1, yaw: Math.PI, slide: i === 0 }));
  // re-run counting
  Object.assign(p, { z: 30, slideCd: 0, slideT: 0 });
  run(p, map, 30, { mz: 1, yaw: Math.PI });
  for (let i = 0; i < 60; i++) { S.move(p, { mz: 1, yaw: Math.PI, slide: i === 0 }, map, []); if (p.slideT > 0) slideTicks++; }
  assert.ok(Math.abs(slideTicks - 0.7 * 60) <= 1, 'slide ticks ' + slideTicks);
});

test('coyote time and jump buffering are 100 ms', () => {
  const map = { boxes: [{ min: [-5, 0, -5], max: [5, 1, 5], k: 'floor' }], pads: [] };
  // walk off the edge, press jump 5 ticks later: still allowed (coyote)
  const p = S.newPlayer(1, 'a', 'runner', 0);
  Object.assign(p, { x: 0, y: 1, z: 5.2, yaw: Math.PI, onGround: true });
  let left = -1;
  for (let i = 0; i < 30; i++) { S.move(p, { mz: 1, yaw: Math.PI, jump: left >= 0 && i === left + 5 }, map, []); if (!p.onGround && left < 0) left = i; }
  assert.ok(p.vy > 0 || p.y > 1, 'coyote jump happened');
  const q = S.newPlayer(2, 'b', 'runner', 0);
  Object.assign(q, { x: 0, y: 1, z: 5.2, yaw: Math.PI });
  let l2 = -1, jumped = false;
  for (let i = 0; i < 40; i++) { S.move(q, { mz: 1, yaw: Math.PI, jump: l2 >= 0 && i === l2 + 9 }, map, []); if (!q.onGround && l2 < 0) l2 = i; if (q.vy > 5) jumped = true; }
  assert.ok(!jumped, 'no jump after 150 ms');
  // buffer: press jump 4 ticks before landing
  const r = S.newPlayer(3, 'c', 'runner', 0);
  Object.assign(r, { x: 0, y: 1.6, z: 0, vy: 0, onGround: false, sinceGround: 1, jumped: true });
  const ticks = [];
  // fall time from 0.6 m is about 15 ticks: tap jump 4 ticks before touching down
  for (let i = 0; i < 40; i++) { S.move(r, { jump: i === 11, yaw: 0 }, map, []); ticks.push(r.vy); }
  assert.ok(ticks.some(v => v > 6), 'buffered jump fired on landing');
});

test('air strafing gains speed but is held near the 14 m/s soft cap', () => {
  const map = { boxes: [], pads: [] }, p = S.newPlayer(1, 'a', 'runner', 0);
  Object.assign(p, { y: 100, vx: 0, vz: -10, onGround: false, sinceGround: 1, jumped: true });
  let yaw = 0, max = 0;
  for (let i = 0; i < 600; i++) { yaw += 0.03; S.move(p, { mx: 1, yaw }, map, []); p.vy = 0; max = Math.max(max, Math.hypot(p.vx, p.vz)); }
  assert.ok(max > 11, 'gained speed: ' + max.toFixed(2));
  assert.ok(max < 15.5, 'soft cap: ' + max.toFixed(2));
});

test('one wall kick per airtime', () => {
  const map = { boxes: [{ min: [-5, 0, -5], max: [5, 1, 5] }, { min: [0.9, 1, -5], max: [1.5, 9, 5] }], pads: [] };
  const p = S.newPlayer(1, 'a', 'runner', 0);
  Object.assign(p, { x: 0.45, y: 3, vy: 0, onGround: false, sinceGround: 1, jumped: true });
  S.move(p, { jump: true }, map, []);
  assert.ok(p.vy > 5 && p.kickUsed && p.vx < 0, 'kicked away from the wall');
  p.x = 0.45; p.vy = 0;
  S.move(p, { jump: false }, map, []); S.move(p, { jump: true }, map, []);
  assert.ok(p.vy <= 0, 'second kick refused');
});

test('the movement course can be finished', () => {
  const g = new S.Game({ mode: 'course' }), p = g.addPlayer({ name: 'C' });
  let fin = null;
  for (let i = 0; i < 60 * 30 && !fin; i++) {
    const z = p.z, inp = { seq: i + 1, mz: 1, mx: 0, yaw: Math.PI };
    if ((z > 9 && z < 15.3) || (z > 19 && z < 20)) inp.slide = true;
    if (z > 22.05 && z < 22.5 && p.y < 1.1) inp.jump = true;
    if (z > 39 && z < 44 && p.y < 2.9) { inp.mx = 1; if (z > 41.5 && p.onGround) inp.jump = true; if (!p.onGround && p.vy < 2 && !p.kickUsed && Math.abs(p.x) > 2) inp.jump = i % 2 === 0; }
    if (p.y >= 2.9 && z > 49 && z < 50.5) inp.slide = true;
    if (p.y >= 2.9 && z > 53.3 && p.onGround) inp.jump = true;
    g.pushInput(p.id, inp); g.step();
    for (const e of g.events) if (e.k === 'finish') fin = e.time;
    g.events.length = 0;
  }
  assert.ok(fin && fin > 5 && fin < 20, 'finished in ' + fin);
});

test('headshots deal 1.5x and lag compensation rewinds at most 150 ms', () => {
  const { g, p } = solo('ghost');
  const q = g.addPlayer({ name: 'V', cls: 'runner' });
  Object.assign(p, { x: 0, y: 1, z: -30, yaw: Math.PI, pitch: 0 });
  Object.assign(q, { x: 0, y: 1, z: -20, protectT: 0 });
  g.map = { ...g.map, boxes: [] };
  g.history.clear();
  for (let i = 0; i < 20; i++) { g.tick++; g.history.set(q.id, (g.history.get(q.id) || []).concat([{ tick: g.tick, x: 0, y: 1, z: -20, low: false, alive: true }])); }
  // aim at the head
  const o = S.eyeOf(p), dz = q.z - o[2], dy = q.y + S.C.EYE - o[1];
  p.pitch = Math.atan2(dy, Math.abs(dz));
  g.shoot(p, S.CLASSES.ghost.weapon, g.tick);
  assert.strictEqual(q.hp, 100 - Math.round(S.CLASSES.ghost.weapon.dmg * 1.5));
  // q moved away 0.5 s ago: a shot claiming to see that old tick is clamped to 9 ticks back
  q.hp = 100;
  const h = g.history.get(q.id);
  for (const s of h) s.x = s.tick > g.tick - 30 ? 5 : 0;      // q was at x=5 over the whole window
  p.pitch = Math.atan2(1.0 + 1 - o[1], Math.abs(dz));
  g.shoot(p, S.CLASSES.ghost.weapon, g.tick - 30);          // client claims a view 500 ms old where q was at x=0
  assert.strictEqual(q.hp, 100, 'rewind capped, so the stale shot misses');
  assert.strictEqual(S.C.LAGCOMP_MAX_TICKS, 9);
});

test('fire rate is enforced by the server', () => {
  const { g, p } = solo('warden');
  let shots = 0;
  for (let i = 0; i < 60; i++) { g.pushInput(p.id, { seq: i + 1, fire: true, yaw: p.yaw }); g.step(); shots += g.events.filter(e => e.k === 'shot' && e.id === p.id).length; g.events.length = 0; }
  assert.ok(shots <= Math.ceil(1 / S.CLASSES.warden.weapon.cooldown) + 1, 'shots in a second: ' + shots);
});

test('speed check: flooding inputs does not move a player faster', () => {
  const a = solo('runner', 'kiln', 'ffa'), b = solo('runner', 'kiln', 'ffa');
  for (const s of [a, b]) Object.assign(s.p, { x: 15, z: -30, yaw: Math.PI });
  let sa = 0, sb = 0;
  for (let t = 0; t < 60; t++) {
    a.g.pushInput(a.p.id, { seq: ++sa, mz: 1, yaw: Math.PI });
    for (let k = 0; k < 5; k++) b.g.pushInput(b.p.id, { seq: ++sb, mz: 1, yaw: Math.PI });
    a.g.step(); b.g.step();
  }
  const da = a.p.z + 30, db = b.p.z + 30;
  assert.ok(db <= da * 1.15 + 0.5, `honest ${da.toFixed(2)} m, flooder ${db.toFixed(2)} m`);
  assert.ok(b.g.stats.droppedInputs > 0);
});

test('maps: spawns are clear, every node graph is connected, each map has a fall hazard', () => {
  for (const id of S.ARENA_IDS) {
    const m = S.MAPS[id];
    for (const t of m.spawns) for (const s of t) assert.ok(S.freeAt(m, s.x, s.y + 0.01, s.z, S.C.HEIGHT), `${id} spawn ${s.x},${s.z}`);
    for (let i = 1; i < m.nodes.length; i++) assert.ok(S.findPath(m, 0, i).length > 0, `${id} node ${i} reachable`);
    const routes = new Set(m.nodes.map(n => n.route));
    for (const r of ['L', 'M', 'R']) assert.ok(routes.has(r), `${id} route ${r}`);
    assert.ok(m.killY < 0 && m.cps.length === 3);
    assert.ok(Math.max(...m.boxes.map(b => b.max[1])) >= 5, `${id} has height`);
  }
});

test('bot matches run in every mode, with kills, falls and abilities', () => {
  for (const mode of ['ffa', 'tdm', 'cp']) {
    const g = new S.Game({ map: S.ARENA_IDS[['ffa', 'tdm', 'cp'].indexOf(mode)], mode, time: 90, seed: 4 });
    for (let i = 0; i < 8; i++) g.addPlayer({ name: 'B' + i, cls: S.CLASS_IDS[i % 6], bot: true, difficulty: ['easy', 'normal', 'hard'][i % 3] });
    const count = {}, abil = new Set();
    while (g.phase === 'play') { g.step(); for (const e of g.events) { count[e.k] = (count[e.k] || 0) + 1; if (e.k === 'ability') abil.add(e.a); } g.events.length = 0; }
    assert.ok(count.kill > 5, `${mode} kills ${count.kill}`);
    assert.ok(abil.size >= 2, `${mode} abilities ${[...abil]}`);
    const r = g.results();
    assert.strictEqual(r.players.length, 8);
  }
});

test('room fills with bots and gives a joining player a slot', () => {
  const room = new Room({ mode: 'tdm', bots: 7 });
  assert.strictEqual(room.game.players.size, 7);
  const sent = [];
  room.join({ send: m => sent.push(m) }, { name: 'Ann<script>', cls: 'lancer' });
  assert.strictEqual(room.game.players.size, 8);
  const w = sent.find(m => m.t === 'welcome');
  assert.ok(w && room.game.players.get(w.id).name === 'Annscript');
  room.update(0.1);
  assert.ok(sent.some(m => m.t === 'snap' && m.you && m.you.cls === 'lancer'));
});

test('node server: WebSocket handshake, inputs and snapshots', async () => {
  const s = createServer({ bots: 2 });
  await new Promise(r => s.listen(0, r));
  const port = s.server.address().port;
  const ws = new WebSocket(`ws://localhost:${port}/voltline`);
  const got = {};
  let last = null;
  ws.onmessage = e => { const m = JSON.parse(e.data); got[m.t] = (got[m.t] || 0) + 1; if (m.t === 'snap') last = m; };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.send(JSON.stringify({ t: 'hello', name: 'Net', cls: 'breaker' }));
  let seq = 0;
  for (let i = 0; i < 30; i++) { ws.send(JSON.stringify({ t: 'in', i: [{ seq: ++seq, mz: 1, yaw: Math.PI }] })); await new Promise(r => setTimeout(r, 16)); }
  await new Promise(r => setTimeout(r, 300));
  ws.close();
  await new Promise(r => s.close(r));
  assert.strictEqual(got.welcome, 1);
  assert.ok(got.snap > 10);
  assert.ok(last.you.seq >= 25, 'server applied inputs: ' + last.you.seq);
  assert.strictEqual(last.pl.length, 3);
  assert.throws(() => decodeFrames(Buffer.from([0x81, 0x05, 1, 2, 3, 4, 5])), /masked/);
});

test('5 seconds of spawn protection after every spawn', () => {
  const { g, p } = solo('ghost');
  const q = g.addPlayer({ name: 'V', cls: 'runner' });
  assert.strictEqual(q.protectT, S.C.SPAWN_PROTECT);
  g.damage(q, 50, p, {});
  assert.strictEqual(q.hp, 100, 'no damage while protected');
  assert.ok(g.events.some(e => e.k === 'blocked'));
  for (let i = 0; i < 5 * 60 + 2; i++) { g.pushInput(q.id, { seq: i + 1 }); g.pushInput(p.id, { seq: i + 1 }); g.step(); }
  assert.strictEqual(q.protectT, 0);
  g.damage(q, 50, p, {});
  assert.strictEqual(q.hp, 50);
  g.damage(q, 60, p, {});
  assert.ok(!q.alive);
  for (let i = 0; i < 3 * 60 + 2; i++) g.step();
  assert.ok(q.alive && q.protectT > 4.9, 'protected again after respawn');
});
