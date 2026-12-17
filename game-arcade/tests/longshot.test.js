// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../games/longshot/logic.js');
global.window = global.window || {};
window.LONGSHOT_PROMPTS = [];
for (const f of ['places', 'science', 'history', 'sport', 'arts']) require(`../games/longshot/data-${f}.js`);
const PROMPTS = window.LONGSHOT_PROMPTS;
const byId = id => PROMPTS.find(p => p.id === id);

test('100 prompts in 6 packs, unique ids, each with a source, a note and five tiers', () => {
  assert.equal(PROMPTS.length, 100);
  assert.equal(new Set(PROMPTS.map(p => p.id)).size, 100);
  for (const p of PROMPTS) {
    assert.ok(L.PACKS.some(k => k.id === p.pack), p.id);
    assert.ok(p.source && p.source.length > 3, `${p.id} needs a source`);
    assert.ok(p.note, `${p.id} needs a note`);
    assert.equal(p.tiers.length, 5, p.id);
    assert.ok(L.answerCount(p) >= 5, `${p.id} has too few answers`);
  }
  for (const k of L.PACKS) assert.ok(PROMPTS.filter(p => p.pack === k.id).length >= 7, k.id);
});

test('complete lists have the right number of answers', () => {
  const expect = { 'us-states': 50, 'us-capitals': 50, africa: 54, europe: 44, asia: 47, 'north-america': 23, oceania: 14, 'south-america': 12, landlocked: 45, eu: 27, nato: 32, 'japan-prefectures': 47, 'india-states': 28, 'mexico-states': 32, 'brazil-states': 27, 'london-boroughs': 33,
    elements: 118, constellations: 88, 'amino-acids': 20, penguins: 18, 'us-presidents': 45, 'uk-pms': 58, 'bible-books': 66, nfl: 32, nba: 30, mlb: 30, nhl: 32, 'f1-champions': 34, 'chess-champions': 18, shakespeare: 38, pixar: 29, bond: 25, ghibli: 25, greek: 24, 'nato-alphabet': 26 };
  for (const [id, n] of Object.entries(expect)) assert.equal(L.answerCount(byId(id)), n, id);
});

test('no answer is shown twice in a prompt, and no explicit spelling belongs to two answers unless meant to be ambiguous', () => {
  const allowedShared = new Set(['georgebush', 'james', 'simon', 'pitt', 'grenville', 'samuel', 'kings', 'corinthians', 'chronicles', 'timothy', 'peter', 'thessalonians', 'henryiv', 'henry4', 'henryvi', 'henry6']);
  for (const p of PROMPTS) {
    const idx = L.index(p);
    const shown = idx.answers.map(a => L.normalize(a.display, idx.strip));
    assert.equal(new Set(shown).size, shown.length, `${p.id} repeats an answer`);
    for (const [k, set] of idx.strong) if (set.size > 1) assert.ok(allowedShared.has(k), `${p.id}: "${k}" matches ${set.size} answers`);
  }
});

test('matching ignores case, accents, punctuation and articles', () => {
  const ok = (id, s, want) => { const m = L.match(byId(id), s); assert.equal(m.status, 'ok', `${id}: ${s}`); assert.equal(m.answer, want); };
  ok('us-states', '  new   YORK ', 'New York');
  ok('africa', "Côte d'Ivoire", 'Ivory Coast');
  ok('ghibli', 'Nausicaä', 'Nausicaa of the Valley of the Wind');
  ok('shakespeare', 'the tempest', 'The Tempest');
  ok('shakespeare', 'Tempest', 'The Tempest');
  ok('us-presidents', 'John Kennedy', 'John F. Kennedy');
  ok('us-presidents', 'JFK', 'John F. Kennedy');
  ok('us-presidents', 'lincoln', 'Abraham Lincoln');
  ok('nfl', 'Cowboys', 'Dallas Cowboys');
  ok('mlb', 'red sox', 'Boston Red Sox');
  ok('penguins', 'Emperor penguin', 'Emperor');
  ok('vitamins', 'vitamin b12', 'B12');
  ok('bible-books', 'First Kings', '1 Kings');
  ok('bible-books', 'john', 'John');
});

