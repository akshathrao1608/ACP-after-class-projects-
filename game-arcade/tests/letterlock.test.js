// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../games/letterlock/logic.js');

const f = (g, a) => L.feedback(g, a).map(m => ({ locked: 'L', loose: 'o', absent: '.' }[m])).join('');

test('all locked and all absent', () => {
  assert.equal(f('crane', 'crane'), 'LLLLL');
  assert.equal(f('ghost', 'audio'), '..o..');
  assert.equal(f('xyzq', 'abcd'), '....');
});

test('repeated letter in guess, single in answer: only one is marked', () => {
  assert.equal(f('speed', 'abide'), '..o.o');
  assert.equal(f('eerie', 'crane'), '..o.L');   // the locked final E uses the only E
  assert.equal(f('lllll', 'hello'), '..LL.');
});

test('exact repeated-letter cases', () => {
  assert.equal(f('aabb', 'bbaa'), 'oooo');      // two of each, all in other spots
  assert.equal(f('eeee', 'tree'), '..LL');      // four Es guessed, two in the answer, both locked
  assert.equal(f('geese', 'eerie'), '.Lo.L');   // two locked Es, one E left over for position 3
  assert.equal(f('sassy', 'class'), 'oo.L.');   // locked S takes one S, the first S takes the other
  assert.equal(f('hello', 'world'), '...Lo');
  assert.equal(f('banana', 'abacus'), 'oo.o..'); // answer has two As, so only two As are marked
  assert.equal(f('tattoo', 'potato'), 'ooL.oL');
  assert.equal(f('array', 'radar'), 'oooL.');
  assert.equal(f('alloy', 'llama'), 'oLo..');
  assert.equal(f('mommy', 'momma'), 'LLLL.');
});

test('feedback counts every letter of the answer at most once', () => {
  const words = ['apple', 'level', 'sassy', 'mommy', 'eerie', 'geese', 'llama', 'banal', 'bobby', 'kayak'];
  for (const a of words) for (const g of words) {
    const m = L.feedback(g, a), used = {};
    m.forEach((x, i) => { if (x !== 'absent') used[g[i]] = (used[g[i]] || 0) + 1; });
    for (const c in used) assert.ok(used[c] <= [...a].filter(x => x === c).length, `${g} vs ${a}: ${c}`);
    for (let i = 0; i < 5; i++) assert.equal(m[i] === 'locked', g[i] === a[i]);
  }
});

test('hard mode requires locked letters in place and revealed counts', () => {
  const hist = [{ word: 'sassy', marks: L.feedback('sassy', 'class') }];
  assert.equal(L.hardModeError('class', hist), null);
  assert.match(L.hardModeError('bossy', hist), /contain A/);
  assert.match(L.hardModeError('cases', hist), /Letter 4 must be S/);
  const h2 = [{ word: 'geese', marks: L.feedback('geese', 'eerie') }];
  assert.match(L.hardModeError('feeds', h2), /Letter 5 must be E/);
  assert.equal(L.hardModeError('eerie', h2), null);
  const h3 = [{ word: 'tree', marks: L.feedback('tree', 'deer') }];   // absent, loose, locked, loose
  assert.equal(L.hardModeError('reed', h3), null);
  assert.match(L.hardModeError('rues', h3), /2 × E/);
  assert.match(L.hardModeError('feed', h3), /contain R/);
});

test('keyboard keeps the best state per letter', () => {
  const ks = L.keyStates([{ word: 'sassy', marks: L.feedback('sassy', 'class') }]);
  assert.equal(ks.s, 'locked'); assert.equal(ks.a, 'loose'); assert.equal(ks.y, 'absent');
});

test('daily words are stable and cycle without repeats', () => {
  const list = ['aaaa', 'bbbb', 'cccc', 'dddd', 'eeee'];
  const seen = new Set();
  for (let d = 0; d < 5; d++) seen.add(L.dailyWord(list, 4, d));
  assert.equal(seen.size, 5);
  assert.equal(L.dailyWord(list, 4, 3), L.dailyWord(list, 4, 8));
});

test('vault perks', () => {
  assert.equal(L.vaultGuesses(4, 2), 8);
  const rm = L.lettersToRemove('crane', { z: 'absent' }, 1);
  assert.equal(rm.length, 5);
  for (const c of rm) { assert.ok(!'crane'.includes(c)); assert.notEqual(c, 'z'); }
  assert.equal(L.vowelToReveal('crane', new Set([2])), 4);
  assert.equal(L.vowelToReveal('crwth', new Set()), null);
});
