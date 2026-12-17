// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../games/coil/logic.js');

test('turn buffer holds two turns and blocks reversal', () => {
  const q = [];
  assert.equal(C.queueTurn(q, 'right', 'left'), false);   // instant reversal ignored
  assert.equal(C.queueTurn(q, 'right', 'right'), false);  // repeat ignored
  assert.equal(C.queueTurn(q, 'right', 'down'), true);
  assert.equal(C.queueTurn(q, 'right', 'up'), false);     // reversal of the queued turn
  assert.equal(C.queueTurn(q, 'right', 'left'), true);    // quick corner: down then left
  assert.equal(C.queueTurn(q, 'right', 'up'), false);     // buffer full
  assert.deepEqual(q, ['down', 'left']);
});

test('the snake follows two quick buffered turns on consecutive moves', () => {
  const s = C.newRun('endless', 0, 1);
  s.food = [];
  const h0 = s.snake[s.snake.length - 1];
  C.queueTurn(s.queue, s.dir, 'down'); C.queueTurn(s.queue, 'down', 'left');
  C.step(s); C.step(s);
  const h = s.snake[s.snake.length - 1];
  assert.equal(C.cx(h), C.cx(h0) - 1); assert.equal(C.cy(h), C.cy(h0) + 1);
  assert.equal(s.dead, false);
});

test('25 levels, a boss every fifth, all starts and items on open cells', () => {
  assert.equal(C.LEVELS.length, 25);
  C.LEVELS.forEach((L, i) => {
    assert.equal(!!L.boss, (i + 1) % 5 === 0, `level ${i + 1} boss`);
    const s = C.newRun('level', i, 7);
    for (const c of s.snake) assert.equal(C.solidAt(s, c), null, `level ${i + 1} start`);
    for (const k of L.keys) assert.equal(L.walls[k], 0, `level ${i + 1} key`);
    for (const p of L.portals.flat()) assert.equal(L.walls[p], 0, `level ${i + 1} portal`);
    for (const d of L.doors) for (const c of d.cells) assert.equal(L.walls[c], 0, `level ${i + 1} door sits on a wall`);
    for (const g of L.gates) for (const c of g.cells) assert.equal(L.walls[c], 0, `level ${i + 1} gate sits on a wall`);
    // every key must be reachable from the start (gates count as closed, so this is the strict case)
    // keys may be chained (one door hides the next key): open doors in the order a player could
    let progress = true;
    while (progress) {
      progress = false;
      const ok = C.reachable(s);
      s.keys.forEach((k, ki) => { if (k >= 0 && ok[k]) { s.keys[ki] = -1; for (const d of s.doors) if (d.key === ki) d.open = true; progress = true; } });
    }
    assert.ok(s.keys.every(k => k < 0), `level ${i + 1}: every key reachable`);
  });
});

test('food never spawns somewhere the head cannot reach', () => {
  for (let i = 0; i < C.LEVELS.length; i++) {
    for (let seed = 1; seed <= 20; seed++) {
      const s = C.newRun('level', i, seed);
      for (let k = 0; k < 15; k++) C.spawnFood(s, 'normal');
      const ok = C.reachable(s);
      for (const f of s.food) assert.equal(ok[f.at], 1, `level ${i + 1} seed ${seed}`);
    }
  }
});

test('a closed room keeps food out of it', () => {
  const s = C.newRun('endless', 0, 3);
  // wall off a 3x3 room in the corner; nothing may spawn inside
  for (let x = 1; x <= 5; x++) { s.walls[C.idx(x, 5)] = 1; }
  for (let y = 1; y <= 5; y++) { s.walls[C.idx(5, y)] = 1; }
  s.food = [];
  for (let k = 0; k < 400; k++) C.spawnFood(s, 'normal');
  for (const f of s.food) assert.ok(!(C.cx(f.at) < 5 && C.cy(f.at) < 5), 'food inside the sealed room');
});

test('encircling the boss with the body is detected, an open loop is not', () => {
  const s = C.newRun('level', 4, 1);
  s.boss.pos = C.idx(10, 10);
  // a ring around the 2x2 boss at (10..11, 10..11): perimeter from (9,9) to (12,12)
  const ring = [];
  for (let x = 9; x <= 12; x++) ring.push(C.idx(x, 9));
  for (let y = 10; y <= 12; y++) ring.push(C.idx(12, y));
  for (let x = 11; x >= 9; x--) ring.push(C.idx(x, 12));
  for (let y = 11; y >= 10; y--) ring.push(C.idx(9, y));
  s.snake = ring;
  assert.equal(C.encircled(s), true);
  s.snake = ring.slice(0, -1);   // leave a gap
  assert.equal(C.encircled(s), false);
});

