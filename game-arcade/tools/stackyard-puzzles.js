#!/usr/bin/env node
// Builds games/stackyard/puzzles.js: 40 puzzle stages, each proved solvable by a beam search
// that plays the exact piece list with straight hard drops (players can also slide and hold,
// so they have at least these options). Goals are set from what the search reached.
// usage: node tools/stackyard-puzzles.js
const fs = require('fs');
const path = require('path');
const S = require('../games/stackyard/logic.js');

const COLOR_CELLS = b => b.flat().filter(v => v >= 1 && v <= S.COLORS).length;

function makeBoard(r, rows, junkRows) {
  for (let attempt = 0; attempt < 500; attempt++) {
    const b = S.emptyBoard();
    for (let k = 0; k < junkRows; k++) { const y = S.H - 1 - k; const gap = Math.floor(r() * S.W); for (let x = 0; x < S.W; x++) b[y][x] = x === gap ? 0 : S.JUNK; }
    // clustered colour patches so chains are possible: grow small blobs of one colour
    for (let y = S.H - 1 - junkRows; y > S.H - 1 - junkRows - rows; y--) {
      for (let x = 0; x < S.W; x++) {
        if (r() < 0.22) continue;
        const left = x > 0 ? b[y][x - 1] : 0, below = y < S.H - 1 ? b[y + 1][x] : 0;
        const pick = r();
        b[y][x] = pick < 0.35 && left >= 1 && left <= 4 ? left : pick < 0.6 && below >= 1 && below <= 4 ? below : 1 + Math.floor(r() * 4);
      }
    }
    S.collapse(b);
    S.resolve(b);                                        // settle any accidental clears: stages start still
    if (COLOR_CELLS(b) < rows * 4) continue;             // too much fell away
    return b;
  }
  return null;
}

function metric(goal, st) {
  if (goal === 'rows') return st.rows;
  if (goal === 'chain') return st.chain;
  if (goal === 'clear') return st.colorLeft === 0 ? 1 : 0;
  return st.score;
}
/** Beam search over the fixed piece list. Returns the best final state for the goal, with moves. */
function solve(board, pieces, goal, width = 70) {
  let beam = [{ b: board, rows: 0, chain: 0, score: 0, colorLeft: COLOR_CELLS(board), moves: [], dead: false }];
  for (const item of pieces) {
    const next = [];
    for (const st of beam) {
      for (const p of S.placements(st.b, item)) {
        const b = S.clone(st.b);
        if (!S.place(b, p)) continue;
        const res = S.resolve(b);
        const rows = st.rows + res.steps.reduce((a, s) => a + s.rows, 0);
        next.push({ b, rows, chain: Math.max(st.chain, res.steps.length), score: st.score + res.points, colorLeft: COLOR_CELLS(b), moves: [...st.moves, { x: p.x, rot: p.rot }] });
      }
    }
    if (!next.length) return null;
    // keep the most promising: goal progress first, then fewer colour cells, then a flatter board
    next.sort((a, c) => metric(goal, c) - metric(goal, a) || a.colorLeft - c.colorLeft || S.evaluate(c.b) - S.evaluate(a.b));
    const seen = new Set();
    beam = [];
    for (const st of next) { const k = st.b.map(r => r.join('')).join('|'); if (seen.has(k)) continue; seen.add(k); beam.push(st); if (beam.length >= width) break; }
  }
  beam.sort((a, c) => metric(goal, c) - metric(goal, a));
  return beam[0];
}

// stage plan: [goal type, pieces, colour rows, junk rows]
const plan = [];
for (let i = 0; i < 40; i++) {
  const t = i / 39;
  const goal = i < 8 ? 'rows' : i < 16 ? 'chain' : i < 24 ? (i % 2 ? 'clear' : 'chain') : i < 32 ? (i % 3 === 0 ? 'rows' : i % 3 === 1 ? 'chain' : 'clear') : (i % 2 ? 'clear' : 'chain');
  plan.push(goal === 'clear'
    ? { goal, pieces: 3 + Math.round(t * 3), rows: 2 + Math.round(t * 1.5), junk: 1 + (i % 2) }
    : { goal, pieces: 2 + Math.round(t * 3), rows: 3 + Math.round(t * 4), junk: i < 10 ? 0 : 1 + (i % 3) });
}

const out = [];
const r = S.rng(2026);
let tries = 0;
for (let i = 0; i < plan.length; i++) {
  const pl = plan[i];
  let made = null;
  for (let k = 0; k < 1600 && !made; k++) {
    if (k && k % 400 === 0 && pl.pieces < 6) pl.pieces++;   // still nothing: allow one more piece
    tries++;
    const board = makeBoard(r, pl.rows, pl.junk);
    if (!board) continue;
    const bag = S.makeBag(Math.floor(r() * 1e9)), pieces = Array.from({ length: pl.pieces }, () => bag.next());
    const best = solve(board, pieces, pl.goal);
    if (!best) continue;
    let target = metric(pl.goal, best);
    if (pl.goal === 'rows') { if (target < 1) continue; if (i < 4) target = Math.max(1, target - 1); }
    if (pl.goal === 'chain') { const want = k >= 800 ? 2 : i < 12 ? 2 : i < 28 ? 2 + (i % 2) : 3; if (target < want) continue; target = want; }
    if (pl.goal === 'clear' && target !== 1) continue;
    made = { board: board.map(row => row.join('')), pieces: pieces.map(p => [p.name, p.color]), goal: pl.goal, target, solution: best.moves };
  }
  if (!made) { console.error('could not build stage', i + 1, pl); process.exit(1); }
  out.push(made);
  process.stdout.write(`stage ${i + 1}: ${made.goal} ${made.target} with ${made.pieces.length} pieces\n`);
}
const file = path.join(__dirname, '../games/stackyard/puzzles.js');
fs.writeFileSync(file, '// Stackyard puzzle stages, built and proved solvable by tools/stackyard-puzzles.js.\n// board rows top to bottom (0 empty, 1-4 cargo, 6 junk); pieces in order; solution = one way to do it.\nwindow.STACKYARD_PUZZLES = ' + JSON.stringify(out) + ';\nif (typeof module !== "undefined") module.exports = window.STACKYARD_PUZZLES;\n');
console.log('wrote', out.length, 'stages after', tries, 'boards');
