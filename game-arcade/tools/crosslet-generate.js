// Crosslet generator: fills 30 grids from tools/data/crosslet-words.json, then validates the whole set.
// Difficulty rises through each week (Monday easiest): later days use grids with fewer black squares
// and allow lower-scored (more trivia-heavy) words. No answer repeats within any 14 days, wrapping
// round from puzzle 30 to puzzle 1 because the schedule cycles.
// Writes games/crosslet/puzzles.js and tools/crosslet-clues-review.md (for a human to review clues).
// Run: node tools/crosslet-generate.js [seed]
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('../games/crosslet/logic.js');
const WORDS = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/crosslet-words.json'), 'utf8'));
const COUNT = 30;
const DAYS = [   // weekday: patterns to try in order, lowest word score allowed
  { name: 'Monday', patterns: ['##.../#..../...../....#/...##'], min: 3 },
  { name: 'Tuesday', patterns: ['...##/....#/...../#..../##...'], min: 3 },
  { name: 'Wednesday', patterns: ['#...#/...../...../...../#...#', '##.../#..../...../....#/...##'], min: 2 },
  { name: 'Thursday', patterns: ['##.../...../...../...../...##', '...##/....#/...../#..../##...'], min: 2 },
  { name: 'Friday', patterns: ['#..../#..../...../....#/....#', '##.../...../...../...../...##'], min: 1 },
  { name: 'Saturday', patterns: ['...##/...../...../...../##...', '#..../#..../...../....#/....#'], min: 1 },
  { name: 'Sunday', patterns: ['#..../...../...../...../....#', '...##/...../...../...../##...'], min: 1 },
];
let seed = +(process.argv[2] || 99);
const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const byLen = {};
for (const [w, v] of Object.entries(WORDS)) (byLen[w.length] = byLen[w.length] || []).push({ w, s: v.score });

const everUsed = new Map();   // word -> times used anywhere in the set so far
function fill(pattern, min, banned) {
  const grid = pattern.split('/').map(r => [...r]);
  const slots = L.entries(pattern.split('/'));
  const used = new Set();
  let nodes = 0;
  const pool = {};
  for (const len of [3, 4, 5]) pool[len] = (byLen[len] || []).filter(x => x.s >= min && !banned.has(x.w));
  const inPool = new Set(Object.values(pool).flat().map(x => x.w));
  const current = s => s.cells.map(([r, c]) => grid[r][c]).join('');
  function candidates(s) {
    const pat = current(s);
    return pool[s.len].filter(x => !used.has(x.w) && [...pat].every((ch, i) => ch === '.' || ch === x.w[i]));
  }
  function solve() {
    if (++nodes > 150000) return false;
    let best = null, bestC = null;
    for (const s of slots) {
      if (!current(s).includes('.')) continue;
      const c = candidates(s);
      if (!c.length) return false;
      if (!best || c.length < bestC.length) { best = s; bestC = c; }
    }
    if (!best) {
      // every slot is full: all answers must be real, distinct words
      const all = slots.map(current);
      return all.every(w => inPool.has(w)) && new Set(all).size === all.length;
    }
    // weighted shuffle: higher scores first more often
    const order = bestC.map(x => ({ x, k: rand() * (1 + x.s) * (everUsed.has(x.w) ? 0.12 : 1) })).sort((a, b) => b.k - a.k).map(o => o.x);
    const before = best.cells.map(([r, c]) => grid[r][c]);
    for (const { w } of order.slice(0, 40)) {
      best.cells.forEach(([r, c], i) => { grid[r][c] = w[i]; });
      used.add(w);
      // crossing words completed by this placement must be real and new
      const ok = slots.every(s => { const cur = current(s); return cur.includes('.') || s === best || (inPool.has(cur) && (!used.has(cur) || slots.filter(o => current(o) === cur).length === 1)); });
      if (ok && solve()) return true;
      used.delete(w);
      best.cells.forEach(([r, c], i) => { grid[r][c] = before[i]; });
    }
    return false;
  }
  return solve() ? grid.map(r => r.join('')) : null;
}

const puzzles = [];
const wordsOf = p => L.entries(p.grid).map(e => e.answer);
for (let i = 0; i < COUNT; i++) {
  const day = DAYS[i % 7];
  const banned = new Set();
  for (let k = 1; k < L.REPEAT_WINDOW; k++) {
    if (i - k >= 0) wordsOf(puzzles[i - k]).forEach(w => banned.add(w));
    const j = i + k - COUNT;                          // wrap: puzzles near the end sit next to the first ones
    if (j >= 0 && j < i) wordsOf(puzzles[j]).forEach(w => banned.add(w));
  }
  let grid = null, used = '';
  let limit = 3;
  const overlapOk = g => { const ws = L.entries(g).map(e => e.answer); return puzzles.every(p => { const o = new Set(wordsOf(p)); return ws.filter(w => o.has(w)).length <= limit; }); };
  // try the day's own pattern hard first, then fall back to the easier one
  const tries = [...day.patterns, '##.../#..../...../....#/...##', '...##/....#/...../#..../##...'];
  for (const pat of tries) {
    for (let attempt = 0; attempt < (pat === day.patterns[0] ? 20 : 30) && !grid; attempt++) {
      limit = attempt >= 15 ? 5 : 3;
      const g = fill(pat, day.min - (attempt >= 8 ? 1 : 0), banned);
      if (g && overlapOk(g)) { grid = g; used = pat; }
    }
    if (grid) break;
  }
  if (!grid) throw new Error(`could not fill puzzle ${i + 1} (${day.name})`);
  const p = { grid, across: {}, down: {}, level: (i % 7) + 1 };
  wordsOf(p).forEach(w => everUsed.set(w, (everUsed.get(w) || 0) + 1));
  for (const e of L.entries(grid)) {
    const clues = WORDS[e.answer].clues;
    (e.dir === 'A' ? p.across : p.down)[e.num] = clues[i % clues.length];
  }
  puzzles.push(p);
  process.stdout.write(`#${i + 1} ${day.name.slice(0, 3)} ${used === day.patterns[0] ? '' : '(fallback) '}${grid.join(' ')}\n`);
}
const errs = L.validateSet(puzzles);
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }

const header = `// Crosslet: 30 original 5x5 puzzles, made by tools/crosslet-generate.js from tools/data/crosslet-words.json
// and checked by CrossletLogic.validateSet. level 1-7 follows the weekday (Monday 1 = easiest).
`;
fs.writeFileSync(path.join(__dirname, '../games/crosslet/puzzles.js'), header + 'window.CROSSLET_PUZZLES = [\n' + puzzles.map(p => JSON.stringify(p)).join(',\n') + '\n];\n');
const md = ['# Crosslet clues for review', '', 'Generated by `node tools/crosslet-generate.js`. Edit clues in `tools/data/crosslet-words.json` (or a puzzle directly in `games/crosslet/puzzles.js`) and rerun the tests.', ''];
puzzles.forEach((p, i) => {
  md.push(`## #${i + 1} · ${DAYS[i % 7].name}`, '', '```', ...p.grid, '```', '');
  for (const e of L.entries(p.grid)) md.push(`- ${e.num} ${e.dir === 'A' ? 'Across' : 'Down'} — ${e.answer}: ${(e.dir === 'A' ? p.across : p.down)[e.num]}`);
  md.push('');
});
fs.writeFileSync(path.join(__dirname, 'crosslet-clues-review.md'), md.join('\n'));
console.log(`OK: ${puzzles.length} puzzles, set validated`);
