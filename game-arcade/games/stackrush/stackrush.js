// Stack Rush — modern falling-block puzzle: SRS, hold, 7-bag, spins, combos, garbage and a CPU opponent
(() => {
  'use strict';
  const COLS = 10, ROWS = 22, HIDDEN = 2, CELL = 30;
  const LOCK_MS = 500, MAX_RESETS = 15;
  const BEST_KEY = 'arcadeshelf.stackrush.best', SET_KEY = 'arcadeshelf.stackrush.settings';
  const DEFAULTS = { das: 130, arr: 20, sdf: 20, ghost: true, grid: true, shake: true };

  const BASE = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]], L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]], O: [[1, 1], [1, 1]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]], T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]], Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  };
  const COLORS = { I: '#3de0c8', J: '#5b7cff', L: '#ff9f43', O: '#ffd166', S: '#7ee081', T: '#b388ff', Z: '#ff5d8f', G: '#5d6383' };
  const rotCW = m => m[0].map((_, i) => m.map(row => row[i]).reverse());
  const SHAPES = {};
  for (const k in BASE) { SHAPES[k] = [BASE[k]]; for (let r = 1; r < 4; r++) SHAPES[k].push(rotCW(SHAPES[k][r - 1])); }
  const KICK_JLSTZ = {
    '01': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], '10': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '12': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], '21': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '23': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], '32': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '30': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], '03': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  };
  const KICK_I = {
    '01': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]], '10': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '12': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]], '21': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '23': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]], '32': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '30': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]], '03': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  };
  const KICK_180 = [[0, 0], [0, 1], [1, 0], [-1, 0], [0, -1]];
  const ATTACK_LINES = [0, 0, 1, 2, 4], ATTACK_TSPIN = [0, 2, 4, 6];
  const COMBO_ATTACK = [0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5];

  // ---------- Board engine (used by both player and CPU) ----------
  class Stack {
    constructor() {
      this.board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
      this.bag = []; this.queue = []; this.hold = null; this.holdUsed = false; this.piece = null;
      this.score = 0; this.lines = 0; this.level = 1; this.combo = -1; this.b2b = false; this.pieces = 0;
      this.sent = 0; this.incoming = []; this.over = false; this.lastRotate = false; this.lastKick = 0;
      this.lockTimer = 0; this.resets = 0; this.lowestY = 0; this.gravAcc = 0;
      for (let i = 0; i < 5; i++) this.queue.push(this.fromBag());
      this.spawn();
    }
    fromBag() {
      if (!this.bag.length) {
        this.bag = Object.keys(BASE);
        for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; }
      }
      return this.bag.pop();
    }
    spawn(type) {
      type = type || this.queue.shift();
      while (this.queue.length < 5) this.queue.push(this.fromBag());
      this.piece = { type, r: 0, x: type === 'O' ? 4 : 3, y: SHAPES[type][0].length === 4 ? 0 : 1, inputs: 0 };
      this.lockTimer = 0; this.resets = 0; this.lastRotate = false; this.gravAcc = 0; this.lowestY = this.piece.y;
      if (this.collides(this.piece)) { this.over = true; return false; }
      if (!this.collides(this.piece, 0, 1)) this.piece.y++;
      return true;
    }
    cells(p, dx = 0, dy = 0, r = p.r) {
      const out = [], m = SHAPES[p.type][r];
      for (let y = 0; y < m.length; y++) for (let x = 0; x < m.length; x++) if (m[y][x]) out.push([p.x + x + dx, p.y + y + dy]);
      return out;
    }
    collides(p, dx = 0, dy = 0, r = p.r) {
      return this.cells(p, dx, dy, r).some(([x, y]) => x < 0 || x >= COLS || y >= ROWS || (y >= 0 && this.board[y][x]));
    }
    move(dx) {
      if (this.collides(this.piece, dx, 0)) return false;
      this.piece.x += dx; this.lastRotate = false; this.onMoved(); return true;
    }
    rotate(dir) {
      const p = this.piece;
      if (p.type === 'O') return false;
      const to = (p.r + (dir === 2 ? 2 : dir) + 4) % 4;
      const kicks = dir === 2 ? KICK_180 : (p.type === 'I' ? KICK_I : KICK_JLSTZ)['' + p.r + to];
      for (let k = 0; k < kicks.length; k++) {
        const [kx, ky] = kicks[k];
        if (!this.collides(p, kx, -ky, to)) { p.x += kx; p.y -= ky; p.r = to; this.lastRotate = true; this.lastKick = k; this.onMoved(); return true; }
      }
      return false;
    }
    onMoved() { if (this.collides(this.piece, 0, 1) && this.resets < MAX_RESETS) { this.lockTimer = 0; this.resets++; } }
    softStep() {
      if (this.collides(this.piece, 0, 1)) return false;
      this.piece.y++; this.lastRotate = false;
      if (this.piece.y > this.lowestY) { this.lowestY = this.piece.y; this.resets = 0; }
      return true;
    }
    hardDrop() { let n = 0; while (this.softStep()) n++; this.score += n * 2; return this.lock(); }
    doHold() {
      if (this.holdUsed) return false;
      const cur = this.piece.type;
      if (this.hold) { const h = this.hold; this.hold = cur; this.spawn(h); } else { this.hold = cur; this.spawn(); }
      this.holdUsed = true; return true;
    }
    tspinType() {
      const p = this.piece;
      if (p.type !== 'T' || !this.lastRotate) return null;
      const filled = ([cx, cy]) => { const x = p.x + cx, y = p.y + cy; return x < 0 || x >= COLS || y >= ROWS || (y >= 0 && !!this.board[y][x]); };
      const corners = [[0, 0], [2, 0], [2, 2], [0, 2]]; // TL TR BR BL
      const n = corners.filter(filled).length;
      if (n < 3) return null;
      // Front corners depend on rotation; both filled (or the last kick was the long one) = full spin.
      const front = [[0, 1], [1, 2], [2, 3], [3, 0]][p.r].map(i => corners[i]);
      return front.every(filled) || this.lastKick === 4 ? 'full' : 'mini';
    }
    // Locks the piece. Returns { cleared, rows, attack, label } for effects.
    lock(level = this.level) {
      const tspin = this.tspinType();
      const placed = { type: this.piece.type, r: this.piece.r, x: this.piece.x, inputs: this.piece.inputs };
      const cs = this.cells(this.piece);
      cs.forEach(([x, y]) => { if (y >= 0) this.board[y][x] = this.piece.type; });
      this.pieces++;
      if (cs.every(([, y]) => y < HIDDEN)) { this.over = true; return { cleared: 0, rows: [], attack: 0, label: '' }; }
      const rows = [];
      for (let y = 0; y < ROWS; y++) if (this.board[y].every(Boolean)) rows.push(y);
      rows.forEach(y => { this.board.splice(y, 1); this.board.unshift(Array(COLS).fill(null)); });
      const n = rows.length;
      // Scoring
      const names = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'QUAD'];
      let pts = 0, label = '', attack = 0;
      if (tspin === 'full') { pts = [400, 800, 1200, 1600][n]; label = 'T-SPIN ' + names[n]; attack = ATTACK_TSPIN[n]; }
      else if (tspin === 'mini') { pts = [100, 200, 400][Math.min(n, 2)]; label = 'MINI T-SPIN ' + names[n]; attack = n ? n - 1 : 0; }
      else if (n) { pts = [0, 100, 300, 500, 800][n]; label = names[n]; attack = ATTACK_LINES[n]; }
      const difficult = n > 0 && (n === 4 || tspin);
      let sub = '';
      if (n > 0) {
        if (difficult && this.b2b) { pts *= 1.5; attack += 1; sub = 'BACK-TO-BACK'; }
        this.b2b = !!difficult;
        this.combo++;
        if (this.combo > 0) { pts += 50 * this.combo; attack += COMBO_ATTACK[Math.min(this.combo, COMBO_ATTACK.length - 1)]; sub = (sub ? sub + ' · ' : '') + `${this.combo} COMBO`; }
      } else this.combo = -1;
      this.score += Math.round(pts * level);
      this.lines += n;
      if (n && this.board.every(row => row.every(c => !c))) { this.score += 3000 * level; attack += 10; label = 'ALL CLEAR'; }
      this.holdUsed = false;
      // Outgoing attack cancels incoming garbage first.
      let out = attack;
      while (out > 0 && this.incoming.length) {
        const g = this.incoming[0], c = Math.min(out, g.lines);
        g.lines -= c; out -= c;
        if (!g.lines) this.incoming.shift();
      }
      if (!n) this.applyGarbage();
      this.sent += out;
      return { cleared: n, rows, attack: out, label, sub, tspin, placed };
    }
    receive(lines, delayMs, now) { if (lines > 0) this.incoming.push({ lines, at: now + delayMs }); }
    pendingGarbage() { return this.incoming.reduce((s, g) => s + g.lines, 0); }
    applyGarbage() {
      const now = performance.now();
      let budget = 8;
      while (budget > 0 && this.incoming.length && this.incoming[0].at <= now) {
        const g = this.incoming[0], n = Math.min(budget, g.lines);
        const hole = g.hole !== undefined ? g.hole : (g.hole = Math.floor(Math.random() * COLS));
        for (let i = 0; i < n; i++) {
          if (this.board[0].some(Boolean)) this.over = true;
          this.board.shift();
          const row = Array(COLS).fill('G'); row[hole] = null;
          this.board.push(row);
        }
        g.lines -= n; budget -= n;
        if (!g.lines) this.incoming.shift();
      }
    }
    ghostY() { let gy = 0; while (!this.collides(this.piece, 0, gy + 1)) gy++; return gy; }
  }

  // ---------- Finesse ----------
  // Fewest presses (tap left/right, DAS to a wall, rotate CW/CCW/180) to reach a placement on an empty board.
  const finesseCache = {};
  function finesseMin(type, cellsKey) {
    const ck = type + cellsKey;
    if (finesseCache[ck] !== undefined) return finesseCache[ck];
    const start = { x: type === 'O' ? 4 : 3, r: 0 };
    const fits = (x, r) => { const m = SHAPES[type][r]; for (let y = 0; y < m.length; y++) for (let xx = 0; xx < m.length; xx++) if (m[y][xx] && (x + xx < 0 || x + xx >= COLS)) return false; return true; };
    const key = (x, r) => { const m = SHAPES[type][r], cs = []; for (let y = 0; y < m.length; y++) for (let xx = 0; xx < m.length; xx++) if (m[y][xx]) cs.push(x + xx); const min = Math.min(...cs); return min + ':' + shapeSig(m); };
    const seen = new Set([start.x + ',' + start.r]); let frontier = [start], d = 0, ans = 99;
    while (frontier.length && d < 8) {
      for (const st of frontier) if (key(st.x, st.r) === cellsKey) { ans = d; break; }
      if (ans < 99) break;
      const next = [];
      for (const st of frontier) {
        const opts = [[st.x - 1, st.r], [st.x + 1, st.r], [st.x, (st.r + 1) % 4], [st.x, (st.r + 3) % 4], [st.x, (st.r + 2) % 4]];
        let l = st.x; while (fits(l - 1, st.r)) l--; let r = st.x; while (fits(r + 1, st.r)) r++;
        opts.push([l, st.r], [r, st.r]);
        for (const [x, rr] of opts) { const k = x + ',' + rr; if (!seen.has(k) && fits(x, rr)) { seen.add(k); next.push({ x, r: rr }); } }
      }
      frontier = next; d++;
    }
    return (finesseCache[ck] = ans);
  }
  // Shape signature: the rows of filled cells, trimmed, so equivalent rotations of S/Z/I/O compare equal.
  function shapeSig(m) {
    const cells = [];
    m.forEach((row, y) => row.forEach((v, x) => { if (v) cells.push([x, y]); }));
    const mx = Math.min(...cells.map(c => c[0])), my = Math.min(...cells.map(c => c[1]));
    return cells.map(([x, y]) => (x - mx) + '.' + (y - my)).sort().join('|');
  }
  function placementKey(p) {
    const m = SHAPES[p.type][p.r], cs = [];
    for (let y = 0; y < m.length; y++) for (let x = 0; x < m.length; x++) if (m[y][x]) cs.push(p.x + x);
    return Math.min(...cs) + ':' + shapeSig(m);
  }

  // ---------- CPU placement AI ----------
  function evaluateBoard(board, cleared) {
    const heights = Array(COLS).fill(0);
    let holes = 0;
    for (let x = 0; x < COLS; x++) {
      let seen = false;
      for (let y = 0; y < ROWS; y++) {
        if (board[y][x]) { if (!seen) { heights[x] = ROWS - y; seen = true; } }
        else if (seen) holes++;
      }
    }
    let agg = 0, bump = 0, maxH = 0;
    for (let x = 0; x < COLS; x++) { agg += heights[x]; maxH = Math.max(maxH, heights[x]); if (x) bump += Math.abs(heights[x] - heights[x - 1]); }
    const danger = maxH > 14 ? (maxH - 14) * 3 : 0;
    return 0.76 * cleared * (maxH > 8 ? 1.5 : 0.6) - 0.51 * agg - 0.36 * holes * 2 - 0.18 * bump - danger;
  }
  function bestPlacement(st) {
    let best = null;
    const options = [{ type: st.piece.type, hold: false }];
    const holdType = st.hold || st.queue[0];
    if (!st.holdUsed && holdType !== st.piece.type) options.push({ type: holdType, hold: true });
    for (const opt of options) {
      for (let r = 0; r < 4; r++) {
        for (let x = -2; x < COLS; x++) {
          const p = { type: opt.type, r, x, y: 0 };
          if (st.collides(p)) continue;
          while (!st.collides(p, 0, 1)) p.y++;
          const b = st.board.map(row => row.slice());
          let ok = true;
          st.cells(p).forEach(([cx, cy]) => { if (cy < HIDDEN) ok = false; if (cy >= 0) b[cy][cx] = p.type; });
          if (!ok) continue;
          let cleared = 0;
          for (let y = ROWS - 1; y >= 0; y--) if (b[y].every(Boolean)) { b.splice(y, 1); b.unshift(Array(COLS).fill(null)); cleared++; y++; }
          const score = evaluateBoard(b, cleared) + Math.random() * 0.05;
          if (!best || score > best.score) best = { score, r, x, hold: opt.hold };
        }
      }
    }
    return best;
  }

  // ---------- Settings ----------
  let settings = Object.assign({}, DEFAULTS);
  try { Object.assign(settings, JSON.parse(localStorage.getItem(SET_KEY)) || {}); } catch (e) { /* ignore */ }
  const $ = id => document.getElementById(id);
  function syncSettingsUI() {
    $('das').value = settings.das; $('arr').value = settings.arr; $('sdf').value = settings.sdf;
    $('ghost').checked = settings.ghost; $('grid').checked = settings.grid; $('shake').checked = settings.shake;
    $('dasOut').textContent = settings.das + ' ms'; $('arrOut').textContent = settings.arr ? settings.arr + ' ms' : 'instant';
    $('sdfOut').textContent = settings.sdf >= 41 ? 'instant' : settings.sdf + '×';
  }
  ['das', 'arr', 'sdf'].forEach(k => $(k).addEventListener('input', e => { settings[k] = +e.target.value; saveSettings(); }));
  ['ghost', 'grid', 'shake'].forEach(k => $(k).addEventListener('change', e => { settings[k] = e.target.checked; saveSettings(); }));
  function saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } syncSettingsUI(); }
  $('settingsBtn').addEventListener('click', () => $('settings').showModal());
  $('resetSettings').addEventListener('click', () => { settings = Object.assign({}, DEFAULTS); saveSettings(); });
  syncSettingsUI();

  // ---------- Canvases ----------
  const ctx = HiDPI.setup($('board'), COLS * CELL, (ROWS - HIDDEN) * CELL);
  const hctx = HiDPI.setup($('hold'), 120, 84);
  const nctx = HiDPI.setup($('next'), 120, 380);
  const cctx = HiDPI.setup($('cpuBoard'), COLS * 18, (ROWS - HIDDEN) * 18);
  const overlay = $('overlay');

  let best = {};
  try { best = JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { best = {}; }

  let G = null; // { mode, me: Stack, cpu: Stack|null, time, paused, over, ... }
  let effects = [], shake = 0;

  function newGame(mode) {
    G = { mode, me: new Stack(), cpu: mode === 'versus' ? new Stack() : null, time: 0, paused: false, over: false, cpuTimer: 0, cpuPps: +$('cpuLevel').value, faults: 0, splits: [], wipes: 0 };
    effects = []; shake = 0;
    $('cpuCol').classList.toggle('hidden', mode !== 'versus');
    overlay.classList.add('hidden');
    keys.left = keys.right = keys.down = false; keys.dir = 0;
  }

  const levelOf = () => (G.mode === 'zen' ? 1 : G.mode === 'blitz' ? 1 + Math.floor(G.time / 15000) : G.mode === 'versus' ? 1 + Math.floor(G.time / 30000) : G.me.level);
  function gravityMs() { const l = Math.min(20, levelOf()); return Math.pow(0.8 - (l - 1) * 0.007, l - 1) * 1000; }

  function afterLock(res, who) {
    const st = who === 'me' ? G.me : G.cpu;
    if (who === 'me' && res.placed) {
      const min = finesseMin(res.placed.type, placementKey(res.placed));
      if (min < 99 && res.placed.inputs > min) { G.faults += res.placed.inputs - min; }
    }
    if (who === 'me') {
      if (G.mode === 'marathon') st.level = Math.min(20, 1 + Math.floor(st.lines / 10));
      if (res.cleared) {
        Sfx.play(res.cleared === 4 || res.tspin ? 'quad' : 'clear');
        res.rows.forEach(y => effects.push({ y: y - HIDDEN, t: 0.35 }));
      } else Sfx.play('lock');
      if (res.label) flash(res.label, res.sub);
    }
    if (G.mode === 'versus' && res.attack > 0) {
      const target = who === 'me' ? G.cpu : G.me;
      target.receive(res.attack, 500, performance.now());
    }
    if (G.mode === 'sprint') while (G.splits.length < 4 && G.me.lines >= (G.splits.length + 1) * 10) G.splits.push(G.time);
    if (G.mode === 'sprint' && G.me.lines >= 40) return end(true);
    if (G.mode === 'zen' && who === 'me') {
      // Zen never ends: on a top-out, clear the board and carry on.
      if (st.over || !st.spawn()) {
        st.board = st.board.map(r => r.map(() => null)); st.over = false; G.wipes++;
        flash('FRESH START'); Sfx.play('power'); st.spawn();
      }
      return;
    }
    if (st.over) return end(who !== 'me');
    if (!st.spawn()) return end(who !== 'me');
  }

  let flashTimer;
  function flash(text, sub) {
    const el = $('action'); el.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`; el.classList.add('show');
    clearTimeout(flashTimer); flashTimer = setTimeout(() => el.classList.remove('show'), 1000);
  }

  function end(won) {
    if (G.over) return;
    G.over = true;
    const m = G.mode, me = G.me;
    let msg, newBest = false;
    if (m === 'sprint') {
      if (won) {
        const prev = best.sprintSplits;
        const splitTxt = G.splits.map((t, i) => `${(i + 1) * 10}L ${fmtTime(t)}${prev && prev[i] ? ` (${t <= prev[i] ? '−' : '+'}${Math.abs((t - prev[i]) / 1000).toFixed(2)})` : ''}`).join(' · ');
        msg = `40 lines in ${fmtTime(G.time)}. Splits: ${splitTxt}.`;
        if (!best.sprint || G.time < best.sprint) { best.sprint = G.time; best.sprintSplits = G.splits.slice(); newBest = true; }
      }
      else msg = `Topped out at ${me.lines} lines.`;
    } else if (m === 'versus') {
      msg = `${won ? 'You beat the CPU' : 'The CPU outlasted you'} in ${fmtTime(G.time)}. Lines sent: ${me.sent}, received: ${G.cpu.sent}.`;
      if (won) { best.versusWins = (best.versusWins || 0) + 1; }
    } else {
      msg = `Score ${me.score.toLocaleString()} · ${me.lines} lines`;
      if (!best[m] || me.score > best[m]) { best[m] = me.score; newBest = true; }
    }
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* ignore */ }
    Sfx.play(won ? 'win' : 'lose');
    $('ovTitle').textContent = m === 'versus' ? (won ? 'Victory!' : 'Defeat') : won ? 'Finished!' : (m === 'blitz' && G.time >= 120000 ? "Time's up!" : 'Game over');
    $('ovText').textContent = msg + ` Finesse faults: ${G.faults}.` + (newBest ? ' New personal best!' : '');
    overlay.classList.remove('hidden');
  }
  const fmtTime = ms => { const s = ms / 1000; return Math.floor(s / 60) + ':' + (s % 60).toFixed(2).padStart(5, '0'); };

  // ---------- Input ----------
  const keys = { left: false, right: false, down: false, dir: 0, das: 0, arr: 0 };
  document.addEventListener('keydown', e => {
    const k = e.key;
    if (document.querySelector('dialog[open]')) return;
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    if (k === 'r' || k === 'R') { if (G) newGame(G.mode); return; }
    if (!G || G.over) return;
    if (k === 'p' || k === 'P' || k === 'Escape') { togglePause(); return; }
    if (G.paused || e.repeat) return;
    const me = G.me;
    switch (k) {
      case 'ArrowLeft': keys.left = true; keys.dir = -1; keys.das = 0; keys.arr = 0; me.piece.inputs++; if (me.move(-1)) Sfx.play('move'); break;
      case 'ArrowRight': keys.right = true; keys.dir = 1; keys.das = 0; keys.arr = 0; me.piece.inputs++; if (me.move(1)) Sfx.play('move'); break;
      case 'ArrowDown': keys.down = true; break;
      case ' ': { Sfx.play('harddrop'); if (settings.shake) shake = 5; afterLock(me.hardDrop(levelOf()), 'me'); break; }
      case 'ArrowUp': case 'x': case 'X': me.piece.inputs++; if (me.rotate(1)) Sfx.play('rotate'); break;
      case 'z': case 'Z': case 'Control': me.piece.inputs++; if (me.rotate(-1)) Sfx.play('rotate'); break;
      case 'a': case 'A': me.piece.inputs++; if (me.rotate(2)) Sfx.play('rotate'); break;
      case 'c': case 'C': case 'Shift': if (me.doHold()) Sfx.play('hold'); if (me.over) end(false); break;
    }
  });
  document.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft') { keys.left = false; keys.dir = keys.right ? 1 : 0; keys.das = 0; }
    if (e.key === 'ArrowRight') { keys.right = false; keys.dir = keys.left ? -1 : 0; keys.das = 0; }
    if (e.key === 'ArrowDown') keys.down = false;
  });
  window.addEventListener('blur', () => { if (G && !G.over && !G.paused) togglePause(); });
  function togglePause() {
    G.paused = !G.paused;
    if (G.paused) { $('ovTitle').textContent = 'Paused'; $('ovText').textContent = 'Press P or Esc to resume, or pick a mode to restart.'; overlay.classList.remove('hidden'); }
    else overlay.classList.add('hidden');
  }
  overlay.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', e => { e.currentTarget.blur(); newGame(b.dataset.mode); }));

  // ---------- Update ----------
  function update(dt) {
    if (!G || G.over || G.paused) return;
    G.time += dt;
    if (G.mode === 'blitz' && G.time >= 120000) { G.time = 120000; return end(false); }
    const me = G.me;
    if (keys.dir) {
      keys.das += dt;
      if (keys.das >= settings.das) {
        if (settings.arr === 0) { while (me.move(keys.dir)) { /* slide to wall */ } }
        else { keys.arr += dt; while (keys.arr >= settings.arr) { keys.arr -= settings.arr; if (!me.move(keys.dir)) break; } }
      }
    }
    const grav = gravityMs();
    const interval = keys.down ? (settings.sdf >= 41 ? 0 : Math.min(grav, grav / settings.sdf, 1000 / settings.sdf / 2)) : grav;
    if (keys.down && interval === 0) { while (me.softStep()) me.score += 1; }
    else {
      me.gravAcc += dt;
      while (me.gravAcc >= interval) { me.gravAcc -= interval; if (me.softStep()) { if (keys.down) me.score += 1; } else { me.gravAcc = 0; break; } }
    }
    if (me.collides(me.piece, 0, 1)) {
      me.lockTimer += dt;
      if (me.lockTimer >= LOCK_MS || (me.resets >= MAX_RESETS && me.lockTimer >= LOCK_MS / 3)) afterLock(me.lock(levelOf()), 'me');
    } else me.lockTimer = 0;

    // CPU plays at a fixed pieces-per-second rate.
    if (G.cpu && !G.over) {
      G.cpuTimer += dt;
      const period = 1000 / G.cpuPps;
      if (G.cpuTimer >= period) {
        G.cpuTimer -= period;
        const c = G.cpu, plan = bestPlacement(c);
        if (!plan) { c.over = true; return end(true); }
        if (plan.hold) c.doHold();
        c.piece.r = plan.r; c.piece.x = plan.x; c.piece.y = 0;
        if (c.collides(c.piece)) { c.over = true; return end(true); }
        c.lastRotate = false;
        afterLock(c.hardDrop(levelOf()), 'cpu');
      }
    }
    effects.forEach(f => (f.t -= dt / 1000)); effects = effects.filter(f => f.t > 0);
    shake = Math.max(0, shake - dt * 0.03);
  }

  // ---------- Rendering ----------
  function block(c, x, y, s, color, alpha = 1) {
    c.globalAlpha = alpha;
    const g = c.createLinearGradient(x, y, x + s, y + s);
    g.addColorStop(0, shadeColor(color, 0.25)); g.addColorStop(1, shadeColor(color, -0.15));
    c.fillStyle = g;
    c.beginPath(); c.roundRect ? c.roundRect(x + 1, y + 1, s - 2, s - 2, s * 0.14) : c.rect(x + 1, y + 1, s - 2, s - 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,.28)';
    c.fillRect(x + s * 0.18, y + s * 0.14, s * 0.64, s * 0.12);
    c.globalAlpha = 1;
  }
  function shadeColor(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const f = v => Math.max(0, Math.min(255, Math.round(amt > 0 ? v + (255 - v) * amt : v * (1 + amt))));
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }

  function drawStack(c, st, s, w, h, isMe) {
    c.clearRect(0, 0, w, h);
    c.save();
    if (isMe && shake > 0) c.translate(0, shake);
    if (settings.grid) {
      c.strokeStyle = 'rgba(120,130,220,.09)'; c.lineWidth = 1;
      for (let x = 1; x < COLS; x++) { c.beginPath(); c.moveTo(x * s + .5, 0); c.lineTo(x * s + .5, h); c.stroke(); }
      for (let y = 1; y < ROWS - HIDDEN; y++) { c.beginPath(); c.moveTo(0, y * s + .5); c.lineTo(w, y * s + .5); c.stroke(); }
    }
    const danger = st.board.slice(0, 6).some(r => r.some(Boolean)) && !st.over;
    if (danger) { c.fillStyle = 'rgba(255,60,90,.07)'; c.fillRect(0, 0, w, h); }
    for (let y = HIDDEN; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const t = st.board[y][x];
      if (t) block(c, x * s, (y - HIDDEN) * s, s, st.over ? '#4a4f6a' : COLORS[t]);
    }
    if (!st.over && st.piece) {
      if (settings.ghost) {
        const gy = st.ghostY();
        c.strokeStyle = COLORS[st.piece.type]; c.globalAlpha = 0.45; c.lineWidth = 2;
        st.cells(st.piece, 0, gy).forEach(([x, y]) => { if (y >= HIDDEN) { c.fillStyle = COLORS[st.piece.type] + '22'; c.fillRect(x * s + 2, (y - HIDDEN) * s + 2, s - 4, s - 4); c.strokeRect(x * s + 2, (y - HIDDEN) * s + 2, s - 4, s - 4); } });
        c.globalAlpha = 1;
      }
      const fade = isMe ? 1 - Math.min(st.lockTimer / LOCK_MS, 1) * 0.35 : 1;
      st.cells(st.piece).forEach(([x, y]) => { if (y >= HIDDEN) block(c, x * s, (y - HIDDEN) * s, s, COLORS[st.piece.type], fade); });
    }
    if (isMe) for (const f of effects) {
      c.fillStyle = `rgba(255,255,255,${f.t / 0.35 * 0.8})`;
      const grow = (1 - f.t / 0.35) * s * 0.5;
      c.fillRect(-grow, f.y * s - grow / 2, w + grow * 2, s + grow);
    }
    c.restore();
  }

  function renderMini(c, list, w, slotH, dim) {
    c.clearRect(0, 0, w, slotH * Math.max(1, list.length) + 20);
    const s = 20;
    list.forEach((t, i) => {
      const m = SHAPES[t][0], filled = [];
      m.forEach((row, y) => row.forEach((v, x) => { if (v) filled.push([x, y]); }));
      const minX = Math.min(...filled.map(f => f[0])), maxX = Math.max(...filled.map(f => f[0]));
      const minY = Math.min(...filled.map(f => f[1])), maxY = Math.max(...filled.map(f => f[1]));
      const ox = (w - (maxX - minX + 1) * s) / 2, oy = i * slotH + (slotH - (maxY - minY + 1) * s) / 2;
      filled.forEach(([x, y]) => block(c, ox + (x - minX) * s, oy + (y - minY) * s, s, dim ? '#4a4f6a' : COLORS[t]));
    });
  }

  let lastSide = '';
  function render() {
    if (G) drawStack(ctx, G.me, CELL, COLS * CELL, (ROWS - HIDDEN) * CELL, true);
    else { ctx.clearRect(0, 0, 300, 600); }
    if (G && G.cpu) drawStack(cctx, G.cpu, 18, COLS * 18, (ROWS - HIDDEN) * 18, false);
    hctx.clearRect(0, 0, 120, 84);
    renderMini(hctx, G && G.me.hold ? [G.me.hold] : [], 120, 84, G && G.me.holdUsed);
    nctx.clearRect(0, 0, 120, 380);
    renderMini(nctx, G ? G.me.queue.slice(0, 5) : [], 120, 76);
    const pend = G ? Math.min(20, G.me.pendingGarbage()) : 0;
    $('meter').style.height = pend * 5 + '%';
    if (G && G.cpu) { $('cpuMeter').style.height = Math.min(20, G.cpu.pendingGarbage()) * 5 + '%'; $('cpuStats').textContent = `sent ${G.cpu.sent} · ${G.cpuPps} pps`; }
    renderSide();
  }
  function renderSide() {
    const me = G && G.me;
    const secs = G ? G.time / 1000 : 0;
    const timeLabel = G && G.mode === 'blitz' ? fmtTime(Math.max(0, 120000 - G.time)) : fmtTime(G ? G.time : 0);
    const names = { marathon: 'Marathon', sprint: 'Sprint 40L', blitz: 'Blitz', versus: 'Versus CPU', zen: 'Zen' };
    const html = G ? `
      <div><span>Mode</span><b>${names[G.mode]}</b></div>
      ${G.mode === 'versus' ? `<div><span>Sent</span><b>${me.sent}</b></div><div><span>Incoming</span><b>${me.pendingGarbage()}</b></div>` : `<div><span>Score</span><b>${me.score.toLocaleString()}</b></div>`}
      <div><span>Lines</span><b>${me.lines}${G.mode === 'sprint' ? '/40' : ''}</b></div>
      <div><span>Level</span><b>${levelOf()}</b></div>
      <div><span>Time</span><b>${timeLabel}</b></div>
      <div><span>PPS</span><b>${secs > 0 ? (me.pieces / secs).toFixed(2) : '0.00'}</b></div>
      <div><span>Finesse faults</span><b>${G.faults}</b></div>
      ${G.mode === 'sprint' ? G.splits.map((t, i) => `<div><span>${(i + 1) * 10}L split</span><b>${fmtTime(t)}</b></div>`).join('') : ''}
      ${G.mode === 'zen' ? `<div><span>Fresh starts</span><b>${G.wipes}</b></div>` : ''}
      ${G.mode === 'versus' ? `<div><span>APM</span><b>${secs > 1 ? Math.round(me.sent / secs * 60) : 0}</b></div>` : ''}` : '<div><span>Pick a mode</span></div>';
    if (html !== lastSide) { $('stats').innerHTML = html; lastSide = html; }
    $('best').innerHTML = `<b class="title">Personal bests</b>
      <div><span>Sprint</span><b>${best.sprint ? fmtTime(best.sprint) : '-'}</b></div>
      <div><span>Blitz</span><b>${best.blitz ? best.blitz.toLocaleString() : '-'}</b></div>
      <div><span>Marathon</span><b>${best.marathon ? best.marathon.toLocaleString() : '-'}</b></div>
      <div><span>CPU wins</span><b>${best.versusWins || 0}</b></div>`;
  }

  // Read-only hooks for automated checks.
  window.__stack = { get G() { return G; }, newGame, bestPlacement, Stack, finesseMin, placementKey };

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(now - last, 100);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