test('eating builds the combo to x5 within 4 s; decaying food fades after 6 s', () => {
  const s = C.newRun('endless', 0, 5);
  const head = () => s.snake[s.snake.length - 1];
  for (let k = 0; k < 6; k++) {
    s.food = [{ at: C.idx(C.cx(head()) + 1, C.cy(head())), kind: 'normal', born: s.t }];
    C.tick(s, 1); C.step(s);
  }
  assert.equal(s.combo, 5);
  C.tick(s, 4.5);
  assert.equal(s.combo, 1);
  s.food = [{ at: 0, kind: 'decay', born: s.t }];
  C.tick(s, 6.1);
  assert.equal(s.food.length, 0);
});

test('prism shortens by 4 but never below 3; dash costs 3 and passes one wall', () => {
  const s = C.newRun('endless', 0, 9);
  s.grow = 8; for (let k = 0; k < 8; k++) { s.food = []; C.step(s); }
  const before = s.snake.length;
  const h = s.snake[s.snake.length - 1];
  s.food = [{ at: C.idx(C.cx(h) + 1, C.cy(h)), kind: 'prism', born: s.t }];
  C.step(s);
  assert.equal(s.snake.length, before - 4);
  const len = s.snake.length;
  assert.equal(C.dash(s), true);
  assert.equal(s.snake.length, len - 3);
  // drive into the right border: the dash phases through and wraps to the left side
  s.food = [];
  let guard = 0;
  while (C.cx(s.snake[s.snake.length - 1]) < 22 && guard++ < 30) C.step(s);
  C.step(s); C.step(s);
  assert.equal(s.dead, false);
  assert.equal(s.phase, 0);
});

test('every level can be cleared by a simple pathfinding bot (non-boss levels)', () => {
  // greedy BFS bot: proves goals are reachable with doors, gates and portals in play
  for (let i = 0; i < 25; i++) {
    if (C.LEVELS[i].boss) continue;
    let cleared = false;
    for (let seed = 1; seed <= 10 && !cleared; seed++) {
      const s = C.newRun('level', i, seed);
      for (let m = 0; m < 6000 && !s.dead && !s.won; m++) {
        const targets = s.keys.filter(k => k >= 0).concat(s.food.map(f => f.at));
        let d = bfsDir(s, targets);
        // don't steer into a pocket smaller than the snake; otherwise take the roomiest safe turn
        const room = dd => space(s, dd);
        if (!d || room(d) < s.snake.length + 2) {
          const opts = Object.keys(C.DIRS).filter(x => x !== C.OPP[s.dir]).map(x => [x, room(x)]).sort((a, b) => b[1] - a[1]);
          if (opts.length && opts[0][1] > 0 && (!d || opts[0][1] > room(d))) d = opts[0][0];
        }
        if (d && d !== C.OPP[s.dir]) { s.queue.length = 0; s.queue.push(d); }
        C.tick(s, 1 / C.speedOf(s)); C.step(s);
      }
      cleared = s.won;
    }
    assert.ok(cleared, `level ${i + 1} not cleared by the bot`);
  }
});

function space(s, d) {
  const head = s.snake[s.snake.length - 1], [dx, dy] = C.DIRS[d], nx = C.cx(head) + dx, ny = C.cy(head) + dy;
  if (nx < 0 || ny < 0 || nx >= C.N || ny >= C.N) return 0;
  const start = C.idx(nx, ny), body = new Set(s.snake.slice(1));
  if (C.solidAt(s, start) || body.has(start)) return 0;
  const seen = new Set([start]), q = [start];
  while (q.length && seen.size < 200) {
    const c = q.pop();
    for (const [ex, ey] of Object.values(C.DIRS)) {
      const x = C.cx(c) + ex, y = C.cy(c) + ey;
      if (x < 0 || y < 0 || x >= C.N || y >= C.N) continue;
      const n = C.idx(x, y);
      if (seen.has(n) || C.solidAt(s, n) || body.has(n)) continue;
      seen.add(n); q.push(n);
    }
  }
  return seen.size;
}
function bfsDir(s, targets) {
  const head = s.snake[s.snake.length - 1], body = new Set(s.snake.slice(1)), want = new Set(targets);
  const prev = new Map([[head, null]]), q = [head];
  while (q.length) {
    const c = q.shift();
    if (want.has(c)) { let x = c; while (prev.get(x) !== head && prev.get(x) !== null) x = prev.get(x); return dirOf(head, x, s); }
    for (const [name, [dx, dy]] of Object.entries(C.DIRS)) {
      const nx = C.cx(c) + dx, ny = C.cy(c) + dy;
      if (nx < 0 || ny < 0 || nx >= C.N || ny >= C.N) continue;
      let n = C.idx(nx, ny);
      if (C.solidAt(s, n) || body.has(n)) continue;
      const p = s.portals.find(pp => pp[0] === n || pp[1] === n);
      const land = p ? (p[0] === n ? p[1] : p[0]) : n;
      if (prev.has(land) || body.has(land)) continue;
      prev.set(land, c); q.push(land);
      if (p) dirCache.set(land, n);
    }
  }
  return null;
}
const dirCache = new Map();
function dirOf(from, to, s) {
  const via = dirCache.get(to) ?? to;
  const dx = C.cx(via) - C.cx(from), dy = C.cy(via) - C.cy(from);
  return dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up';
}

