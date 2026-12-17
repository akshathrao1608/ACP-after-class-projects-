// Stackyard rules with no page code: board, pieces, clears, chains, garbage, bot. Tested in tests/stackyard.test.js.
(function (root) {
  'use strict';
  const W = 9, H = 18;
  const COLORS = 4;            // cargo colours are 1..4
  const CRATE = 5, JUNK = 6;   // heavy crates and junk rows match no colour
  const GROUP_MIN = 8;

  // ---------- pieces: every shape of 3, 4 and 5 cells (21 in all, mirror images counted once) ----------
  const SHAPES = {
    I3: [[0, 0], [1, 0], [2, 0]], V3: [[0, 0], [0, 1], [1, 1]],
    I4: [[0, 0], [1, 0], [2, 0], [3, 0]], O4: [[0, 0], [1, 0], [0, 1], [1, 1]], T4: [[0, 0], [1, 0], [2, 0], [1, 1]],
    S4: [[1, 0], [2, 0], [0, 1], [1, 1]], Z4: [[0, 0], [1, 0], [1, 1], [2, 1]], J4: [[0, 0], [0, 1], [1, 1], [2, 1]], L4: [[2, 0], [0, 1], [1, 1], [2, 1]],
    F5: [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]], I5: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], L5: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3]],
    N5: [[1, 0], [1, 1], [0, 2], [1, 2], [0, 3]], P5: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]], T5: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]],
    U5: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]], V5: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], W5: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]],
    X5: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]], Y5: [[1, 0], [0, 1], [1, 1], [1, 2], [1, 3]], Z5: [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2]],
    CRATE: [[0, 0], [1, 0], [0, 1], [1, 1]],
  };
  const PIECE_SET = Object.keys(SHAPES).filter(k => k !== 'CRATE');

  /** Four rotations of a shape, each rotated inside its bounding square so the pivot stays put. */
  const ROT_CACHE = {};
  function rotations(name) {
    if (ROT_CACHE[name]) return ROT_CACHE[name];
    const base = SHAPES[name], size = Math.max(...base.map(([x, y]) => Math.max(x, y))) + 1;
    const out = [base];
    for (let r = 1; r < 4; r++) out.push(out[r - 1].map(([x, y]) => [size - 1 - y, x]));
    return (ROT_CACHE[name] = out);
  }
  const cellsOf = p => rotations(p.name)[p.rot].map(([x, y]) => [p.x + x, p.y + y]);

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /** Fair randomiser: the whole piece set shuffled into a bag, dealt in order, then a new bag.
   *  Colours come from their own shuffled bag of the four colours, so no colour drought either. */
  function makeBag(seed) {
    const r = rng(seed), shapes = [], colors = [];
    const refill = (arr, src) => { const a = src.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } arr.push(...a); };
    return { next() { if (!shapes.length) refill(shapes, PIECE_SET); if (!colors.length) refill(colors, [1, 2, 3, 4]); return { name: shapes.shift(), color: colors.shift() }; }, r };
  }

  const emptyBoard = () => Array.from({ length: H }, () => Array(W).fill(0));
  const clone = b => b.map(r => r.slice());

  function fits(board, p) {
    for (const [x, y] of cellsOf(p)) {
      if (x < 0 || x >= W || y >= H) return false;
      if (y >= 0 && board[y][x]) return false;
    }
    return true;
  }
  function spawn(board, item) {
    const shape = rotations(item.name)[0], w = Math.max(...shape.map(c => c[0])) + 1, h = Math.max(...shape.map(c => c[1])) + 1;
    return { name: item.name, color: item.name === 'CRATE' ? CRATE : item.color, rot: 0, x: Math.floor((W - w) / 2), y: -h + 1 };
  }
  /** Rotate with nudges: if the turned piece overlaps a wall or cargo, try sliding it 1 or 2 cells
   *  sideways, or 1 up, before giving up. */
  const KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0], [-1, -1], [1, -1]];
  const mid = cells => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const [x, y] of cells) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } return [(a + b) / 2, (c + d) / 2]; };
  function rotate(board, p, dir) {
    const rot = (p.rot + (dir > 0 ? 1 : 3)) % 4;
    // Turn about the piece's true centre. Rounding to whole cells leaves a half-cell remainder, which
    // the piece carries (fx, fy) so the centre never creeps: four turns always come back home.
    const [ox, oy] = mid(cellsOf(p)), cx = ox + (p.fx || 0), cy = oy + (p.fy || 0);
    const [rx, ry] = mid(rotations(p.name)[rot]);
    const bx = Math.round(cx - rx), by = Math.round(cy - ry);
    for (const [dx, dy] of KICKS) {
      const x = bx + dx, y = by + dy;
      const q = { ...p, rot, x, y, fx: cx + dx - (x + rx), fy: cy + dy - (y + ry) };
      if (fits(board, q)) return q;
    }
    return null;
  }
  function dropY(board, p) { let q = p; while (fits(board, { ...q, y: q.y + 1 })) q = { ...q, y: q.y + 1 }; return q.y; }

  /** Write a piece into the board. Returns false if any part is still above the top (a top-out). */
  function place(board, p) {
    let ok = true;
    for (const [x, y] of cellsOf(p)) { if (y < 0) ok = false; else board[y][x] = p.color; }
    return ok;
  }

  // ---------- clears and chains ----------
  /** Cells to clear right now: every full row, plus every group of 8+ same-colour cargo cells
   *  connected edge to edge. Returns { cells: Set of "y,x", rows: [y...], groups: [[...cells]] }. */
  function findClears(board) {
    const cells = new Set(), rows = [], groups = [];
    for (let y = 0; y < H; y++) if (board[y].every(v => v)) { rows.push(y); for (let x = 0; x < W; x++) cells.add(y * W + x); }
    const seen = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = board[y][x];
      if (!c || c > COLORS || seen[y * W + x]) continue;
      const group = [], stack = [[x, y]]; seen[y * W + x] = 1;
      while (stack.length) {
        const [cx, cy] = stack.pop(); group.push(cy * W + cx);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[ny * W + nx] || board[ny][nx] !== c) continue;
          seen[ny * W + nx] = 1; stack.push([nx, ny]);
        }
      }
      if (group.length >= GROUP_MIN) { groups.push(group); for (const g of group) cells.add(g); }
    }
    return { cells, rows, groups };
  }
  /** Every column drops its cells straight down to close gaps. */
  function collapse(board) {
    for (let x = 0; x < W; x++) {
      let write = H - 1;
      for (let y = H - 1; y >= 0; y--) if (board[y][x]) { const v = board[y][x]; board[y][x] = 0; board[write][x] = v; write--; }
    }
  }
  /** Resolve clears until the board is still. Each pass is one chain step; scores multiply by the
   *  step number (×1, ×2, ×3 …). Returns the steps and the points before the level multiplier. */
  function resolve(board) {
    const steps = [];
    for (let step = 1; step < 50; step++) {
      const found = findClears(board);
      if (!found.cells.size) break;
      for (const k of found.cells) board[Math.floor(k / W)][k % W] = 0;
      collapse(board);
      const pts = (found.cells.size * 10 + found.rows.length * 60 + found.groups.length * 40) * step;
      steps.push({ step, cells: found.cells.size, rows: found.rows.length, groups: found.groups.length, pts, cleared: [...found.cells] });
    }
    return { steps, points: steps.reduce((a, s) => a + s.pts, 0) };
  }

  /** Junk sent to an opponent after a resolve: one row per row cleared beyond the first,
   *  plus two per chain step beyond the first, plus one for each colour group. */
  function junkFor(res) {
    if (!res.steps.length) return 0;
    const rows = res.steps.reduce((a, s) => a + s.rows, 0), groups = res.steps.reduce((a, s) => a + s.groups, 0);
    return Math.max(0, rows - 1) + (res.steps.length - 1) * 2 + groups;
  }
  /** Push junk rows up from the bottom, each with one gap. Returns false if cargo is pushed off the top. */
  function addJunk(board, n, r) {
    let ok = true;
    const gap = Math.floor(r() * W);
    for (let k = 0; k < n; k++) {
      if (board[0].some(v => v)) ok = false;
      board.shift();
      const row = Array(W).fill(JUNK); row[(gap + (r() < 0.3 ? 1 + Math.floor(r() * (W - 1)) : 0)) % W] = 0;
      board.push(row);
    }
    return ok;
  }

  /** Gravity: seconds per row by level (level rises every 10 clears). */
  const gravity = level => Math.max(0.03, 0.85 * Math.pow(0.84, level - 1));
  const LOCK_DELAY = 0.5, LOCK_RESETS = 15;

  // ---------- bot: tries every rotation and column, scores the board after resolving ----------
  function evaluate(board) {
    let holes = 0, agg = 0, bump = 0, maxH = 0, adj = 0, prev = -1;
    for (let x = 0; x < W; x++) {
      let h = 0, seenTop = false;
      for (let y = 0; y < H; y++) {
        if (board[y][x]) { if (!seenTop) { h = H - y; seenTop = true; } }
        else if (seenTop) holes++;
      }
      agg += h; maxH = Math.max(maxH, h); if (prev >= 0) bump += Math.abs(h - prev); prev = h;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = board[y][x]; if (!c || c > COLORS) continue;
      if (x + 1 < W && board[y][x + 1] === c) adj++;
      if (y + 1 < H && board[y + 1][x] === c) adj++;
    }
    return -0.5 * agg - 3.5 * holes - 0.35 * bump - (maxH > 13 ? (maxH - 13) * 6 : 0) + 0.25 * adj;
  }
  function placements(board, item) {
    const out = [], rots = item.name === 'O4' || item.name === 'X5' || item.name === 'CRATE' ? 1 : 4;
    for (let rot = 0; rot < rots; rot++) {
      const cells = rotations(item.name)[rot], w = Math.max(...cells.map(c => c[0])) + 1;
      for (let x = 0; x + w <= W; x++) {
        const p = { name: item.name, color: item.name === 'CRATE' ? CRATE : item.color, rot, x, y: -4 };
        if (!fits(board, p)) continue;
        p.y = dropY(board, p);
        out.push(p);
      }
    }
    return out;
  }
  /** Best placement for a piece. `noise` (0..1) makes weaker bots pick worse moves sometimes. */
  function bestMove(board, item, r = Math.random, noise = 0) {
    let best = null, bestScore = -Infinity;
    for (const p of placements(board, item)) {
      const b = clone(board);
      if (!place(b, p)) continue;
      const res = resolve(b);
      const sc = evaluate(b) + res.points * 0.08 + (noise ? (r() - 0.5) * noise * 30 : 0);
      if (sc > bestScore) { bestScore = sc; best = p; }
    }
    return best;
  }

  const api = { W, H, COLORS, CRATE, JUNK, GROUP_MIN, SHAPES, PIECE_SET, rotations, cellsOf, rng, makeBag, emptyBoard, clone, fits, spawn, rotate, dropY, place, findClears, collapse, resolve, junkFor, addJunk, gravity, LOCK_DELAY, LOCK_RESETS, evaluate, placements, bestMove };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StackyardLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
