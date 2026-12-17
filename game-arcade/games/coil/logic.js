// Coil rules with no page code: board, snake, food, levels, bosses. Tested in tests/coil.test.js.
(function (root) {
  'use strict';
  const N = 24, CELLS = N * N;
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const idx = (x, y) => y * N + x, cx = i => i % N, cy = i => (i / N) | 0;

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- turn buffer: two turns, no instant reversal ----------
  /** Queue a turn. Compares against the last queued direction (or the current one), so a quick
   *  right-then-down corner registers both turns, and a reversal or repeat is ignored. */
  function queueTurn(queue, current, dir) {
    if (queue.length >= 2) return false;
    const last = queue.length ? queue[queue.length - 1] : current;
    if (dir === last || dir === OPP[last]) return false;
    queue.push(dir); return true;
  }

  // ---------- levels ----------
  // Each level is built from a few helpers so 25 boards stay readable.
  function blank() { return { walls: new Uint8Array(CELLS), portals: [], gates: [], doors: [], keys: [], start: { x: 4, y: 12, dir: 'right' } }; }
  function rect(L, x, y, w, h) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < N && j < N) L.walls[idx(i, j)] = 1; }
  function border(L, gaps = []) {
    rect(L, 0, 0, N, 1); rect(L, 0, N - 1, N, 1); rect(L, 0, 0, 1, N); rect(L, N - 1, 0, 1, N);
    for (const [x, y] of gaps) L.walls[idx(x, y)] = 0;
  }
  const clear = (L, x, y, w = 1, h = 1) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) L.walls[idx(i, j)] = 0; };
  const portal = (L, a, b) => L.portals.push([idx(...a), idx(...b)]);
  /** A gate: cells that are solid for `on` moves then open for `off` moves (offset by `phase`). */
  const gate = (L, cells, on, off, phase = 0) => { for (const c of cells) L.walls[idx(...c)] = 0; L.gates.push({ cells: cells.map(c => idx(...c)), on, off, phase }); };
  const line = (x, y, dx, dy, n) => Array.from({ length: n }, (_, k) => [x + dx * k, y + dy * k]);
  /** A locked door (wall cells) that opens when its key is picked up. */
  const door = (L, cells, key) => { for (const c of cells) L.walls[idx(...c)] = 0; L.doors.push({ cells: cells.map(c => idx(...c)), key: L.keys.length }); L.keys.push(idx(...key)); };

  const LEVELS = [];
  function level(name, opts, build) { const L = blank(); border(L); build(L); Object.assign(L, { name, goal: 12, speed: 8, par: 60, boss: null }, opts); LEVELS.push(L); }

  level('Power On', { goal: 8, par: 35 }, () => {});
  level('Capacitor', { goal: 10, par: 45 }, L => rect(L, 10, 10, 4, 4));
  level('Four Chips', { goal: 12, par: 55 }, L => { rect(L, 6, 6, 3, 3); rect(L, 15, 6, 3, 3); rect(L, 6, 15, 3, 3); rect(L, 15, 15, 3, 3); });
  level('Crossed Traces', { goal: 12, par: 55, speed: 9 }, L => { rect(L, 11, 3, 2, 18); rect(L, 3, 11, 18, 2); clear(L, 11, 7, 2, 2); clear(L, 11, 15, 2, 2); clear(L, 7, 11, 2, 2); clear(L, 15, 11, 2, 2); L.start = { x: 4, y: 5, dir: 'right' }; });
  level('Boss: The Core', { goal: 0, par: 90, speed: 8, boss: { hp: 3, size: 2, every: 8 } }, () => {});
  level('Jumper', { goal: 12, par: 55, speed: 9 }, L => { rect(L, 11, 1, 2, 22); portal(L, [6, 4], [17, 19]); portal(L, [6, 19], [17, 4]); L.start = { x: 3, y: 12, dir: 'right' }; });
  level('Relay', { goal: 14, par: 60, speed: 9 }, L => { rect(L, 1, 8, 22, 1); rect(L, 1, 15, 22, 1); portal(L, [3, 4], [20, 19]); portal(L, [20, 4], [3, 19]); portal(L, [12, 11], [12, 12]); L.start = { x: 4, y: 11, dir: 'right' }; });
  level('Clock Gate', { goal: 12, par: 60, speed: 9 }, L => { rect(L, 1, 11, 22, 2); clear(L, 9, 11, 6, 2); gate(L, [...line(9, 11, 1, 0, 6), ...line(9, 12, 1, 0, 6)], 24, 24); L.start = { x: 4, y: 5, dir: 'right' }; });
  level('Locked Bus', { goal: 12, par: 70, speed: 9 }, L => { rect(L, 12, 1, 1, 22); door(L, line(12, 10, 0, 1, 4), [5, 18]); L.start = { x: 3, y: 4, dir: 'right' }; });
  level('Boss: Twin Fuse', { goal: 0, par: 110, speed: 9, boss: { hp: 4, size: 2, every: 6 } }, L => { rect(L, 5, 5, 2, 2); rect(L, 17, 5, 2, 2); rect(L, 5, 17, 2, 2); rect(L, 17, 17, 2, 2); });
  level('Corridors', { goal: 14, par: 70, speed: 10 }, L => { for (let k = 0; k < 4; k++) { rect(L, 1 + (k % 2) * 4, 5 + k * 4, 18, 1); } L.start = { x: 3, y: 2, dir: 'right' }; });
  level('Gate Array', { goal: 14, par: 70, speed: 10 }, L => { for (let k = 0; k < 3; k++) { rect(L, 6 + k * 6, 1, 1, 22); clear(L, 6 + k * 6, 10, 1, 4); gate(L, line(6 + k * 6, 10, 0, 1, 4), 16, 16, k * 10); } portal(L, [3, 3], [21, 20]); L.start = { x: 2, y: 12, dir: 'down' }; });
  level('Key Ring', { goal: 14, par: 80, speed: 10 }, L => { rect(L, 6, 6, 12, 1); rect(L, 6, 17, 12, 1); rect(L, 6, 6, 1, 12); rect(L, 17, 6, 1, 12); door(L, line(11, 6, 1, 0, 2), [3, 20]); door(L, line(11, 17, 1, 0, 2), [20, 3]); L.start = { x: 3, y: 3, dir: 'right' }; });
  level('Spiral Inductor', { goal: 14, par: 80, speed: 10 }, L => { rect(L, 3, 3, 18, 1); rect(L, 20, 3, 1, 17); rect(L, 6, 19, 15, 1); rect(L, 6, 7, 1, 13); rect(L, 6, 7, 11, 1); rect(L, 16, 7, 1, 9); rect(L, 10, 15, 7, 1); L.start = { x: 2, y: 22, dir: 'right' }; });
  level('Boss: Phase Core', { goal: 0, par: 120, speed: 10, boss: { hp: 4, size: 2, every: 5, hop: true } }, L => { portal(L, [2, 2], [21, 21]); portal(L, [21, 2], [2, 21]); });
  level('Narrow Lanes', { goal: 16, par: 80, speed: 11 }, L => { for (let k = 0; k < 5; k++) { rect(L, 4 + k * 4, 1, 1, 22); clear(L, 4 + k * 4, k % 2 ? 2 : 19, 1, 3); } gate(L, line(12, 10, 0, 1, 3), 10, 20); L.start = { x: 2, y: 12, dir: 'up' }; });
  level('Portal Grid', { goal: 16, par: 80, speed: 11 }, L => { rect(L, 1, 11, 22, 2); rect(L, 11, 1, 2, 22); portal(L, [5, 5], [18, 18]); portal(L, [18, 5], [5, 18]); portal(L, [8, 8], [15, 8]); portal(L, [8, 15], [15, 15]); L.start = { x: 3, y: 3, dir: 'right' }; });
  level('Vault Doors', { goal: 16, par: 90, speed: 11 }, L => { rect(L, 8, 1, 1, 22); rect(L, 15, 1, 1, 22); door(L, line(8, 11, 0, 1, 2), [4, 20]); door(L, line(15, 11, 0, 1, 2), [11, 3]); gate(L, line(11, 12, 1, 0, 2), 20, 20); L.start = { x: 3, y: 3, dir: 'down' }; });
  level('Rooms', { goal: 16, par: 90, speed: 11 }, L => { rect(L, 1, 8, 22, 1); rect(L, 1, 16, 22, 1); rect(L, 8, 1, 1, 22); rect(L, 16, 1, 1, 22); for (const [x, y] of [[4, 8], [19, 8], [8, 4], [8, 19], [12, 16], [16, 12], [4, 16], [16, 4], [19, 16], [12, 8]]) clear(L, x, y); L.start = { x: 3, y: 3, dir: 'right' }; });
  level('Boss: Twin Cores', { goal: 0, par: 140, speed: 11, boss: { hp: 5, size: 2, every: 5 } }, L => { rect(L, 11, 4, 2, 4); rect(L, 11, 16, 2, 4); gate(L, line(4, 11, 1, 0, 4), 18, 18); gate(L, line(16, 12, 1, 0, 4), 18, 18, 18); });
  level('Short Circuit', { goal: 18, par: 90, speed: 12 }, L => { for (let k = 0; k < 6; k++) rect(L, 3 + k * 3, 3 + (k % 2) * 6, 1, 12); portal(L, [21, 2], [2, 21]); L.start = { x: 2, y: 2, dir: 'down' }; });
  level('Breaker Panel', { goal: 18, par: 100, speed: 12 }, L => { for (let k = 0; k < 4; k++) { rect(L, 2, 4 + k * 5, 20, 1); clear(L, k % 2 ? 3 : 19, 4 + k * 5, 2, 1); } gate(L, line(11, 9, 1, 0, 2), 12, 12); door(L, line(11, 14, 1, 0, 2), [20, 21]); L.start = { x: 2, y: 2, dir: 'right' }; });
  level('Feedback Loop', { goal: 18, par: 100, speed: 12 }, L => { rect(L, 5, 5, 14, 14); clear(L, 6, 6, 12, 12); rect(L, 9, 9, 6, 6); portal(L, [7, 7], [16, 16]); portal(L, [2, 12], [12, 2]); clear(L, 11, 5, 2, 1); clear(L, 5, 11, 1, 2); clear(L, 18, 11, 1, 2); clear(L, 11, 18, 2, 1); L.start = { x: 2, y: 3, dir: 'right' }; });
  level('Overclock', { goal: 20, par: 100, speed: 13 }, L => { rect(L, 7, 7, 2, 10); rect(L, 15, 7, 2, 10); gate(L, line(9, 11, 1, 0, 6), 8, 8); gate(L, line(9, 12, 1, 0, 6), 8, 8, 8); L.start = { x: 3, y: 3, dir: 'right' }; });
  level('Boss: Mainframe', { goal: 0, par: 160, speed: 12, boss: { hp: 6, size: 2, every: 4, hop: true } }, L => { rect(L, 5, 5, 3, 1); rect(L, 16, 5, 3, 1); rect(L, 5, 18, 3, 1); rect(L, 16, 18, 3, 1); portal(L, [2, 12], [21, 12]); gate(L, line(11, 2, 0, 1, 3), 20, 20); gate(L, line(12, 19, 0, 1, 3), 20, 20, 20); });

  // ---------- run state ----------
  /** mode 'level' (index into LEVELS) or 'endless'. */
  function newRun(mode, levelIndex, seed) {
    const L = mode === 'level' ? LEVELS[levelIndex] : endlessLevel();
    const s = {
      mode, levelIndex, L, seed, r: rng(seed), t: 0, moves: 0,
      walls: Uint8Array.from(L.walls), gates: L.gates.map(g => ({ ...g })), doors: L.doors.map(d => ({ ...d, open: false })),
      keys: L.keys.slice(), keysTaken: 0, portals: L.portals.slice(),
      snake: [], dir: L.start.dir, queue: [], grow: 0,
      food: [], eaten: 0, score: 0, combo: 1, lastEat: -99, bestCombo: 1,
      dash: 0, phase: 0, dashes: 0, speedBase: L.speed, dead: false, won: false, cause: '',
      boss: null, hazards: [], sparks: [], nextHazardAt: 10, path: [], lens: [], events: [],
      blobs: [], nextObstacleAt: mode === 'level' && levelIndex >= 1 && !L.boss ? 4 : Infinity, obstacles: 0,
      shield: 0, guard: 0, magnet: 0, slow: 0, double: 0, powers: 0,
    };
    const { x, y, dir } = L.start, [dx, dy] = DIRS[dir];
    // the body trails behind the head; any segment that would sit in a wall starts coiled on the head cell
    for (let k = 3; k >= 0; k--) {
      const tx = x - dx * k, ty = y - dy * k;
      s.snake.push(tx >= 0 && ty >= 0 && tx < N && ty < N && !L.walls[idx(tx, ty)] ? idx(tx, ty) : idx(x, y));
    }
    if (L.boss) s.boss = { hp: L.boss.hp, max: L.boss.hp, size: L.boss.size, every: L.boss.every, hop: !!L.boss.hop, pos: idx(14, 6), cool: 0, hits: 0 };
    if (s.boss) placeBoss(s, true);
    spawnFood(s, 'normal');
    return s;
  }
  function endlessLevel() { const L = blank(); border(L); Object.assign(L, { name: 'Endless', goal: Infinity, speed: 8, par: 0, boss: null }); return L; }

  const speedOf = s => Math.min(16, s.speedBase + s.eaten * 0.2) * (s.dash > 0 ? 1.8 : 1) * (s.slow > 0 ? 0.65 : 1);

  // ---------- power-ups ----------
  const POWERS = ['shield', 'magnet', 'slow', 'double'];
  const POWER_TIME = { magnet: 8, slow: 6, double: 10 };      // seconds; a shield lasts until it saves you
  const POWER_LIFE = 8;                                        // a power-up on the board fades after this long

  function gateSolid(g, moves) { const p = (moves + g.phase) % (g.on + g.off); return p < g.on; }
  function solidAt(s, i) {
    if (s.walls[i]) return 'wall';
    for (const d of s.doors) if (!d.open && d.cells.includes(i)) return 'door';
    for (const g of s.gates) if (g.cells.includes(i) && gateSolid(g, s.moves)) return 'gate';
    return null;
  }
  function bossCells(s) {
    if (!s.boss) return [];
    const out = [], x0 = cx(s.boss.pos), y0 = cy(s.boss.pos);
    for (let j = 0; j < s.boss.size; j++) for (let i = 0; i < s.boss.size; i++) out.push(idx(x0 + i, y0 + j));
    return out;
  }

  /** Cells the head can reach right now, walking around walls, closed doors, gates (treated as
   *  closed whatever their timing) and the snake's body. Food only ever spawns in one of these. */
  function reachable(s) {
    const seen = new Uint8Array(CELLS), body = new Set(s.snake.slice(1)), boss = new Set(bossCells(s));
    const head = s.snake[s.snake.length - 1], q = [head];
    const blocked = i => s.walls[i] || body.has(i) || boss.has(i) || s.doors.some(d => !d.open && d.cells.includes(i)) || s.gates.some(g => g.cells.includes(i));
    seen[head] = 1;
    while (q.length) {
      const c = q.pop(), x = cx(c), y = cy(c);
      const next = [];
      for (const [dx, dy] of Object.values(DIRS)) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < N && ny < N) next.push(idx(nx, ny)); }
      for (const p of s.portals) { if (p[0] === c) next.push(p[1]); if (p[1] === c) next.push(p[0]); }
      for (const n of next) if (!seen[n] && !blocked(n)) { seen[n] = 1; q.push(n); }
    }
    seen[head] = 0;
    return seen;
  }
  function spawnFood(s, kind) {
    const ok = reachable(s), taken = new Set([...s.food.map(f => f.at), ...s.keys.filter(k => k >= 0), ...s.portals.flat(), ...s.sparks.map(p => p.at)]);
    const cand = [];
    for (let i = 0; i < CELLS; i++) if (ok[i] && !taken.has(i)) cand.push(i);
    if (!cand.length) return false;
    const at = cand[Math.floor(s.r() * cand.length)];
    s.food.push({ at, kind, born: s.t });
    return true;
  }
  function placeBoss(s, first) {
    const ok = reachable(s), head = s.snake[s.snake.length - 1], size = s.boss.size, cand = [];
    for (let y = 2; y < N - 2 - size; y++) for (let x = 2; x < N - 2 - size; x++) {
      let fine = true;
      for (let j = -1; j <= size && fine; j++) for (let i = -1; i <= size && fine; i++) { const c = idx(x + i, y + j); if (s.walls[c] || s.snake.includes(c) || s.portals.flat().includes(c) || s.gates.some(g => g.cells.includes(c))) fine = false; }
      if (!fine || !ok[idx(x, y)]) continue;
      if (Math.abs(x - cx(head)) + Math.abs(y - cy(head)) < (first ? 8 : 6)) continue;
      cand.push(idx(x, y));
    }
    if (cand.length) s.boss.pos = cand[Math.floor(s.r() * cand.length)];
  }
  /** The boss is encircled when the region around it, bounded by the snake's body and walls, is
   *  closed and holds at most 60 cells: a loop of your own body around it. */
  function encircled(s) {
    if (!s.boss) return false;
    const body = new Set(s.snake), seen = new Uint8Array(CELLS), start = bossCells(s), q = start.slice();
    for (const c of start) seen[c] = 1;
    let count = 0, touchesBody = false;
    while (q.length) {
      const c = q.pop(); count++;
      if (count > 60) return false;
      const x = cx(c), y = cy(c);
      for (const [dx, dy] of Object.values(DIRS)) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) return false;
        const n = idx(nx, ny);
        if (seen[n]) continue;
        if (body.has(n)) { touchesBody = true; continue; }
        if (s.walls[n]) continue;
        seen[n] = 1; q.push(n);
      }
      for (const p of s.portals) if (p[0] === c || p[1] === c) return false;   // a portal is a way out
    }
    return touchesBody;
  }

  // ---------- one move ----------
  function step(s) {
    if (s.dead || s.won) return;
    if (s.queue.length) s.dir = s.queue.shift();
    s.moves++;
    const head = s.snake[s.snake.length - 1], [dx, dy] = DIRS[s.dir];
    let nx = cx(head) + dx, ny = cy(head) + dy;
    let n = nx >= 0 && ny >= 0 && nx < N && ny < N ? idx(nx, ny) : -1;
    let hit = n < 0 ? 'wall' : solidAt(s, n);
    if (hit && s.dash > 0 && s.phase > 0) {
      // phase through one wall: skip ahead along the direction (wrapping at the edge) to the first open cell
      for (let k = 1; k <= 4; k++) {
        const tx = (cx(head) + dx * k + N) % N, ty = (cy(head) + dy * k + N) % N, t = idx(tx, ty);
        if (!solidAt(s, t)) { n = t; hit = null; s.phase = 0; s.events.push({ k: 'phase' }); break; }
      }
    }
    if (hit && s.shield > 0) {
      // the shield takes the crash: phase through a thin wall, otherwise swerve to a free side
      s.shield = 0; s.guard = 4; s.events.push({ k: 'shield' });
      for (let k = 1; k <= 4 && hit; k++) {
        const tx = (cx(head) + dx * k + N) % N, ty = (cy(head) + dy * k + N) % N, t = idx(tx, ty);
        if (!solidAt(s, t)) { n = t; hit = null; }
      }
      if (hit) for (const d of [Object.keys(DIRS).find(k => DIRS[k][0] === -dy && DIRS[k][1] === dx), Object.keys(DIRS).find(k => DIRS[k][0] === dy && DIRS[k][1] === -dx)]) {
        const [ex, ey] = DIRS[d], tx = cx(head) + ex, ty = cy(head) + ey;
        if (tx >= 0 && ty >= 0 && tx < N && ty < N && !solidAt(s, idx(tx, ty)) && !s.snake.includes(idx(tx, ty))) { s.dir = d; s.queue.length = 0; n = idx(tx, ty); hit = null; break; }
      }
      if (hit) return;          // boxed in: hold still for a move instead of crashing
    }
    if (hit) return die(s, hit);
    const p = s.portals.find(pp => pp[0] === n || pp[1] === n);
    if (p) { n = p[0] === n ? p[1] : p[0]; s.events.push({ k: 'portal' }); }
    const tailMoves = s.grow <= 0;
    const bodyCheck = tailMoves ? s.snake.slice(1) : s.snake;
    const crash = bodyCheck.includes(n) ? 'self' : bossCells(s).includes(n) ? 'boss' : s.sparks.some(sp => sp.at === n) ? 'spark' : null;
    if (crash === 'boss') return die(s, 'boss');                       // the core is solid, shield or not
    if (crash && s.guard <= 0 && s.shield > 0) { s.shield = 0; s.guard = 4; s.events.push({ k: 'shield' }); }
    else if (crash && s.guard <= 0) return die(s, crash);
    if (s.guard > 0) s.guard--;
    s.snake.push(n);
    if (s.grow > 0) s.grow--; else s.snake.shift();
    s.path.push(n); s.lens.push(s.snake.length);
    // keys
    const ki = s.keys.indexOf(n);
    if (ki >= 0) { s.keys[ki] = -1; s.keysTaken++; for (const d of s.doors) if (d.key === ki) d.open = true; s.events.push({ k: 'key' }); }
    // food
    const fi = s.food.findIndex(f => f.at === n);
    if (fi >= 0) eat(s, s.food.splice(fi, 1)[0]);
    // boss
    if (s.boss) bossStep(s);
    // endless hazards
    for (const sp of s.sparks) moveSpark(s, sp);
    if (s.magnet > 0) pullFood(s, n);
    if (s.sparks.some(sp => sp.at === n) && s.guard <= 0) {
      if (s.shield > 0) { s.shield = 0; s.guard = 4; s.events.push({ k: 'shield' }); } else return die(s, 'spark');
    }
  }
  /** Magnet: food within 6 cells slides one cell toward the head each move. */
  function pullFood(s, head) {
    const busy = new Set([...s.snake, ...s.food.map(f => f.at), ...s.portals.flat(), ...s.keys.filter(k => k >= 0)]);
    for (const f of s.food) {
      const fx = cx(f.at), fy = cy(f.at), hx = cx(head), hy = cy(head), d = Math.abs(fx - hx) + Math.abs(fy - hy);
      if (d > 6 || d <= 1) continue;
      const opts = Math.abs(fx - hx) >= Math.abs(fy - hy) ? [[Math.sign(hx - fx), 0], [0, Math.sign(hy - fy)]] : [[0, Math.sign(hy - fy)], [Math.sign(hx - fx), 0]];
      for (const [mx, my] of opts) {
        if (!mx && !my) continue;
        const t = idx(fx + mx, fy + my);
        if (solidAt(s, t) || busy.has(t)) continue;
        busy.delete(f.at); f.at = t; busy.add(t); break;
      }
    }
  }
  function eat(s, f) {
    const within = s.t - s.lastEat <= 4;
    s.combo = within ? Math.min(5, s.combo + 1) : 1;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    s.lastEat = s.t;
    let base = 10;
    if (f.kind === 'normal') { s.grow += 1; s.eaten++; }
    else if (f.kind === 'decay') { s.grow += 5; s.eaten++; base = Math.max(10, Math.round(50 * (1 - (s.t - f.born) / 6))); }
    else if (f.kind === 'prism') { const cut = Math.min(4, s.snake.length - 3); s.snake.splice(0, Math.max(0, cut)); base = 20; }
    else if (f.kind === 'power') {
      base = 15; s.powers++;
      if (f.p === 'shield') s.shield = 1; else s[f.p] = POWER_TIME[f.p];
      s.events.push({ k: 'power', p: f.p, at: f.at });
    }
    const pts = base * s.combo * (s.double > 0 ? 2 : 1);
    s.score += pts;
    s.events.push({ k: 'eat', kind: f.kind, pts, at: f.at, combo: s.combo });
    if (f.kind === 'normal' || f.kind === 'decay') {
      if (!s.food.some(x => x.kind === 'normal')) spawnFood(s, 'normal');
      // a bonus now and then: decaying (+5) or prism (shortens)
      const roll = s.r();
      if (roll < 0.22 && !s.food.some(x => x.kind === 'decay')) spawnFood(s, 'decay');
      else if (roll > 0.86 && s.snake.length > 9 && !s.food.some(x => x.kind === 'prism')) spawnFood(s, 'prism');
      // a power-up now and then
      if (s.r() < 0.16 && !s.food.some(x => x.kind === 'power') && spawnFood(s, 'power')) s.food[s.food.length - 1].p = POWERS[Math.floor(s.r() * POWERS.length)];
    }
    if (s.eaten >= s.nextObstacleAt && !s.won) { addObstacle(s); s.nextObstacleAt += 4; }
    if (s.mode === 'level' && s.L.goal && s.eaten >= s.L.goal) { s.won = true; s.events.push({ k: 'clear' }); }
    if (s.mode === 'endless' && s.eaten >= s.nextHazardAt) { addHazard(s); s.nextHazardAt += 10; }
  }
  function bossStep(s) {
    const b = s.boss;
    if (encircled(s)) {
      b.hp--; b.hits++; s.score += 250 * s.combo; s.events.push({ k: 'bossHit', hp: b.hp, at: b.pos });
      if (b.hp <= 0) { s.won = true; s.events.push({ k: 'clear' }); return; }
      placeBoss(s, false); return;
    }
    if (++b.cool < b.every) return;
    b.cool = 0;
    if (b.hop && s.r() < 0.25) { placeBoss(s, false); return; }
    // drift one cell toward open space, away from the head
    const head = s.snake[s.snake.length - 1], opts = [];
    for (const [dx, dy] of Object.values(DIRS)) {
      const nx = cx(b.pos) + dx, ny = cy(b.pos) + dy;
      if (nx < 1 || ny < 1 || nx + b.size > N - 1 || ny + b.size > N - 1) continue;
      let ok = true;
      for (let j = 0; j < b.size && ok; j++) for (let i = 0; i < b.size && ok; i++) { const c = idx(nx + i, ny + j); if (solidAt(s, c) || s.snake.includes(c)) ok = false; }
      if (!ok) continue;
      const d = Math.abs(nx - cx(head)) + Math.abs(ny - cy(head));
      opts.push({ p: idx(nx, ny), w: d + s.r() * 6 });
    }
    if (opts.length) { opts.sort((a, c) => c.w - a.w); b.pos = opts[0].p; }
  }
  /** Campaign obstacles: from level 2 every 4 food drops a solder blob (a one-cell wall); from level 6
   *  every other one is a roaming bug instead (at most 2 bugs). Never next to the head. */
  function addObstacle(s) {
    const bug = s.levelIndex >= 5 && s.obstacles % 2 === 1 && s.sparks.length < 2;
    s.obstacles++;
    const head = s.snake[s.snake.length - 1], ok = reachable(s);
    const busy = new Set([...s.snake, ...s.food.map(f => f.at), ...s.portals.flat(), ...s.keys.filter(k => k >= 0), ...s.sparks.map(p => p.at)]);
    for (const g of s.gates) for (const c of g.cells) busy.add(c);
    for (const d of s.doors) for (const c of d.cells) busy.add(c);
    const cand = [];
    for (let i = 0; i < CELLS; i++) {
      if (!ok[i] || busy.has(i)) continue;
      const x = cx(i), y = cy(i);
      if (Math.abs(x - cx(head)) + Math.abs(y - cy(head)) < 6) continue;
      // keep corridors open: a blob only goes where all four neighbours are open floor
      if (!bug && Object.values(DIRS).some(([dx, dy]) => s.walls[idx(x + dx, y + dy)])) continue;
      cand.push(i);
    }
    if (!cand.length) return;
    const at = cand[Math.floor(s.r() * cand.length)];
    if (bug) s.sparks.push({ at, dx: s.r() < 0.5 ? 1 : -1, dy: s.r() < 0.5 ? 1 : -1, slow: 0, bug: true });
    else { s.walls[at] = 1; s.blobs.push(at); }
    s.events.push({ k: 'obstacle', kind: bug ? 'bug' : 'blob', at });
    const reach = reachable(s);
    for (const f of s.food.slice()) if (!reach[f.at]) { s.food.splice(s.food.indexOf(f), 1); if (spawnFood(s, f.kind)) Object.assign(s.food[s.food.length - 1], { p: f.p, born: f.born }); }
  }
  const HAZARDS = ['pillar', 'spark', 'gate', 'portal'];
  function addHazard(s) {
    const kind = HAZARDS[s.hazards.length % HAZARDS.length];
    s.hazards.push(kind);
    const head = s.snake[s.snake.length - 1], far = () => {
      for (let tries = 0; tries < 200; tries++) {
        const x = 2 + Math.floor(s.r() * (N - 5)), y = 2 + Math.floor(s.r() * (N - 5));
        if (Math.abs(x - cx(head)) + Math.abs(y - cy(head)) < 7) continue;
        let ok = true;
        for (let j = -1; j < 3 && ok; j++) for (let i = -1; i < 3 && ok; i++) { const c = idx(x + i, y + j); if (s.walls[c] || s.snake.includes(c) || s.food.some(f => f.at === c) || s.portals.flat().includes(c) || s.gates.some(g => g.cells.includes(c))) ok = false; }
        if (ok) return [x, y];
      }
      return null;
    };
    const p = far();
    if (!p) return;
    const [x, y] = p;
    if (kind === 'pillar') { rect(s, x, y, 2, 2); }
    else if (kind === 'spark') s.sparks.push({ at: idx(x, y), dx: s.r() < 0.5 ? 1 : -1, dy: s.r() < 0.5 ? 1 : -1, slow: 0 });
    else if (kind === 'gate') s.gates.push({ cells: [idx(x, y), idx(x + 1, y), idx(x + 2, y)], on: 12, off: 12, phase: s.moves % 24 });
    else if (kind === 'portal') { const q = far(); if (q) s.portals.push([idx(x, y), idx(q[0], q[1])]); }
    s.events.push({ k: 'hazard', kind });
    // the new piece might have walled food off: move any unreachable food
    const ok = reachable(s);
    for (const f of s.food.slice()) if (!ok[f.at]) { s.food.splice(s.food.indexOf(f), 1); if (spawnFood(s, f.kind)) Object.assign(s.food[s.food.length - 1], { p: f.p, born: f.born }); }
  }
  function moveSpark(s, sp) {
    if (++sp.slow % 2) return;   // sparks move at half the snake's pace
    for (let t = 0; t < 4; t++) {
      const nx = cx(sp.at) + sp.dx, ny = cy(sp.at) + sp.dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N || s.walls[idx(nx, ny)]) { if (t % 2) sp.dy = -sp.dy; else sp.dx = -sp.dx; continue; }
      sp.at = idx(nx, ny); return;
    }
  }
  function die(s, cause) { s.dead = true; s.cause = cause; s.events.push({ k: 'die', cause }); }

  /** Dash: costs 3 tail segments (you need more than 4), gives 1.2 s at 1.8× speed and one wall pass. */
  function dash(s) {
    if (s.dead || s.won || s.dash > 0 || s.snake.length <= 4) return false;
    s.snake.splice(0, Math.min(3, s.snake.length - 4));
    s.dash = 1.2; s.phase = 1; s.dashes++; s.events.push({ k: 'dash' });
    return true;
  }
  /** Time passing between moves: combos lapse, decaying food fades, dash wears off. */
  function tick(s, dt) {
    s.t += dt;
    if (s.dash > 0) { s.dash = Math.max(0, s.dash - dt); if (!s.dash) s.phase = 0; }
    if (s.combo > 1 && s.t - s.lastEat > 4) s.combo = 1;
    for (let i = s.food.length - 1; i >= 0; i--) {
      const f = s.food[i];
      if ((f.kind === 'decay' && s.t - f.born > 6) || (f.kind === 'power' && s.t - f.born > POWER_LIFE)) { s.food.splice(i, 1); s.events.push({ k: 'fade' }); }
    }
    for (const k of ['magnet', 'slow', 'double']) if (s[k] > 0) s[k] = Math.max(0, s[k] - dt);
  }

  /** Stars for a cleared level: 1 for clearing, 1 for beating par time, 1 for every key collected
   *  (or, on levels without keys, reaching a ×4 combo; on boss levels, no crash-free dashes needed: a ×3 combo). */
  function stars(s) {
    if (!s.won) return 0;
    let n = 1;
    if (s.t <= s.L.par) n++;
    if (s.L.keys.length ? s.keysTaken === s.L.keys.length : s.bestCombo >= (s.L.boss ? 3 : 4)) n++;
    return n;
  }

  // ghost replay: head cells and lengths per move, packed two base-36 characters per number
  const pack = arr => arr.map(v => v.toString(36).padStart(2, '0')).join('');
  const unpack = str => { const out = []; for (let i = 0; i + 1 < str.length; i += 2) out.push(parseInt(str.slice(i, i + 2), 36)); return out; };

  const api = { POWERS, POWER_TIME, POWER_LIFE, addObstacle, pullFood, N, CELLS, DIRS, OPP, idx, cx, cy, rng, queueTurn, LEVELS, newRun, step, tick, dash, speedOf, solidAt, gateSolid, reachable, spawnFood, encircled, bossCells, stars, pack, unpack, addHazard };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CoilLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
