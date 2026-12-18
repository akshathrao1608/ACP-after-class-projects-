// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../games/crosslet/logic.js');
global.window = global.window || {};
require('../games/crosslet/puzzles.js');
const PUZ = window.CROSSLET_PUZZLES;

test('the shipped set: 80 puzzles, all valid, no answer repeated within 14 days (cyclic)', () => {
  assert.equal(PUZ.length, 80);
  assert.deepEqual(C.validateSet(PUZ), []);
});

test('difficulty follows the weekday and no two puzzles are near-copies', () => {
  PUZ.forEach((p, i) => assert.equal(p.level, (i % 7) + 1));
  const words = PUZ.map(p => new Set(C.entries(p.grid).map(e => e.answer)));
  for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
    const shared = [...words[i]].filter(w => words[j].has(w)).length;
    assert.ok(shared <= 5, `#${i + 1} and #${j + 1} share ${shared} answers`);
  }
});

test('numbering follows the usual rule', () => {
  const g = ['##ABC', '#DEFG', 'HIJKL', 'MNOP#', 'QRS##'];
  const es = C.entries(g);
  assert.deepEqual(es.filter(e => e.dir === 'A').map(e => [e.num, e.answer]), [[1, 'ABC'], [4, 'DEFG'], [5, 'HIJKL'], [6, 'MNOP'], [7, 'QRS']]);
  assert.deepEqual(es.filter(e => e.dir === 'D').map(e => [e.num, e.answer]), [[1, 'AEJOS'], [2, 'BFKP'], [3, 'CGL'], [4, 'DINR'], [5, 'HMQ']]);
});

test('the validator catches unchecked squares, short entries, missing clues and repeats', () => {
  const clues = g => { const a = {}, d = {}; for (const e of C.entries(g)) (e.dir === 'A' ? a : d)[e.num] = 'clue'; return { across: a, down: d }; };
  // a two-letter entry and an unchecked square
  const g1 = ['AB#CD', 'EFGHI', 'JKLMN', 'OPQRS', 'TUVWX'];
  const e1 = C.validatePuzzle({ grid: g1, ...clues(g1) });
  assert.ok(e1.some(e => /shorter than 3/.test(e)));
  const g2 = ['#####', 'ABCDE', '#####', '#####', '#####'];
  assert.ok(C.validatePuzzle({ grid: g2, ...clues(g2) }).some(e => /not in both/.test(e)));
  const ok = PUZ[0];
  assert.deepEqual(C.validatePuzzle(ok), []);
  const noClue = { ...ok, across: { ...ok.across } }; delete noClue.across[Object.keys(noClue.across)[0]];
  assert.ok(C.validatePuzzle(noClue).some(e => /needs a clue/.test(e)));
  const rep = ['CAT##', 'AREA#', 'TEACH', '#AGEE', '##CAT'];
  assert.ok(C.validatePuzzle({ grid: rep, ...clues(rep) }).some(e => /Repeated answer: CAT/.test(e)));
  assert.ok(C.validateSet([PUZ[0], PUZ[0]]).some(e => /days apart/.test(e)));
});

test('schedule, streaks and spoiler-free share text', () => {
  assert.equal(C.dayNumber(new Date(2026, 10, 23)), 0);
  assert.equal(C.dayNumber(new Date(2026, 11, 17)), 24);
  assert.equal(C.puzzleFor(1, 30), 0); assert.equal(C.puzzleFor(31, 30), 0); assert.equal(C.puzzleFor(30, 30), 29);
  assert.equal(C.streak(new Set([3, 4, 5]), 5), 3);
  assert.equal(C.streak(new Set([3, 4]), 5), 2);       // today not solved yet: the streak still counts
  assert.equal(C.streak(new Set([3]), 5), 0);
  const s = C.shareText(12, 75, true, '');
  assert.equal(s, 'Crosslet #12 · 1:15 · 🟨 Gold');
  for (const p of PUZ) for (const e of C.entries(p.grid)) assert.ok(!s.includes(e.answer));
});

test('puzzles #31-80 mix trivia categories, and #1-30 are unchanged', () => {
  const NAMES = ['gk', 'history', 'sport', 'geo', 'science', 'arts'];
  const used = new Set();
  let strong = 0;
  for (const p of PUZ.slice(30)) {
    const cats = Object.values(p.cats || {});
    cats.forEach(c => { assert.ok(NAMES.includes(c), c); used.add(c); });
    for (const k of Object.keys(p.cats)) { const n = +k.slice(1); assert.ok((k[0] === 'A' ? p.across : p.down)[n], k); }
    assert.ok(cats.length >= 1);
    if (cats.length >= 4 && new Set(cats).size >= 3) strong++;
  }
  assert.equal(used.size, NAMES.length);
  assert.ok(strong >= 35, `${strong} of 50 puzzles have 4+ trivia clues in 3+ categories`);
  // the first 30 are the originally shipped grids (fingerprint of #1 and #30)
  assert.deepEqual(PUZ[0].grid, ['##TWO', '#LOAD', 'LEAVE', 'EASY#', 'ANT##']);
  assert.deepEqual(PUZ[29].grid, ['##TOO', '#ROAR', 'LATTE', 'UTAH#', 'GEL##']);
});
