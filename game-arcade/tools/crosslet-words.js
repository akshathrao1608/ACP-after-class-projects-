// Builds tools/data/crosslet-words.json: the scored, clued word list the Crosslet generator fills from.
// Source: the 806 answers and clues written for this site's earlier Pocket Cross puzzles
// (tools/data/pocketcross-puzzles.js, kept as an input after that game was retired).
// Score: 3 = everyday word (in Letterlock's common-answer lists, or a plain-word clue), 2 = general
// knowledge, 1 = trivia-heavy. Early-week puzzles use only high scores; late-week puzzles allow all.
// Run: node tools/crosslet-words.js
'use strict';
const fs = require('fs');
const path = require('path');
global.window = {};
require('./data/pocketcross-puzzles.js');
require('../games/letterlock/words.js');
const OLD = window.POCKET_CROSS_PUZZLES;
const common = new Set(Object.values(window.LETTERLOCK_ANSWERS).join(' ').toUpperCase().split(' '));
const { entries } = require('../games/crosslet/logic.js');

const words = {};
for (const p of OLD) {
  for (const e of entries(p.grid)) {
    const raw = (e.dir === 'A' ? p.across : p.down)[e.num];
    if (!raw) throw new Error(`missing clue for ${e.answer}`);
    const [cat, text] = raw.split('|');
    const w = words[e.answer] || (words[e.answer] = { clues: [], cats: new Set() });
    if (!w.clues.includes(text)) w.clues.push(text);
    w.cats.add(cat);
  }
}
const out = {};
for (const [word, w] of Object.entries(words).sort()) {
  const plain = w.cats.has('WORD') || w.cats.has('FOOD');
  const score = common.has(word) || (plain && word.length === 3) ? 3 : plain || w.cats.has('GK') || w.cats.has('SCI') || w.cats.has('GEO') ? 2 : 1;
  out[word] = { score, clues: w.clues };
}
fs.writeFileSync(path.join(__dirname, 'data/crosslet-words.json'), JSON.stringify(out, null, 0).replace(/\},"/g, '},\n"') + '\n');
const counts = {};
for (const [wd, v] of Object.entries(out)) { const k = `${wd.length}:${v.score}`; counts[k] = (counts[k] || 0) + 1; }
console.log(Object.keys(out).length, 'words', counts);
