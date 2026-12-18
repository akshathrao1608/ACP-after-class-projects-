// Crosslet page: solving, timer and pause, check and reveal, archive and streaks, and the puzzle editor.
(() => {
  'use strict';
  const C = window.CrossletLogic, PUZ = window.CROSSLET_PUZZLES, N = C.N;
  const STORE = 'arcadeshelf.crosslet.v1';
  const $ = id => document.getElementById(id);
  const sfx = n => { try { window.Sfx && Sfx.play(n); } catch (e) { /* optional */ } };
  let store = {};
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }
  store.solved = store.solved || {}; store.progress = store.progress || {};
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* ignore */ } };
  const today = () => C.dayNumber() + 1;          // today's puzzle number (1-based)

  // ---------- solving state ----------
  let P = null;          // {n, puzzle, entries, letters[], marks[], elapsed, checks, reveals, solved, custom}
  let sel = { r: 0, c: 0, dir: 'A' };
  let paused = false, lastTick = 0;
  const idx = (r, c) => r * N + c;
  const black = (r, c) => P.puzzle.grid[r][c] === '#';

  function open(n, custom) {
    const puzzle = custom || PUZ[C.puzzleFor(n, PUZ.length)];
    const saved = !custom && store.progress[n];
    P = { n, puzzle, custom: !!custom, entries: C.entries(puzzle.grid), nums: C.numbers(puzzle.grid),
      letters: saved ? saved.letters.split('') : Array(N * N).fill(' '), marks: saved ? saved.marks.split('') : Array(N * N).fill('.'),
      elapsed: saved ? saved.elapsed : 0, checks: saved ? saved.checks : 0, reveals: saved ? saved.reveals : 0, solved: !custom && !!store.solved[n] };
    const first = P.entries[0];
    sel = { r: first.r, c: first.c, dir: first.dir };
    if (P.entries.every(e => e.dir === 'D' || false) && first.dir === 'D') sel.dir = 'D';
    paused = false;
    $('pausedCover').hidden = true;
    showView('play');
    buildGrid(); buildClues(); render();
    if (P.solved) showDone(); else $('donePanel').hidden = true;
  }
  function save() {
    if (!P || P.custom) return;
    store.progress[P.n] = { letters: P.letters.join(''), marks: P.marks.join(''), elapsed: Math.floor(P.elapsed), checks: P.checks, reveals: P.reveals };
    persist();
  }
  const entryAt = (r, c, dir) => P.entries.find(e => e.dir === dir && e.cells.some(([y, x]) => y === r && x === c));
  const curEntry = () => entryAt(sel.r, sel.c, sel.dir) || entryAt(sel.r, sel.c, sel.dir === 'A' ? 'D' : 'A');

  // ---------- drawing ----------
  function buildGrid() {
    const g = $('grid');
    g.innerHTML = '';
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const d = document.createElement('div');
      d.className = 'cl-cell' + (black(r, c) ? ' black' : '');
      d.dataset.r = r; d.dataset.c = c;
      if (!black(r, c)) { d.setAttribute('role', 'gridcell'); if (P.nums[r][c]) d.innerHTML = `<span class="n">${P.nums[r][c]}</span>`; d.append(document.createElement('span')); }
      g.append(d);
    }
  }
  function buildClues() {
    for (const [dir, id] of [['A', 'acrossList'], ['D', 'downList']]) {
      $(id).innerHTML = P.entries.filter(e => e.dir === dir).map(e => `<li data-dir="${dir}" data-num="${e.num}"><b>${e.num}</b><span>${esc(clueOf(e))}${catTag(e)}</span></li>`).join('');
    }
  }
  const clueOf = e => (e.dir === 'A' ? P.puzzle.across : P.puzzle.down)[e.num];
  const CAT_NAME = { gk: 'GK', history: 'History', sport: 'Sport', geo: 'Geography', science: 'Science', arts: 'Arts' };
  const catOf = e => (P.puzzle.cats || {})[e.dir + e.num];
  const catTag = e => { const c = catOf(e); return c ? ` <i class="cl-cat cat-${c}">${CAT_NAME[c] || c}</i>` : ''; };
  function render() {
    const e = curEntry();
    if (e) sel.dir = e.dir;
    const inWord = new Set(e ? e.cells.map(([r, c]) => idx(r, c)) : []);
    for (const d of $('grid').children) {
      const r = +d.dataset.r, c = +d.dataset.c, i = idx(r, c);
      if (black(r, c)) continue;
      d.lastChild.textContent = P.letters[i] === ' ' ? '' : P.letters[i];
      const m = P.marks[i];
      d.className = 'cl-cell' + (r === sel.r && c === sel.c ? ' sel' : inWord.has(i) ? ' word' : '') + (m === 'x' ? ' wrong' : m === 'r' ? ' revealed' : m === 'k' ? ' ok' : '');
    }
    $('clueBar').innerHTML = e ? `<b>${e.num}${e.dir === 'A' ? 'A' : 'D'}</b>${esc(clueOf(e))}${catTag(e)}` : '';
    const cross = entryAt(sel.r, sel.c, sel.dir === 'A' ? 'D' : 'A');
    for (const li of document.querySelectorAll('.cl-clues li')) {
      const en = P.entries.find(x => x.dir === li.dataset.dir && x.num === +li.dataset.num);
      li.className = (en === e ? 'cur' : en === cross ? 'cross' : '') + (en.cells.every(([r, c]) => P.letters[idx(r, c)] !== ' ') ? ' full' : '');
    }
    $('pTitle').textContent = P.custom ? 'Your puzzle' : `Crosslet #${P.n}`;
    $('pSub').textContent = P.custom ? 'from the editor' : `${C.WEEKDAYS[(P.n - 1) % 7]} · ${C.dateOf(P.n).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · difficulty ${'●'.repeat(P.puzzle.level || 1)}${'○'.repeat(7 - (P.puzzle.level || 1))}`;
    $('timer').textContent = C.fmtTime(P.elapsed);
  }
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  // ---------- movement and typing ----------
  function select(r, c) {
    if (black(r, c)) return;
    if (r === sel.r && c === sel.c) toggleDir();
    else { sel.r = r; sel.c = c; if (!entryAt(r, c, sel.dir)) sel.dir = sel.dir === 'A' ? 'D' : 'A'; }
    render();
  }
  function toggleDir() { const o = sel.dir === 'A' ? 'D' : 'A'; if (entryAt(sel.r, sel.c, o)) sel.dir = o; }
  function move(dr, dc) {
    const want = dr ? 'D' : 'A';
    if (sel.dir !== want && entryAt(sel.r, sel.c, want)) { sel.dir = want; render(); return; }
    let r = sel.r + dr, c = sel.c + dc;
    while (r >= 0 && c >= 0 && r < N && c < N && black(r, c)) { r += dr; c += dc; }
    if (r >= 0 && c >= 0 && r < N && c < N) { sel.r = r; sel.c = c; }
    render();
  }
  function clueStep(delta) {
    const list = [...P.entries.filter(e => e.dir === 'A'), ...P.entries.filter(e => e.dir === 'D')];
    let k = list.indexOf(curEntry());
    for (let n = 0; n < list.length; n++) {
      k = (k + delta + list.length) % list.length;
      const e = list[k];
      if (e.cells.some(([r, c]) => P.letters[idx(r, c)] === ' ') || n === list.length - 1) { goEntry(e); return; }
    }
  }
  function goEntry(e) {
    const empty = e.cells.find(([r, c]) => P.letters[idx(r, c)] === ' ') || e.cells[0];
    sel = { r: empty[0], c: empty[1], dir: e.dir };
    render();
  }
  function type(ch) {
    if (!P || paused || P.solved) return;
    const i = idx(sel.r, sel.c);
    if (P.marks[i] === 'r') { advance(); return; }       // revealed squares are locked
    P.letters[i] = ch; P.marks[i] = '.';
    sfx('key');
    advance();
    save(); render(); checkSolved();
  }
  function advance() {
    const e = curEntry(); if (!e) return;
    const k = e.cells.findIndex(([r, c]) => r === sel.r && c === sel.c);
    // next empty square later in this word, else earlier in it, else the next clue
    const later = e.cells.slice(k + 1).find(([r, c]) => P.letters[idx(r, c)] === ' ');
    const earlier = e.cells.slice(0, k).find(([r, c]) => P.letters[idx(r, c)] === ' ');
    const next = later || earlier;
    if (next) { sel.r = next[0]; sel.c = next[1]; }
    else if (k < e.cells.length - 1) { sel.r = e.cells[k + 1][0]; sel.c = e.cells[k + 1][1]; }
    else if (P.letters.some((l, j) => l === ' ' && !black(Math.floor(j / N), j % N))) clueStep(1);
    render();
  }
  function backspace() {
    if (!P || paused || P.solved) return;
    const i = idx(sel.r, sel.c);
    if (P.letters[i] !== ' ' && P.marks[i] !== 'r') { P.letters[i] = ' '; P.marks[i] = '.'; }
    else {
      const e = curEntry(), k = e.cells.findIndex(([r, c]) => r === sel.r && c === sel.c);
      if (k > 0) { sel.r = e.cells[k - 1][0]; sel.c = e.cells[k - 1][1]; const j = idx(sel.r, sel.c); if (P.marks[j] !== 'r') { P.letters[j] = ' '; P.marks[j] = '.'; } }
    }
    save(); render();
  }

  // ---------- check, reveal, solve ----------
  function cellsFor(scope) {
    if (scope === 'square') return [[sel.r, sel.c]];
    if (scope === 'word') return curEntry().cells;
    const all = []; for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!black(r, c)) all.push([r, c]); return all;
  }
  function check(scope) {
    if (P.solved) return;
    let wrong = 0;
    for (const [r, c] of cellsFor(scope)) {
      const i = idx(r, c);
      if (P.letters[i] === ' ' || P.marks[i] === 'r') continue;
      if (P.letters[i] === P.puzzle.grid[r][c]) P.marks[i] = 'k'; else { P.marks[i] = 'x'; wrong++; }
    }
    P.checks++;
    sfx(wrong ? 'bad' : 'good');
    toast(wrong ? `${wrong} wrong` : 'All correct so far');
    save(); render();
  }
  function reveal(scope) {
    if (P.solved) return;
    for (const [r, c] of cellsFor(scope)) { const i = idx(r, c); if (P.letters[i] !== P.puzzle.grid[r][c]) { P.letters[i] = P.puzzle.grid[r][c]; P.marks[i] = 'r'; } }
    P.reveals++;
    sfx('flip');
    save(); render(); checkSolved();
  }
  function checkSolved() {
    const full = P.letters.every((l, i) => l !== ' ' || black(Math.floor(i / N), i % N));
    if (!full) return;
    const right = P.letters.every((l, i) => black(Math.floor(i / N), i % N) || l === P.puzzle.grid[Math.floor(i / N)][i % N]);
    if (!right) { toast('The grid is full, but something is not right yet'); sfx('bad'); return; }
    P.solved = true;
    if (!P.custom) {
      const gold = P.checks === 0 && P.reveals === 0;
      store.solved[P.n] = { time: Math.floor(P.elapsed), gold, onDay: P.n === today(), checks: P.checks, reveals: P.reveals };
      persist();
    }
    sfx('win');
    render(); showDone();
  }
  function showDone() {
    const panel = $('donePanel');
    if (P.custom) { panel.innerHTML = `<h2>Solved!</h2><p>${C.fmtTime(P.elapsed)}. <button class="btn small" id="backEd">Back to the editor</button></p>`; panel.hidden = false; $('backEd').onclick = () => showView('editor'); return; }
    const s = store.solved[P.n];
    const used = [s.checks ? `${s.checks} check${s.checks > 1 ? 's' : ''}` : '', s.reveals ? `${s.reveals} reveal${s.reveals > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
    const text = C.shareText(P.n, s.time, s.gold, used);
    panel.innerHTML = `<h2>${s.gold ? '<span class="gold">Gold!</span> ' : ''}Solved in ${C.fmtTime(s.time)}</h2>
      <p>${s.gold ? 'No checks, no reveals.' : `Used ${used}.`} Current streak: <b>${streakNow()}</b> day${streakNow() === 1 ? '' : 's'}.</p>
      <pre id="shareText">${esc(text)}</pre><p><button class="btn primary small" id="shareBtn">Copy result</button> <button class="btn small" id="toArch">Archive</button></p>`;
    panel.hidden = false;
    $('shareBtn').onclick = () => copy(text);
    $('toArch').onclick = () => showView('archive');
  }
  function streakNow() {
    const days = new Set(Object.entries(store.solved).filter(([, v]) => v.onDay).map(([n]) => +n));
    return C.streak(days, today());
  }

  // ---------- pause and timer ----------
  function setPaused(v) {
    if (!P || P.solved) return;
    paused = v;
    $('pausedCover').hidden = !v;
    $('grid').style.visibility = v ? 'hidden' : '';
    $('clueBar').style.visibility = v ? 'hidden' : '';
    document.querySelector('.cl-clues').style.visibility = v ? 'hidden' : '';
    $('pauseBtn').textContent = v ? 'Resume' : 'Pause';
    save();
  }
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(1, (now - lastTick) / 1000); lastTick = now;
    if (P && !P.solved && !paused && !$('playView').hidden && !document.hidden) {
      const before = Math.floor(P.elapsed);
      P.elapsed += dt;
      if (Math.floor(P.elapsed) !== before) { $('timer').textContent = C.fmtTime(P.elapsed); if (Math.floor(P.elapsed) % 5 === 0) save(); }
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && P && !P.solved && !$('playView').hidden) setPaused(true); });

  // ---------- input ----------
  $('grid').addEventListener('click', e => { const d = e.target.closest('.cl-cell'); if (d && !paused) select(+d.dataset.r, +d.dataset.c); });
  for (const id of ['acrossList', 'downList']) $(id).addEventListener('click', e => { const li = e.target.closest('li'); if (li && !paused) goEntry(P.entries.find(x => x.dir === li.dataset.dir && x.num === +li.dataset.num)); });
  $('prevClue').onclick = () => !paused && clueStep(-1);
  $('nextClue').onclick = () => !paused && clueStep(1);
  $('clueBar').onclick = () => { if (!paused) { toggleDir(); render(); } };
  document.addEventListener('keydown', e => {
    if ($('playView').hidden || !P) return;
    if (e.target.closest && e.target.closest('input, textarea')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (paused) { if (e.key === 'Enter' || e.key === ' ') { setPaused(false); e.preventDefault(); } return; }
    const k = e.key;
    if (/^[a-zA-Z]$/.test(k)) { type(k.toUpperCase()); e.preventDefault(); }
    else if (k === 'Backspace' || k === 'Delete') { backspace(); e.preventDefault(); }
    else if (k === 'ArrowLeft') { move(0, -1); e.preventDefault(); }
    else if (k === 'ArrowRight') { move(0, 1); e.preventDefault(); }
    else if (k === 'ArrowUp') { move(-1, 0); e.preventDefault(); }
    else if (k === 'ArrowDown') { move(1, 0); e.preventDefault(); }
    else if (k === 'Tab' || k === 'Enter') { clueStep(e.shiftKey ? -1 : 1); e.preventDefault(); }
    else if (k === ' ') { toggleDir(); render(); e.preventDefault(); }
  });
  // on-screen keyboard
  $('kb').innerHTML = ['QWERTYUIOP', 'ASDFGHJKL', '⇄ZXCVBNM⌫'].map(row => `<div class="r">${[...row].map(ch => `<button data-k="${ch}" class="${ch === '⌫' || ch === '⇄' ? 'wide' : ''}" aria-label="${ch === '⌫' ? 'Delete' : ch === '⇄' ? 'Switch direction' : ch}">${ch}</button>`).join('')}</div>`).join('');
  $('kb').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !P || paused) return;
    const k = b.dataset.k;
    if (k === '⌫') backspace(); else if (k === '⇄') { toggleDir(); render(); } else type(k);
  });
  $('pauseBtn').onclick = () => setPaused(!paused);
  $('resumeBtn').onclick = () => setPaused(false);
  function menu(btn, list, fn, attr) {
    btn.onclick = e => { e.stopPropagation(); const was = list.hidden; for (const m of document.querySelectorAll('.cl-drop')) m.hidden = true; list.hidden = !was; };
    list.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || paused || !P) return; list.hidden = true; fn(b.dataset[attr]); });
  }
  menu($('checkBtn'), $('checkMenu'), check, 'check');
  menu($('revealBtn'), $('revealMenu'), reveal, 'reveal');
  document.addEventListener('click', () => { for (const m of document.querySelectorAll('.cl-drop')) m.hidden = true; });

  // ---------- views ----------
  function showView(v) {
    $('playView').hidden = v !== 'play'; $('archiveView').hidden = v !== 'archive'; $('editorView').hidden = v !== 'editor';
    for (const b of document.querySelectorAll('.cl-tabs .btn')) b.classList.toggle('on', b.dataset.view === v);
    if (v === 'archive') buildArchive();
    if (v === 'editor') buildEditor();
  }
  for (const b of document.querySelectorAll('.cl-tabs .btn')) b.onclick = () => { const v = b.dataset.view; if (v === 'play') { if (!P || P.custom || P.n !== today()) open(today()); else showView('play'); } else showView(v); };
  function buildArchive() {
    const t = today(), solved = Object.values(store.solved);
    const golds = solved.filter(s => s.gold).length;
    const best = solved.length ? Math.min(...solved.map(s => s.time)) : null;
    // longest run of on-the-day solves
    const days = Object.entries(store.solved).filter(([, v]) => v.onDay).map(([n]) => +n).sort((a, b) => a - b);
    let longest = 0, run = 0; days.forEach((d, i) => { run = i && d === days[i - 1] + 1 ? run + 1 : 1; longest = Math.max(longest, run); });
    $('stats').innerHTML = `<div><b>${solved.length}</b>solved</div><div><b>${golds}</b>gold marks</div><div><b>${streakNow()}</b>current streak</div><div><b>${longest}</b>longest streak</div><div><b>${best === null ? '–' : C.fmtTime(best)}</b>fastest</div>`;
    const items = [];
    for (let n = t; n >= Math.max(1, t - 59); n--) {
      const s = store.solved[n], pr = store.progress[n];
      const st = s ? `<span class="st ${s.gold ? 'gold' : ''}">${s.gold ? '★ ' : '✔ '}${C.fmtTime(s.time)}</span>` : pr && pr.letters.trim() ? '<span class="st">In progress</span>' : '<span class="st">Not started</span>';
      items.push(`<button data-n="${n}"><b>#${n}</b>${n === t ? ' · today' : ''}<small>${C.WEEKDAYS[(n - 1) % 7]}, ${C.dateOf(n).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })}</small>${st}</button>`);
    }
    $('archive').innerHTML = items.join('');
    for (const b of $('archive').querySelectorAll('button')) b.onclick = () => open(+b.dataset.n);
  }

  // ---------- editor ----------
  let ed = { grid: Array.from({ length: N }, () => '.'.repeat(N).split('')), across: {}, down: {} }, blackMode = false;
  try { const saved = JSON.parse(localStorage.getItem(STORE + '.draft')); if (saved && saved.grid) ed = { grid: saved.grid.map(r => r.split('')), across: saved.across || {}, down: saved.down || {} }; } catch (e) { /* ignore */ }
  const edPuzzle = () => ({ grid: ed.grid.map(r => r.join('')), across: { ...ed.across }, down: { ...ed.down } });
  function buildEditor() {
    const g = $('edGrid');
    g.innerHTML = '';
    const nums = C.numbers(ed.grid.map(r => r.join('')));
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const d = document.createElement('div'), ch = ed.grid[r][c];
      d.className = 'cl-cell' + (ch === '#' ? ' black' : '');
      d.dataset.r = r; d.dataset.c = c;
      if (ch !== '#') { d.innerHTML = `${nums[r][c] ? `<span class="n">${nums[r][c]}</span>` : ''}<input maxlength="1" value="${ch === '.' ? '' : ch}" aria-label="Row ${r + 1} column ${c + 1}">`; }
      g.append(d);
    }
    edClues();
  }
  function edClues() {
    const p = edPuzzle(), es = C.entries(p.grid);
    // keep clues only for entries that still exist
    const keep = (d, dir) => Object.fromEntries(Object.entries(ed[d]).filter(([n]) => es.some(e => e.num === +n && e.dir === dir)));
    ed.across = keep('across', 'A'); ed.down = keep('down', 'D');
    $('edClues').innerHTML = es.map(e => `<label><span>${e.num}${e.dir} ${e.answer.replace(/\./g, '·')}</span><input data-d="${e.dir === 'A' ? 'across' : 'down'}" data-n="${e.num}" value="${esc((e.dir === 'A' ? ed.across : ed.down)[e.num] || '')}"></label>`).join('');
    edValidate();
  }
  function edValidate() {
    const errs = C.validatePuzzle(edPuzzle());
    $('edErrs').className = 'cl-errs' + (errs.length ? '' : ' ok');
    $('edErrs').innerHTML = errs.length ? errs.slice(0, 8).map(e => `<li>${esc(e)}</li>`).join('') + (errs.length > 8 ? `<li>…and ${errs.length - 8} more</li>` : '') : '<li>All checks pass: every square crosses, every entry has 3+ letters and a clue, no repeats.</li>';
    try { localStorage.setItem(STORE + '.draft', JSON.stringify(edPuzzle())); } catch (e) { /* ignore */ }
    return errs;
  }
  $('edGrid').addEventListener('click', e => {
    const d = e.target.closest('.cl-cell'); if (!d || !blackMode) return;
    const r = +d.dataset.r, c = +d.dataset.c, to = ed.grid[r][c] === '#' ? '.' : '#';
    ed.grid[r][c] = to;
    if ($('symm').checked) ed.grid[N - 1 - r][N - 1 - c] = to;
    buildEditor();
  });
  $('edGrid').addEventListener('input', e => {
    const inp = e.target, d = inp.closest('.cl-cell'), r = +d.dataset.r, c = +d.dataset.c;
    const ch = inp.value.toUpperCase().replace(/[^A-Z]/g, '').slice(-1);
    inp.value = ch; ed.grid[r][c] = ch || '.';
    if (ch) { const cells = [...$('edGrid').querySelectorAll('input')]; const k = cells.indexOf(inp); if (cells[k + 1]) cells[k + 1].focus(); }
    edClues();
    const again = $('edGrid').querySelector(`[data-r="${r}"][data-c="${c}"] input`);
    if (!ch && again) again.focus();
  });
  $('edGrid').addEventListener('keydown', e => {
    if (e.key !== 'Backspace' || e.target.value) return;
    const cells = [...$('edGrid').querySelectorAll('input')], k = cells.indexOf(e.target);
    if (cells[k - 1]) { cells[k - 1].focus(); e.preventDefault(); }
  });
  $('edClues').addEventListener('input', e => { const i = e.target; ed[i.dataset.d][i.dataset.n] = i.value; edValidate(); });
  $('blackMode').onclick = () => { blackMode = !blackMode; $('blackMode').textContent = `Black squares: ${blackMode ? 'on' : 'off'}`; $('edGrid').classList.toggle('blacking', blackMode); for (const i of $('edGrid').querySelectorAll('input')) i.readOnly = blackMode; };
  $('edClear').onclick = () => { ed = { grid: Array.from({ length: N }, () => '.'.repeat(N).split('')), across: {}, down: {} }; buildEditor(); };
  $('edExport').onclick = () => { if (edValidate().length) return toast('Fix the problems listed first'); $('edJson').value = JSON.stringify(edPuzzle(), null, 2); copy($('edJson').value); };
  $('edDownload').onclick = () => {
    if (edValidate().length) return toast('Fix the problems listed first');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(edPuzzle(), null, 2)], { type: 'application/json' }));
    a.download = 'crosslet-puzzle.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('edImport').onclick = () => {
    try {
      const p = JSON.parse($('edJson').value);
      if (!p || !Array.isArray(p.grid) || p.grid.length !== N || p.grid.some(r => typeof r !== 'string' || r.length !== N)) throw new Error('JSON needs a "grid" of 5 strings of 5 characters.');
      ed = { grid: p.grid.map(r => r.toUpperCase().replace(/[^A-Z#]/g, '.').split('')), across: p.across || {}, down: p.down || {} };
      buildEditor(); toast('Imported');
    } catch (err) { toast(err.message.startsWith('JSON') ? err.message : 'That is not valid puzzle JSON'); }
  };
  $('edPlay').onclick = () => { if (edValidate().length) return toast('Fix the problems listed first'); open(0, { ...edPuzzle(), level: 0 }); };

  let toastT = 0;
  function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800); }
  function copy(text) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied'), () => toast('Select the text and copy it')); }

  // ---------- start ----------
  const m = location.hash.match(/^#(\d+)$/);
  open(m && +m[1] >= 1 && +m[1] <= today() ? +m[1] : today());
  requestAnimationFrame(n => { lastTick = n; tick(n); });
  window.__crosslet = { get P() { return P; }, get sel() { return sel; }, open, type, check, reveal, showView, store: () => store, C };
})();
