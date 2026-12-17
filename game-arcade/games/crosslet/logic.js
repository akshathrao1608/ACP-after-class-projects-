// Crosslet rules with no page code: numbering, entries, validation, the daily schedule and share text.
// Also used by tools/crosslet-generate.js and tests/crosslet.test.js.
(function (root) {
  'use strict';
  const N = 5;
  const START = Date.UTC(2026, 10, 23);   // Monday 23 November 2026 is puzzle #1
  const DAY = 86400000;
  const REPEAT_WINDOW = 14;

  const isBlack = (g, r, c) => r < 0 || c < 0 || r >= N || c >= N || g[r][c] === '#';

  /** Number the grid the usual way and list every entry: {dir:'A'|'D', num, r, c, len, answer, cells}. */
  function entries(grid) {
    const out = [];
    let num = 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (isBlack(grid, r, c)) continue;
      const a = isBlack(grid, r, c - 1) && !isBlack(grid, r, c + 1);
      const d = isBlack(grid, r - 1, c) && !isBlack(grid, r + 1, c);
      if (!a && !d) continue;
      num++;
      if (a) { const cells = []; for (let k = c; !isBlack(grid, r, k); k++) cells.push([r, k]); out.push({ dir: 'A', num, r, c, len: cells.length, cells, answer: cells.map(([y, x]) => grid[y][x]).join('') }); }
      if (d) { const cells = []; for (let k = r; !isBlack(grid, k, c); k++) cells.push([k, c]); out.push({ dir: 'D', num, r, c, len: cells.length, cells, answer: cells.map(([y, x]) => grid[y][x]).join('') }); }
    }
    return out;
  }
  /** Number shown in each cell (0 for none). */
  function numbers(grid) {
    const nums = Array.from({ length: N }, () => Array(N).fill(0));
    for (const e of entries(grid)) nums[e.r][e.c] = e.num;
    return nums;
  }

  /** Every problem with one puzzle: shape, letters, crossings, entry length, clues and duplicates. */
  function validatePuzzle(p, { needLetters = true } = {}) {
    const errs = [];
    const g = p && p.grid;
    if (!Array.isArray(g) || g.length !== N || g.some(r => typeof r !== 'string' || r.length !== N)) return ['Grid must be 5 rows of 5 characters.'];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const ch = g[r][c];
      if (ch === '#') continue;
      if (needLetters ? !/[A-Z]/.test(ch) : !/[A-Z.]/.test(ch)) errs.push(`Square ${r + 1},${c + 1} needs a letter.`);
      const across = !isBlack(g, r, c - 1) || !isBlack(g, r, c + 1);
      const down = !isBlack(g, r - 1, c) || !isBlack(g, r + 1, c);
      if (!across || !down) errs.push(`Square ${r + 1},${c + 1} is not in both an across and a down word.`);
    }
    const es = entries(g);
    if (!es.length) errs.push('The grid has no words.');
    for (const e of es) if (e.len < 3) errs.push(`${e.num}${e.dir === 'A' ? ' Across' : ' Down'} is shorter than 3 letters.`);
    // all white squares connected
    const seen = new Set(), start = es[0];
    if (start) {
      const st = [[start.r, start.c]];
      while (st.length) { const [r, c] = st.pop(), k = r * N + c; if (seen.has(k) || isBlack(g, r, c)) continue; seen.add(k); st.push([r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]); }
      const whites = g.join('').replace(/#/g, '').length;
      if (seen.size !== whites) errs.push('All white squares must connect.');
    }
    const words = es.map(e => e.answer).filter(w => !w.includes('.'));
    const dup = words.filter((w, i) => words.indexOf(w) !== i);
    if (dup.length) errs.push(`Repeated answer: ${[...new Set(dup)].join(', ')}.`);
    for (const e of es) {
      const clue = ((e.dir === 'A' ? p.across : p.down) || {})[e.num];
      if (!clue || !String(clue).trim()) errs.push(`${e.num} ${e.dir === 'A' ? 'Across' : 'Down'} needs a clue.`);
      else if (needLetters && String(clue).toUpperCase().split(/[^A-Z]+/).includes(e.answer)) errs.push(`${e.num} ${e.dir === 'A' ? 'Across' : 'Down'}: the clue contains its own answer.`);
    }
    for (const d of ['across', 'down']) for (const n of Object.keys((p && p[d]) || {})) {
      if (!es.some(e => e.num === +n && (e.dir === 'A') === (d === 'across'))) errs.push(`Clue ${n} ${d} has no matching entry.`);
    }
    return errs;
  }
  /** Validate a whole set, plus: no answer used twice within any 14-day window (the schedule cycles). */
  function validateSet(puzzles, windowDays = REPEAT_WINDOW) {
    const errs = [];
    puzzles.forEach((p, i) => validatePuzzle(p).forEach(e => errs.push(`#${i + 1}: ${e}`)));
    const words = puzzles.map(p => new Set(entries(p.grid).map(e => e.answer)));
    const n = puzzles.length;
    for (let i = 0; i < n; i++) for (let k = 1; k < Math.min(windowDays, n); k++) {
      const j = (i + k) % n;
      for (const w of words[i]) if (words[j].has(w)) errs.push(`${w} appears in #${i + 1} and #${j + 1}, ${k} days apart.`);
    }
    return errs;
  }

  // ---------- schedule ----------
  const dayNumber = (date = new Date()) => Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - START) / DAY);
  /** Puzzle #n (1-based) is content index (n-1) mod count. */
  const puzzleFor = (n, count) => ((n - 1) % count + count) % count;
  const dateOf = n => new Date(START + (n - 1) * DAY);
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  /** Share text: no letters, no grid contents. */
  function shareText(n, seconds, gold, used) {
    const mark = gold ? '🟨 Gold' : used ? `✔ with ${used}` : '✔';
    return `Crosslet #${n} · ${fmtTime(seconds)} · ${mark}`;
  }
  /** Current streak of consecutive days solved on the day, ending today or yesterday. */
  function streak(solvedDays, today) {
    let d = solvedDays.has(today) ? today : today - 1, n = 0;
    while (solvedDays.has(d)) { n++; d--; }
    return n;
  }

  const api = { N, START, REPEAT_WINDOW, WEEKDAYS, entries, numbers, validatePuzzle, validateSet, dayNumber, puzzleFor, dateOf, fmtTime, shareText, streak };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CrossletLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