test('ghost data packs and unpacks', () => {
  const a = [0, 5, 575, 300, 36];
  assert.deepEqual(C.unpack(C.pack(a)), a);
});

test('campaign obstacles: blobs from level 2, bugs from level 6, never on boss boards or level 1', () => {
  assert.equal(C.newRun('level', 0, 1).nextObstacleAt, Infinity);
  assert.equal(C.newRun('level', 4, 1).nextObstacleAt, Infinity);       // boss
  const s = C.newRun('level', 6, 3);
  for (let k = 0; k < 6; k++) C.addObstacle(s);
  assert.ok(s.blobs.length >= 2, 'blobs ' + s.blobs.length);
  assert.ok(s.sparks.some(p => p.bug), 'a bug appeared');
  for (const b of s.blobs) assert.equal(s.walls[b], 1);
  const head = s.snake[s.snake.length - 1];
  for (const b of s.blobs) assert.ok(Math.abs(C.cx(b) - C.cx(head)) + Math.abs(C.cy(b) - C.cy(head)) >= 6);
  // all food stays reachable
  const ok = C.reachable(s);
  for (const f of s.food) assert.ok(ok[f.at]);
});

test('power-ups: shield saves one crash, double scores twice, slow lowers speed, magnet pulls food', () => {
  const s = C.newRun('level', 0, 2);
  s.shield = 1;
  s.dir = 'left'; s.queue = [];
  C.step(s); C.step(s);                                   // straight back into its own body
  assert.ok(!s.dead, 'shield saved the crash');
  assert.equal(s.shield, 0);
  const w = C.newRun('level', 0, 2);                       // head at x=4 facing left toward the border
  w.dir = 'up'; C.step(w); w.dir = 'left'; w.shield = 1;
  for (let k = 0; k < 4 && !w.dead; k++) C.step(w);
  assert.ok(!w.dead, 'shield got it past the wall (phasing, like a dash)');
  assert.equal(w.shield, 0);
  const t = C.newRun('endless', 0, 4), v = C.speedOf(t);
  t.slow = 3; assert.ok(C.speedOf(t) < v);
  t.double = 5; t.food = [{ at: C.idx(C.cx(t.snake[3]) + 1, C.cy(t.snake[3])), kind: 'normal', born: 0 }];
  t.dir = 'right'; C.step(t);
  assert.equal(t.score, 20);
  const m = C.newRun('endless', 0, 5), h = m.snake[m.snake.length - 1];
  m.food = [{ at: C.idx(C.cx(h) + 5, C.cy(h)), kind: 'normal', born: 0 }];
  m.magnet = 5; m.dir = 'up'; C.step(m);
  const nh = m.snake[m.snake.length - 1], f = m.food[0];
  assert.ok(Math.abs(C.cx(f.at) - C.cx(nh)) + Math.abs(C.cy(f.at) - C.cy(nh)) <= 5, 'food moved closer');
  const p = C.newRun('endless', 0, 6);
  p.food = [{ at: C.idx(C.cx(p.snake[3]) + 1, C.cy(p.snake[3])), kind: 'power', p: 'magnet', born: 0 }];
  p.dir = 'right'; C.step(p);
  assert.equal(p.magnet, C.POWER_TIME.magnet);
  C.tick(p, C.POWER_LIFE + 1);
  assert.ok(!p.food.some(x => x.kind === 'power'));
});
