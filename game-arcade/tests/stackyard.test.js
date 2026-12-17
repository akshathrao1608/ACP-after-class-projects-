// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../games/stackyard/logic.js');

/** Build a board from rows written top to bottom, aligned to the floor. '.' empty, 1-4 colours, C crate, J junk. */
function board(...rows) {
  const b = S.emptyBoard(), map = { '.': 0, '1': 1, '2': 2, '3': 3, '4': 4, C: S.CRATE, J: S.JUNK };
  rows.forEach((r, i) => { assert.equal(r.length, S.W, `row "${r}" must be ${S.W} wide`); [...r].forEach((ch, x) => { b[S.H - rows.length + i][x] = map[ch]; }); });
  return b;
}
const pic = (b, n) => b.slice(S.H - n).map(r => r.map(v => ({ 0: '.', [S.CRATE]: 'C', [S.JUNK]: 'J' }[v] ?? String(v))).join(''));
const count = b => b.flat().filter(Boolean).length;

test('a full row clears and the cells above fall by column', () => {
  const b = board(
    '1........',
    '.2.......',
    '123412341');
  const res = S.resolve(b);
  assert.equal(res.steps.length, 1);
  assert.equal(res.steps[0].rows, 1);
  assert.deepEqual(pic(b, 3), [
    '.........',
    '.........',
    '12.......']);
});

test('columns fall independently, closing every gap (overhangs do not hold)', () => {
  const b = board(
    '3.4......',
    '.........',
    '1.2......',
    'JJJJJJJJJ');
  S.resolve(b);
  assert.deepEqual(pic(b, 3), [
    '.........',
    '3.4......',
    '1.2......']);
});

test('eight connected cells of one colour clear; seven do not', () => {
  const seven = board(
    '1111.....',
    '111......');
  assert.equal(S.resolve(seven).steps.length, 0);
  const eight = board(
    '1111.....',
    '1111.....');
  const res = S.resolve(eight);
  assert.equal(res.steps.length, 1);
  assert.equal(res.steps[0].groups, 1);
  assert.equal(count(eight), 0);
});

test('diagonal touches do not connect a group', () => {
  const b = board(
    '1.1.1.1..',
    '.1.1.1.1.');
  assert.equal(S.findClears(b).groups.length, 0);
});

test('an irregular group of exactly 8 clears and leaves neighbours alone', () => {
  const b = board(
    '22.......',
    '2223.....',
    '..23.....',
    '..22.....');
  // 2s: (0,0)(1,0) (0,1)(1,1)(2,1) (2,2) (2,3)(3,3) = 8
  const res = S.resolve(b);
  assert.equal(res.steps[0].groups, 1);
  assert.equal(res.steps[0].cells, 8);
  assert.deepEqual(pic(b, 2), [
    '...3.....',
    '...3.....']);
});

test('crates and junk never form colour groups but do clear in full rows', () => {
  const crates = board(
    'CCCC.....',
    'CCCC.....',
    'JJJJ.....');
  assert.equal(S.findClears(crates).cells.size, 0);
  const row = board('CCJ123412');
  S.resolve(row);
  assert.equal(count(row), 0);
});

test('a row and a group in the same step count each cell once', () => {
  const b = board(
    '1111.....',
    '111123412');
  const f = S.findClears(b);
  assert.equal(f.rows.length, 1);
  assert.equal(f.groups.length, 1);
  assert.equal(f.cells.size, 9 + 4);   // the row, plus the four 1s above it
});

test('two separate groups in one step', () => {
  const b = board(
    '1111.3333',
    '1111.3333');
  const res = S.resolve(b);
  assert.equal(res.steps.length, 1);
  assert.equal(res.steps[0].groups, 2);
  assert.equal(count(b), 0);
});

test('a row clear drops cargo into a group: a 2-step chain scoring double', () => {
  // the 4s above the full row fall onto the other 4s and make a group of 8
  const b = board(
    '4444.....',
    '123123123',
    '4444.....');
  const res = S.resolve(b);
  assert.equal(res.steps.length, 2);
  assert.equal(res.steps[0].rows, 1);
  assert.equal(res.steps[1].groups, 1);
  assert.equal(res.steps[1].pts, (8 * 10 + 40) * 2);
  assert.equal(count(b), 0);
});

test('a three-step chain', () => {
  const b = board(
    '3333.....',
    '2222.....',
    '141414141',
    '2222.....',
    '3333.....');
  // step 1: row; 2s fall onto 2s (group of 8); step 3: 3s fall onto 3s
  const res = S.resolve(b);
  assert.deepEqual(res.steps.map(s => s.rows + s.groups), [1, 1, 1]);
  assert.deepEqual(res.steps.map(s => s.step), [1, 2, 3]);
  assert.equal(count(b), 0);
  assert.equal(S.junkFor(res), 0 + 2 * 2 + 2);
});

test('a group clear can complete a row lower down by letting cells fall into it', () => {
  // the 1-group sits on top of a single cell; after it clears, the 2 above falls into the gap in the row
  const b = board(
    '2........',
    '1111.....',
    '1111.....',
    '.23412341');
  const res = S.resolve(b);
  assert.equal(res.steps.length, 2);
  assert.equal(res.steps[1].rows, 1);
  assert.equal(count(b), 0);
});

