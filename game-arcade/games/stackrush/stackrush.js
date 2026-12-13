// Stack Rush — falling-block puzzle with SRS rotation, hold, 7-bag and modern scoring
(() => {
  'use strict';
  const COLS = 10, ROWS = 22, HIDDEN = 2, CELL = 30;
  const DAS = 130, ARR = 20, SOFT_MS = 25, LOCK_MS = 500, MAX_RESETS = 15;
  const BEST_KEY = 'arcadeshelf.stackrush.best';

  const BASE = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
    O: [[1, 1], [1, 1]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  };
  const COLORS = { I: '#3de0c8', J: '#5b7cff', L: '#ff9f43', O: '#ffd166', S: '#7ee081', T: '#b388ff', Z: '#ff5d8f' };
  const rotCW = m => m[0].map((_, i) => m.map(row => row[i]).reverse());
  const SHAPES = {};
  for (const k in BASE) { SHAPES[k] = [BASE[k]]; for (let r = 1; r < 4; r++) SHAPES[k].push(rotCW(SHAPES[k][r - 1])); }

  // SRS wall-kick data (x right, y up); converted to screen y on use.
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

  const $ = id => document.getElementById(id);
  const ctx = $('board').getContext('2d'), hctx = $('hold').getContext('2d'), nctx = $('next').getContext('2d');
  const overlay = $('overlay');

  let g = null; // game state
  let best = {};
  try { best = JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { best = {}; }

  function newGame(mode) {
    g = {
      mode, board: Array.from({ length: ROWS }, () => Array(COLS).fill(null)),
      bag: [], queue: [], hold: null, holdUsed: false, piece: null,
      score: 0, lines: 0, level: 1, combo: -1, b2b: false, pieces: 0,
      time: 0, gravAcc: 0, lockTimer: 0, resets: 0, lastRotate: false, lowestY: 0,
      over: false, paused: false, won: false,
    };
    for (let i = 0; i < 5; i++) g.queue.push(nextFromBag());
    spawn();
    overlay.classList.add('hidden');
    keys.left = keys.right = keys.down = false;
  }

  function nextFromBag() {
    if (!g.bag.length) {
      g.bag = Object.keys(BASE);
      for (let i = g.bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g.bag[i], g.bag[j]] = [g.bag[j], g.bag[i]]; }
    }
    return g.bag.pop();
  }

  function spawn(type) {
    type = type || g.queue.shift();
    if (g.queue.length < 5) g.queue.push(nextFromBag());
    const size = SHAPES[type][0].length;
    g.piece = { type, r: 0, x: type === 'O' ? 4 : 3, y: size === 4 ? 0 : 1 };
    g.lockTimer = 0; g.resets = 0; g.lastRotate = false; g.gravAcc = 0; g.lowestY = g.piece.y;
    if (collides(g.piece)) return gameOver(false);
    // Spawn drops one row immediately when it can, like modern guideline games.
    if (!collides(g.piece, 0, 1)) g.piece.y++;
  }

  function cells(p, dx = 0, dy = 0, r = p.r) {
    const out = [], m = SHAPES[p.type][r];
    for (let y = 0; y < m.length; y++) for (let x = 0; x < m.length; x++) if (m[y][x]) out.push([p.x + x + dx, p.y + y + dy]);
    return out;
  }
  function collides(p, dx = 0, dy = 0, r = p.r) {
    return cells(p, dx, dy, r).some(([x, y]) => x < 0 || x >= COLS || y >= ROWS || (y >= 0 && g.board[y][x]));
  }

  function move(dx) {
    if (collides(g.piece, dx, 0)) return false;
    g.piece.x += dx; g.lastRotate = false; onMoved(); return true;
  }
  function rotate(dir) { // 1 = cw, -1 = ccw, 2 = 180
    const p = g.piece;
    if (p.type === 'O') return;
    const to = (p.r + (dir === 2 ? 2 : dir) + 4) % 4;
    const kicks = dir === 2 ? KICK_180 : (p.type === 'I' ? KICK_I : KICK_JLSTZ)['' + p.r + to];
    for (const [kx, ky] of kicks) {
      if (!collides(p, kx, -ky, to)) {
        p.x += kx; p.y -= ky; p.r = to; g.lastRotate = true; onMoved(); return;
      }
    }
  }
  function onMoved() {
    // Lock-delay reset (limited), so pieces can't stall forever.
    if (collides(g.piece, 0, 1) && g.resets < MAX_RESETS) { g.lockTimer = 0; g.resets++; }
  }
  function softStep() {
    if (collides(g.piece, 0, 1)) return false;
    g.piece.y++; g.lastRotate = false;
    if (g.piece.y > g.lowestY) { g.lowestY = g.piece.y; g.resets = 0; }
    return true;
  }
  function hardDrop() {
    let n = 0;
    while (softStep()) n++;
    g.score += n * 2;
    lock();
  }
  function hold() {
    if (g.holdUsed) return;
    const cur = g.piece.type;
    if (g.hold) { const h = g.hold; g.hold = cur; spawn(h); }
    else { g.hold = cur; spawn(); }
    g.holdUsed = true;
  }

  function isTSpin() {
    const p = g.piece;
    if (p.type !== 'T' || !g.lastRotate) return false;
    const corners = [[0, 0], [2, 0], [0, 2], [2, 2]];
    let filled = 0;
    for (const [cx, cy] of corners) {
      const x = p.x + cx, y = p.y + cy;
      if (x < 0 || x >= COLS || y >= ROWS || (y >= 0 && g.board[y][x])) filled++;
    }
    return filled >= 3;
  }

  function lock() {
    const tspin = isTSpin();
    const cs = cells(g.piece);
    cs.forEach(([x, y]) => { if (y >= 0) g.board[y][x] = g.piece.type; });
    g.pieces++;
    if (cs.every(([, y]) => y < HIDDEN)) return gameOver(false); // locked fully above the field
    // Clear lines
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (g.board[y].every(Boolean)) { g.board.splice(y, 1); g.board.unshift(Array(COLS).fill(null)); cleared++; y++; }
    }
    scoreClear(cleared, tspin);
    g.holdUsed = false;
    if (g.mode === 'sprint' && g.lines >= 40) return gameOver(true);
    spawn();
  }

  function scoreClear(n, tspin) {
    const lvl = g.level;
    let pts = 0, label = '';
    const names = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'QUAD'];
    if (tspin) { pts = [400, 800, 1200, 1600][n]; label = 'T-SPIN ' + names[n]; }
    else if (n) { pts = [0, 100, 300, 500, 800][n]; label = names[n]; }
    const difficult = n > 0 && (n === 4 || tspin);
    if (n > 0) {
      if (difficult && g.b2b) { pts *= 1.5; label = 'B2B ' + label; }
      g.b2b = difficult ? true : false;
      g.combo++;
      if (g.combo > 0) { pts += 50 * g.combo; label += `  ${g.combo} COMBO`; }
    } else g.combo = -1;
    g.score += Math.round(pts * lvl);
    g.lines += n;
    if (n && g.board.every(row => row.every(c => !c))) { g.score += 3000 * lvl; label = 'ALL CLEAR!'; }
    if (g.mode === 'marathon') g.level = Math.min(20, 1 + Math.floor(g.lines / 10));
    if (label.trim()) flash(label.trim());
  }

  let flashTimer;
  function flash(text) {
    const el = $('action'); el.textContent = text; el.classList.add('show');
    clearTimeout(flashTimer); flashTimer = setTimeout(() => el.classList.remove('show'), 900);
  }

  function gravityMs() {
    const lvl = g.mode === 'blitz' ? 1 + Math.floor(g.time / 15000) : g.level;
    return Math.pow(0.8 - (lvl - 1) * 0.007, lvl - 1) * 1000;
  }

  function gameOver(won) {
    g.over = true; g.won = won;
    const m = g.mode;
    let msg, newBest = false;
    if (m === 'sprint') {
      if (won) {
        msg = `40 lines in ${fmtTime(g.time)}`;
        if (!best.sprint || g.time < best.sprint) { best.sprint = g.time; newBest = true; }
      } else msg = `Topped out at ${g.lines} lines. Try again!`;
    } else {
      msg = `Score ${g.score.toLocaleString()} · ${g.lines} lines`;
      if (!best[m] || g.score > best[m]) { best[m] = g.score; newBest = true; }
    }
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* ignore */ }
    $('ovTitle').textContent = won ? 'Finished!' : (m === 'blitz' && g.time >= 120000 ? "Time's up!" : 'Game over');
    $('ovText').textContent = msg + (newBest ? ' New personal best!' : '');
    overlay.classList.remove('hidden');
    renderSide();
  }

  const fmtTime = ms => { const s = ms / 1000; return Math.floor(s / 60) + ':' + (s % 60).toFixed(2).padStart(5, '0'); };

  // ---------- Input ----------
  const keys = { left: false, right: false, down: false, dir: 0, das: 0, arr: 0 };
  document.addEventListener('keydown', e => {
    const k = e.key;
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    if (k === 'r' || k === 'R') { if (g) newGame(g.mode); return; }
    if (!g || g.over) return;
    if (k === 'p' || k === 'P' || k === 'Escape') { togglePause(); return; }
    if (g.paused || e.repeat) return;
    switch (k) {
      case 'ArrowLeft': keys.left = true; keys.dir = -1; keys.das = 0; keys.arr = 0; move(-1); break;
      case 'ArrowRight': keys.right = true; keys.dir = 1; keys.das = 0; keys.arr = 0; move(1); break;
      case 'ArrowDown': keys.down = true; break;
      case ' ': hardDrop(); break;
      case 'ArrowUp': case 'x': case 'X': rotate(1); break;
      case 'z': case 'Z': case 'Control': rotate(-1); break;
      case 'a': case 'A': rotate(2); break;
      case 'c': case 'C': case 'Shift': hold(); break;
    }
  });
  document.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft') { keys.left = false; keys.dir = keys.right ? 1 : 0; keys.das = 0; }
    if (e.key === 'ArrowRight') { keys.right = false; keys.dir = keys.left ? -1 : 0; keys.das = 0; }
    if (e.key === 'ArrowDown') keys.down = false;
  });
  window.addEventListener('blur', () => { if (g && !g.over && !g.paused) togglePause(); });

  function togglePause() {
    g.paused = !g.paused;
    if (g.paused) {
      $('ovTitle').textContent = 'Paused';
      $('ovText').textContent = 'Press P or Esc to resume, or pick a mode to restart.';
      overlay.classList.remove('hidden');
    } else overlay.classList.add('hidden');
  }
  overlay.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', e => { e.currentTarget.blur(); newGame(b.dataset.mode); }));

  // ---------- Update ----------
  function update(dt) {
    if (!g || g.over || g.paused) return;
    g.time += dt;
    if (g.mode === 'blitz' && g.time >= 120000) { g.time = 120000; return gameOver(false); }
    // Auto-shift
    if (keys.dir) {
      keys.das += dt;
      if (keys.das >= DAS) {
        keys.arr += dt;
        while (keys.arr >= ARR) { keys.arr -= ARR; if (!move(keys.dir)) break; }
      }
    }
    // Gravity / soft drop
    const interval = keys.down ? Math.min(SOFT_MS, gravityMs()) : gravityMs();
    g.gravAcc += dt;
    while (g.gravAcc >= interval) {
      g.gravAcc -= interval;
      if (softStep()) { if (keys.down) g.score += 1; }
      else { g.gravAcc = 0; break; }
    }
    // Lock delay
    if (collides(g.piece, 0, 1)) {
      g.lockTimer += dt;
      if (g.lockTimer >= LOCK_MS || g.resets >= MAX_RESETS && g.lockTimer >= LOCK_MS / 3) lock();
    } else g.lockTimer = 0;
  }

  // ---------- Rendering ----------
  function drawCell(c, x, y, color, size = CELL, alpha = 1) {
    c.globalAlpha = alpha;
    c.fillStyle = color;
    c.fillRect(x, y, size, size);
    c.fillStyle = 'rgba(255,255,255,.25)';
    c.fillRect(x, y, size, size * 0.18);
    c.fillStyle = 'rgba(0,0,0,.25)';
    c.fillRect(x, y + size * 0.82, size, size * 0.18);
    c.strokeStyle = 'rgba(0,0,0,.35)';
    c.strokeRect(x + .5, y + .5, size - 1, size - 1);
    c.globalAlpha = 1;
  }

  function render() {
    ctx.fillStyle = '#0b0d1c';
    ctx.fillRect(0, 0, 300, 600);
    ctx.strokeStyle = '#161a36';
    for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x * CELL + .5, 0); ctx.lineTo(x * CELL + .5, 600); ctx.stroke(); }
    for (let y = 1; y < ROWS - HIDDEN; y++) { ctx.beginPath(); ctx.moveTo(0, y * CELL + .5); ctx.lineTo(300, y * CELL + .5); ctx.stroke(); }
    if (g) {
      const danger = g.board.slice(0, 6).some(r => r.some(Boolean));
      if (danger && !g.over) { ctx.fillStyle = 'rgba(255,60,90,.08)'; ctx.fillRect(0, 0, 300, 600); }
      for (let y = HIDDEN; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const t = g.board[y][x];
        if (t) drawCell(ctx, x * CELL, (y - HIDDEN) * CELL, g.over ? '#555b7a' : COLORS[t]);
      }
      if (!g.over && g.piece) {
        let gy = 0; while (!collides(g.piece, 0, gy + 1)) gy++;
        cells(g.piece, 0, gy).forEach(([x, y]) => {
          if (y < HIDDEN) return;
          ctx.strokeStyle = COLORS[g.piece.type]; ctx.globalAlpha = .55; ctx.lineWidth = 2;
          ctx.strokeRect(x * CELL + 2, (y - HIDDEN) * CELL + 2, CELL - 4, CELL - 4);
          ctx.globalAlpha = 1; ctx.lineWidth = 1;
        });
        const lockFade = 1 - Math.min(g.lockTimer / LOCK_MS, 1) * 0.4;
        cells(g.piece).forEach(([x, y]) => { if (y >= HIDDEN) drawCell(ctx, x * CELL, (y - HIDDEN) * CELL, COLORS[g.piece.type], CELL, lockFade); });
      }
    }
    renderMini(hctx, g && g.hold ? [g.hold] : [], 120, 80, g && g.holdUsed);
    renderMini(nctx, g ? g.queue.slice(0, 5) : [], 120, 72);
    renderSide();
  }

  function renderMini(c, list, w, slotH, dim) {
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    const s = 20;
    list.forEach((t, i) => {
      const m = SHAPES[t][0];
      const filled = [];
      m.forEach((row, y) => row.forEach((v, x) => { if (v) filled.push([x, y]); }));
      const minX = Math.min(...filled.map(f => f[0])), maxX = Math.max(...filled.map(f => f[0]));
      const minY = Math.min(...filled.map(f => f[1])), maxY = Math.max(...filled.map(f => f[1]));
      const ox = (w - (maxX - minX + 1) * s) / 2, oy = i * slotH + (slotH - (maxY - minY + 1) * s) / 2;
      filled.forEach(([x, y]) => drawCell(c, ox + (x - minX) * s, oy + (y - minY) * s, dim ? '#555b7a' : COLORS[t], s));
    });
  }

  let lastSide = '';
  function renderSide() {
    const lvl = g ? (g.mode === 'blitz' ? 1 + Math.floor(g.time / 15000) : g.level) : 1;
    const secs = g ? g.time / 1000 : 0;
    const timeLabel = g && g.mode === 'blitz' ? fmtTime(Math.max(0, 120000 - g.time)) : fmtTime(g ? g.time : 0);
    const html = g ? `
      <div><span>Mode</span><b>${{ marathon: 'Marathon', sprint: 'Sprint', blitz: 'Blitz' }[g.mode]}</b></div>
      <div><span>Score</span><b>${g.score.toLocaleString()}</b></div>
      <div><span>Lines</span><b>${g.lines}${g.mode === 'sprint' ? '/40' : ''}</b></div>
      <div><span>Level</span><b>${lvl}</b></div>
      <div><span>Time</span><b>${timeLabel}</b></div>
      <div><span>Pieces/sec</span><b>${secs > 0 ? (g.pieces / secs).toFixed(2) : '0.00'}</b></div>`
      : '<div><span>Pick a mode</span></div>';
    if (html !== lastSide) { $('stats').innerHTML = html; lastSide = html; }
    $('best').innerHTML = `<b class="title">Personal bests</b>
      <div><span>Marathon</span><b>${best.marathon ? best.marathon.toLocaleString() : '-'}</b></div>
      <div><span>Sprint</span><b>${best.sprint ? fmtTime(best.sprint) : '-'}</b></div>
      <div><span>Blitz</span><b>${best.blitz ? best.blitz.toLocaleString() : '-'}</b></div>`;
  }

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