test('shared names ask for more detail instead of guessing', () => {
  const amb = (id, s) => assert.equal(L.match(byId(id), s).status, 'ambiguous', `${id}: ${s}`);
  amb('us-presidents', 'Adams'); amb('us-presidents', 'Roosevelt'); amb('us-presidents', 'George Bush'); amb('us-presidents', 'Harrison');
  amb('f1-champions', 'Hill'); amb('f1-champions', 'Rosberg');
  amb('uk-pms', 'Pitt'); amb('apostles', 'James'); amb('bible-books', 'Samuel'); amb('shakespeare', 'Henry IV');
  amb('mlb', 'Sox');
  assert.equal(L.match(byId('pixar'), 'Story').status, 'invalid');        // no short forms for titles
  assert.equal(L.match(byId('us-states'), 'Dakota').status, 'invalid');
});

test('small typos count only when they point at exactly one answer; unlisted answers never count', () => {
  const m1 = L.match(byId('us-states'), 'Missisippi');
  assert.equal(m1.status, 'ok'); assert.equal(m1.answer, 'Mississippi'); assert.equal(m1.typo, true);
  assert.equal(L.match(byId('elements'), 'Molybdenm').answer, 'Molybdenum');
  assert.equal(L.match(byId('shakespeare'), 'Henry VII').status, 'invalid');   // one letter from two plays
  assert.equal(L.match(byId('olympians'), 'Hades').status, 'invalid');
  assert.equal(L.match(byId('constellations'), 'Big Dipper').status, 'invalid');
  assert.equal(L.match(byId('elements'), 'Og').status, 'invalid');           // symbols are not accepted
  assert.equal(L.match(byId('us-states'), 'Ohi').status, 'invalid');          // short words get no typo help
  assert.equal(L.match(byId('us-states'), '').status, 'empty');
});

test('scoring: tier points, streak bonus from the third valid answer, double or nothing', () => {
  assert.equal(L.score({ tier: 4, valid: true, wager: false, streakBefore: 0 }).points, 100);
  assert.equal(L.score({ tier: 0, valid: true, wager: false, streakBefore: 1 }).points, 10);
  assert.equal(L.score({ tier: 2, valid: true, wager: false, streakBefore: 2 }).points, 60);
  assert.equal(L.score({ tier: 1, valid: true, wager: true, streakBefore: 0 }).points, 50);
  assert.equal(L.score({ tier: 0, valid: true, wager: true, streakBefore: 0 }).points, 0);   // common answers lose the wager
  assert.equal(L.score({ tier: 3, valid: true, wager: true, streakBefore: 5 }).points, 192);
  assert.equal(L.score({ tier: 3, valid: false, wager: true, streakBefore: 5 }).points, 0);
});

test('daily rounds are stable and varied; unlimited never repeats until the pool is used up', () => {
  const d = L.dailyRound(PROMPTS, 16);
  assert.deepEqual(d, L.dailyRound(PROMPTS, 16));
  assert.equal(d.length, 7); assert.equal(new Set(d).size, 7);
  assert.notDeepEqual(d, L.dailyRound(PROMPTS, 17));
  const packs = d.map(id => byId(id).pack); for (const k of new Set(packs)) assert.ok(packs.filter(x => x === k).length <= 2);
  let seen = [], all = [];
  const r = L.rng(5);
  for (let k = 0; k < 14; k++) { const out = L.drawUnseen(PROMPTS, seen, 7, r); all.push(...out.ids); seen = out.seen; }
  assert.equal(new Set(all.slice(0, 98)).size, 98);                         // 14 rounds: first 98 all different
  const next = L.drawUnseen(PROMPTS, seen, 7, r);                          // 2 left, then a fresh pool
  assert.equal(new Set(next.ids).size, 7);
  assert.ok(next.ids.filter(id => !all.includes(id)).length === 2);
});

test('share text has no prompts or answers', () => {
  const s = L.shareText('Longshot #5', [{ valid: true, tier: 4 }, { valid: false }, { valid: true, tier: 1, wager: true }], 150);
  assert.equal(s, 'Longshot #5 🔭 150 pts\n🌟⬛🔵²');
});

test('computer rivals give only listed answers, and harder rivals find rarer ones', () => {
  const r = L.rng(5), avg = {};
  for (const skill of ['easy', 'normal', 'hard']) {
    let tiers = 0, n = 0, miss = 0;
    for (const p of PROMPTS) for (let k = 0; k < 6; k++) {
      const a = L.rivalAnswer(p, skill, r);
      if (!a) { miss++; continue; }
      const m = L.match(p, a.answer);
      assert.equal(m.status, 'ok', `${p.id}: ${a.answer}`);
      assert.equal(m.tier, a.tier);
      tiers += a.tier; n++;
    }
    avg[skill] = tiers / n;
    assert.ok(miss > 0 && miss < n);
  }
  assert.ok(avg.easy < avg.normal && avg.normal < avg.hard, JSON.stringify(avg));
});