test('resolve always leaves a still board and conserves cells (fuzz)', () => {
  const r = S.rng(99);
  for (let n = 0; n < 400; n++) {
    const b = S.emptyBoard();
    for (let y = 6; y < S.H; y++) for (let x = 0; x < S.W; x++) if (r() < 0.8) b[y][x] = 1 + Math.floor(r() * 4);
    S.collapse(b);
    const before = count(b), res = S.resolve(b);
    const cleared = res.steps.reduce((a, s) => a + s.cells, 0);
    assert.equal(count(b), before - cleared);
    assert.equal(S.findClears(b).cells.size, 0);
    for (let x = 0; x < S.W; x++) { let gap = false; for (let y = 0; y < S.H; y++) { if (!b[y][x]) gap = true; } }
    // no floating cells after a resolve that cleared something
    if (res.steps.length) for (let x = 0; x < S.W; x++) { let seen = false; for (let y = 0; y < S.H; y++) { if (b[y][x]) seen = true; else assert.equal(seen, false, 'floating cell'); } }
  }
});

test('the bag deals the whole piece set before repeating, and colours evenly', () => {
  const bag = S.makeBag(5);
  assert.equal(S.PIECE_SET.length, 21);
  for (let round = 0; round < 3; round++) {
    const names = new Set();
    for (let k = 0; k < 21; k++) names.add(bag.next().name);
    assert.equal(names.size, 21);
  }
  const bag2 = S.makeBag(6), cols = {};
  for (let k = 0; k < 40; k++) { const c = bag2.next().color; cols[c] = (cols[c] || 0) + 1; }
  assert.deepEqual(Object.values(cols), [10, 10, 10, 10]);
  for (const n of S.PIECE_SET) { const c = S.SHAPES[n].length; assert.ok(c >= 3 && c <= 5, n); }
});

test('four rotations come back to the start; rotating against a wall nudges', () => {
  for (const n of S.PIECE_SET) {
    const r = S.rotations(n);
    const key = cells => cells.map(c => c.join(',')).sort().join(' ');
    assert.equal(key(r[0]), key(S.rotations(n)[0]));
    // rotating 4 times by 90 degrees gives back the same cell set
    let cells = r[0];
    const size = Math.max(...r[0].map(([x, y]) => Math.max(x, y))) + 1;
    for (let k = 0; k < 4; k++) cells = cells.map(([x, y]) => [size - 1 - y, x]);
    assert.equal(key(cells), key(r[0]));
  }
  const b = S.emptyBoard();
  const key = p => S.cellsOf(p).map(c => c.join(',')).sort().join(' ');
  // four turns in open space bring every piece back to the same cells, both ways
  for (const n of S.PIECE_SET) for (const dir of [1, -1]) {
    let p = { name: n, color: 1, rot: 0, x: 3, y: 6 };
    const start = key(p);
    for (let k = 0; k < 4; k++) p = S.rotate(b, p, dir);
    assert.equal(key(p), start, `${n} drifted turning ${dir}`);
  }
  // a vertical I against either wall can still turn (nudged back inside)
  for (const n of ['I4', 'I5']) for (const side of ['left', 'right']) {
    let p = { name: n, color: 1, rot: 1, x: 0, y: 6 };
    const xs = S.cellsOf(p).map(c => c[0]);
    p.x += side === 'left' ? -Math.min(...xs) : S.W - 1 - Math.max(...xs);
    assert.ok(S.fits(b, p));
    const q = S.rotate(b, p, 1);
    assert.ok(q && S.fits(b, q), `${n} cannot turn at the ${side} wall`);
  }
});

test('locking above the top is a top-out; junk rows push up with a gap', () => {
  const b = S.emptyBoard();
  assert.equal(S.place(b, { name: 'I3', color: 1, rot: 1, x: 0, y: -1 }), false);
  const j = S.emptyBoard();
  assert.equal(S.addJunk(j, 3, S.rng(1)), true);
  for (let y = S.H - 3; y < S.H; y++) assert.equal(j[y].filter(v => v === 0).length, 1);
});

test('the bot plays 300 pieces without topping out', () => {
  const bag = S.makeBag(11), b = S.emptyBoard();
  let cleared = 0;
  for (let k = 0; k < 300; k++) {
    const item = bag.next(), mv = S.bestMove(b, item);
    assert.ok(mv, `no move for piece ${k}`);
    assert.ok(S.place(b, mv), `topped out at piece ${k}`);
    cleared += S.resolve(b).steps.length;
  }
  assert.ok(cleared > 20);
});

test('all 40 puzzle stages are solvable: replaying each stored solution meets its goal', () => {
  global.window = global.window || {};
  const P = require('../games/stackyard/puzzles.js');
  assert.equal(P.length, 40);
  P.forEach((st, i) => {
    const b = st.board.map(r => [...r].map(Number));
    assert.equal(b.length, S.H); assert.ok(b.every(r => r.length === S.W));
    assert.equal(S.findClears(b).cells.size, 0, `stage ${i + 1} starts with a clear`);
    let rows = 0, chain = 0;
    st.pieces.forEach(([name, color], k) => {
      const mv = st.solution[k];
      const p = { name, color, rot: mv.rot, x: mv.x, y: -4 };
      assert.ok(S.fits(b, p), `stage ${i + 1} piece ${k + 1} cannot enter`);
      p.y = S.dropY(b, p);
      assert.ok(S.place(b, p), `stage ${i + 1} piece ${k + 1} tops out`);
      const res = S.resolve(b);
      rows += res.steps.reduce((a, s) => a + s.rows, 0); chain = Math.max(chain, res.steps.length);
    });
    const colorLeft = b.flat().filter(v => v >= 1 && v <= 4).length;
    const got = st.goal === 'rows' ? rows : st.goal === 'chain' ? chain : colorLeft === 0 ? 1 : 0;
    assert.ok(got >= st.target, `stage ${i + 1} (${st.goal} ${st.target}) replay got ${got}`);
  });
});
