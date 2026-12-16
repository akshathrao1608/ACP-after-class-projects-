// Pocket Cross: a small daily crossword. Puzzles come from puzzles.js (window.POCKET_CROSS_PUZZLES).
(() => {
  const $ = id => document.getElementById(id);
  const PUZZLES = window.POCKET_CROSS_PUZZLES || [];
  const N = 5;
  const STORE = 'arcadeshelf.pocketcross.v1';
  // Clue categories: every puzzle mixes several of these.
  const CATS = { GK: 'General knowledge', GEO: 'Geography', SCI: 'Science & nature', HIS: 'History', SPO: 'Sport', ART: 'Arts & entertainment', FOOD: 'Food & drink', WORD: 'Wordplay' };
  const CAT_SHORT = { GK: 'GK', GEO: 'Geo', SCI: 'Sci', HIS: 'Hist', SPO: 'Sport', ART: 'Arts', FOOD: 'Food', WORD: 'Word' };
  function catTag(cat) { const t = document.createElement('i'); t.className = 'pc-cat c-' + cat.toLowerCase(); t.textContent = CAT_SHORT[cat]; t.title = CATS[cat]; return t; }
  const EPOCH = new Date(2026, 0, 1); // puzzle 1 was "today" on 1 Jan 2026; the list then repeats

  const sfx = n => { try { window.Sfx && Sfx.play(n); } catch (e) {} };
  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  const data = Object.assign({ solved: {}, progress: {}, streak: 0, lastDaily: null, maxStreak: 0, autocheck: false }, load());
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) {} };

  function toast(msg, ms = 1800) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), ms);
  }
  const fmtTime = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const dayIndex = (d = new Date()) => Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 864e5);
  const todayId = () => ((dayIndex() % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
  const dateKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

  // ---------- Puzzle model ----------
  let P = null; // { id, sol[r][c] ('#' or letter), nums, words: {a: [...], d: [...]}, wordAt }
  let S = null; // play state: { fill, marks, r, c, dir, secs, running, done, assisted, pencil }

  function build(idx) {
    const raw = PUZZLES[idx];
    const sol = raw.grid.map(row => row.toUpperCase().split(''));
    const blk = (r, c) => r < 0 || c < 0 || r >= N || c >= N || sol[r][c] === '#';
    const nums = Array.from({ length: N }, () => Array(N).fill(0));
    const words = { a: [], d: [] };
    const wordAt = { a: [], d: [] };
    for (let r = 0; r < N; r++) { wordAt.a.push(Array(N).fill(null)); wordAt.d.push(Array(N).fill(null)); }
    let n = 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (blk(r, c)) continue;
      const sa = blk(r, c - 1) && !blk(r, c + 1), sd = blk(r - 1, c) && !blk(r + 1, c);
      if (sa || sd) nums[r][c] = ++n;
      for (const [dir, ok, dr, dc] of [['a', sa, 0, 1], ['d', sd, 1, 0]]) {
        if (!ok) continue;
        const cells = []; let y = r, x = c;
        while (!blk(y, x)) { cells.push([y, x]); y += dr; x += dc; }
        const rawClue = (dir === 'a' ? raw.across : raw.down)[n] || '';
        const m = /^([A-Z]+)\|(.*)$/.exec(rawClue); // "GEO|Capital of France": a category tag, then the clue
        const w = { dir, num: n, cells, answer: cells.map(([y2, x2]) => sol[y2][x2]).join(''), cat: m && CATS[m[1]] ? m[1] : '', clue: m ? m[2] : rawClue };
        words[dir].push(w);
        cells.forEach(([y2, x2]) => (wordAt[dir][y2][x2] = w));
      }
    }
    return { id: idx, raw, sol, blk, nums, words, wordAt, order: [...words.a, ...words.d] };
  }

  function freshState() {
    return { fill: Array.from({ length: N }, () => Array(N).fill('')), marks: Array.from({ length: N }, () => Array(N).fill('')), pen: Array.from({ length: N }, () => Array(N).fill(false)), r: 0, c: 0, dir: 'a', secs: 0, running: false, done: false, assisted: false };
  }

  function open(idx, { daily = false } = {}) {
    stopClock();
    P = build(idx);
    const saved = data.progress[idx];
    S = saved ? Object.assign(freshState(), saved) : freshState();
    S.daily = daily || idx === todayId();
    // Start on the first square of 1-Across.
    if (!saved) { const w = P.words.a[0]; S.r = w.cells[0][0]; S.c = w.cells[0][1]; }
    $('pTitle').textContent = `No. ${idx + 1}${idx === todayId() ? ' · Today' : ''}`;
    $('board').classList.remove('solved');
    $('paused').hidden = true;
    renderBoard(); renderClues(); paint(); tickTimer();
    // The clock starts with the first letter, or straight away when coming back to a puzzle already under way.
    if (!S.done && S.secs > 0) startClock();
    focusSink();
  }

  // ---------- Clock ----------
  let clock = null;
  function startClock() {
    if (S.done || clock) return;
    S.running = true;
    clock = setInterval(() => { S.secs++; tickTimer(); if (S.secs % 5 === 0) persist(); }, 1000);
    $('pauseBtn').textContent = '❚❚';
  }
  function stopClock() { clearInterval(clock); clock = null; if (S) S.running = false; }
  function tickTimer() { $('timer').textContent = fmtTime(S.secs); }
  function pause() {
    if (S.done) return;
    if (clock) { stopClock(); $('paused').hidden = false; $('pauseBtn').textContent = '▶'; persist(); }
    else { $('paused').hidden = true; startClock(); focusSink(); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && clock && S && !S.done) pause(); });

  function persist() {
    data.progress[P.id] = { fill: S.fill, marks: S.marks, pen: S.pen, r: S.r, c: S.c, dir: S.dir, secs: S.secs, done: S.done, assisted: S.assisted };
    save();
  }

  // ---------- Rendering ----------
  let cellEls = [];
  function renderBoard() {
    const b = $('board'); b.innerHTML = ''; cellEls = [];
    let i = 0;
    for (let r = 0; r < N; r++) {
      const row = [];
      for (let c = 0; c < N; c++) {
        const d = document.createElement('div');
        d.className = 'pc-cell' + (P.blk(r, c) ? ' block' : '');
        d.setAttribute('role', 'gridcell');
        if (!P.blk(r, c)) {
          d.style.setProperty('--i', i++);
          if (P.nums[r][c]) d.innerHTML = `<span class="num">${P.nums[r][c]}</span>`;
          d.insertAdjacentHTML('beforeend', '<span class="ch"></span>');
          d.addEventListener('mousedown', e => { e.preventDefault(); clickCell(r, c); });
        }
        b.appendChild(d); row.push(d);
      }
      cellEls.push(row);
    }
  }
  function renderClues() {
    for (const dir of ['a', 'd']) {
      const ol = $(dir === 'a' ? 'acrossList' : 'downList');
      ol.innerHTML = '';
      for (const w of P.words[dir]) {
        const li = document.createElement('li');
        li.innerHTML = `<b>${w.num}</b><span></span>`;
        if (w.cat) li.lastChild.append(catTag(w.cat));
        li.lastChild.append(w.clue);
        li.addEventListener('click', () => { jumpTo(w); focusSink(); });
        w.li = li; ol.appendChild(li);
      }
    }
  }
  const cur = () => P.wordAt[S.dir][S.r][S.c] || P.wordAt[S.dir === 'a' ? 'd' : 'a'][S.r][S.c];
  function paint() {
    const w = cur();
    if (w && w.dir !== S.dir) S.dir = w.dir;
    const other = P.wordAt[S.dir === 'a' ? 'd' : 'a'][S.r][S.c];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (P.blk(r, c)) continue;
      const el = cellEls[r][c];
      el.querySelector('.ch').textContent = S.fill[r][c];
      const m = S.marks[r][c];
      el.className = 'pc-cell' + (w && w.cells.some(([y, x]) => y === r && x === c) ? ' word' : '') + (r === S.r && c === S.c ? ' sel' : '') +
        (m ? ' ' + m : '') + (S.pen[r][c] ? ' pencil' : '');
    }
    for (const x of P.order) {
      x.li.classList.toggle('active', x === w);
      x.li.classList.toggle('cross', x === other);
      x.li.classList.toggle('filled', x.cells.every(([y, c]) => S.fill[y][c]));
    }
    if (w) { $('clueBarText').innerHTML = `<b>${w.num}${w.dir === 'a' ? 'A' : 'D'}</b>`; if (w.cat) $('clueBarText').append(catTag(w.cat)); $('clueBarText').append(w.clue); }
    $('pencilBtn').setAttribute('aria-pressed', String(!!S.pencil));
    document.querySelector('[data-act="autocheck"]').classList.toggle('on', data.autocheck);
  }

  // ---------- Movement ----------
  function clickCell(r, c) {
    if (S.done && !admiring) return;
    if (r === S.r && c === S.c) toggleDir();
    else { S.r = r; S.c = c; if (!P.wordAt[S.dir][r][c]) S.dir = S.dir === 'a' ? 'd' : 'a'; }
    sfx('tick'); paint(); focusSink();
  }
  function toggleDir() { const nd = S.dir === 'a' ? 'd' : 'a'; if (P.wordAt[nd][S.r][S.c]) S.dir = nd; }
  function jumpTo(w, toEmpty = true) {
    S.dir = w.dir;
    const target = (toEmpty && w.cells.find(([y, x]) => !S.fill[y][x])) || w.cells[0];
    [S.r, S.c] = target; paint();
  }
  function nextWord(step = 1) {
    const list = P.order; let i = list.indexOf(cur());
    // Prefer the next word that still has blanks; if all are full, just step.
    for (let k = 1; k <= list.length; k++) {
      const w = list[(i + step * k + list.length * 2) % list.length];
      if (w.cells.some(([y, x]) => !S.fill[y][x])) return jumpTo(w);
    }
    jumpTo(list[(i + step + list.length) % list.length], false);
  }
  function move(dr, dc) {
    const dir = dr ? 'd' : 'a';
    if (S.dir !== dir && P.wordAt[dir][S.r][S.c]) { S.dir = dir; return paint(); }
    let r = S.r + dr, c = S.c + dc;
    while (r >= 0 && c >= 0 && r < N && c < N && P.blk(r, c)) { r += dr; c += dc; }
    if (r >= 0 && c >= 0 && r < N && c < N) { S.r = r; S.c = c; }
    paint();
  }

  // ---------- Typing ----------
  function type(ch) {
    if (S.done) return;
    if (!clock) { if (!$('paused').hidden) return; startClock(); }
    const r = S.r, c = S.c;
    if (S.marks[r][c] === 'revealed' || S.marks[r][c] === 'checked') return advance();
    S.fill[r][c] = ch; S.pen[r][c] = !!S.pencil;
    S.marks[r][c] = '';
    if (data.autocheck) { S.assisted = true; if (ch !== P.sol[r][c]) S.marks[r][c] = 'wrong'; else S.marks[r][c] = 'checked'; }
    cellEls[r][c].classList.add('pop'); setTimeout(() => cellEls[r][c].classList.remove('pop'), 130);
    sfx('key');
    advance();
    persist();
    checkDone();
  }
  function advance() {
    const w = cur(); const i = w.cells.findIndex(([y, x]) => y === S.r && x === S.c);
    const empty = ([y, x]) => !S.fill[y][x];
    // Next empty square later in this word, then any earlier gap in it, then the next clue.
    const later = w.cells.slice(i + 1).find(empty), earlier = w.cells.slice(0, i).find(empty);
    if (later) { [S.r, S.c] = later; return paint(); }
    if (earlier) { [S.r, S.c] = earlier; return paint(); }
    if (!earlier && i < w.cells.length - 1) { [S.r, S.c] = w.cells[i + 1]; return paint(); }
    nextWord(1);
  }
  function backspace() {
    if (S.done) return;
    const r = S.r, c = S.c;
    const locked = m => m === 'revealed' || m === 'checked';
    if (S.fill[r][c] && !locked(S.marks[r][c])) { S.fill[r][c] = ''; S.marks[r][c] = ''; }
    else {
      const w = cur(); const i = w.cells.findIndex(([y, x]) => y === r && x === c);
      if (i > 0) { [S.r, S.c] = w.cells[i - 1]; if (!locked(S.marks[S.r][S.c])) { S.fill[S.r][S.c] = ''; S.marks[S.r][S.c] = ''; } }
      else { const list = P.order; const pw = list[(list.indexOf(w) - 1 + list.length) % list.length]; S.dir = pw.dir; [S.r, S.c] = pw.cells[pw.cells.length - 1]; }
    }
    sfx('tick'); paint(); persist();
  }

  // ---------- Check / reveal / clear ----------
  const cellsOf = scope => scope === 'square' ? [[S.r, S.c]] : scope === 'word' ? cur().cells : P.order.flatMap(w => w.cells).filter((v, i, a) => a.findIndex(o => o[0] === v[0] && o[1] === v[1]) === i);
  function act(a) {
    closeMenus();
    if (a === 'autocheck') { data.autocheck = !data.autocheck; if (data.autocheck) { act('check-puzzle'); } save(); paint(); return; }
    if (S.done && !a.startsWith('clear')) return;
    const [kind, scope] = a.split('-');
    if (kind === 'check') {
      S.assisted = true; let wrong = 0;
      for (const [r, c] of cellsOf(scope)) {
        if (!S.fill[r][c] || S.marks[r][c] === 'revealed') continue;
        if (S.fill[r][c] === P.sol[r][c]) { S.marks[r][c] = 'checked'; S.pen[r][c] = false; } else { S.marks[r][c] = 'wrong'; wrong++; }
      }
      sfx(wrong ? 'bad' : 'good');
    } else if (kind === 'reveal') {
      S.assisted = true;
      for (const [r, c] of cellsOf(scope)) if (S.fill[r][c] !== P.sol[r][c] || S.marks[r][c] === 'wrong') { S.fill[r][c] = P.sol[r][c]; S.marks[r][c] = 'revealed'; S.pen[r][c] = false; }
      sfx('flip');
    } else if (kind === 'clear') {
      const cells = scope === 'word' ? cur().cells : cellsOf('puzzle');
      if ((scope === 'puzzle' || scope === 'timer') && !confirm(scope === 'timer' ? 'Clear the whole grid and reset the clock?' : 'Clear the whole grid?')) return;
      for (const [r, c] of cells) {
        if (S.marks[r][c] === 'revealed' || (S.marks[r][c] === 'checked' && scope !== 'timer')) continue;
        if (scope === 'incomplete') {
          // Only clear words that are not yet fully and correctly filled.
          const words = ['a', 'd'].map(d => P.wordAt[d][r][c]).filter(Boolean);
          if (words.every(w => w.cells.every(([y, x]) => S.fill[y][x] === P.sol[y][x]))) continue;
        }
        S.fill[r][c] = ''; S.marks[r][c] = ''; S.pen[r][c] = false;
      }
      if (scope === 'timer') { S = Object.assign(freshState(), { r: S.r, c: S.c, dir: S.dir }); stopClock(); $('board').classList.remove('solved'); startClock(); tickTimer(); }
    }
    paint(); persist(); checkDone();
  }

  function checkDone() {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!P.blk(r, c) && !S.fill[r][c]) return;
    let right = true;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!P.blk(r, c) && S.fill[r][c] !== P.sol[r][c]) right = false;
    if (!right) { if (!checkDone.warned) toast('Not quite. Something in the grid is off; keep going!', 2600); checkDone.warned = true; sfx('bad'); return; }
    finish();
  }
  function finish() {
    S.done = true; stopClock();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) S.pen[r][c] = false;
    const prev = data.solved[P.id];
    const rec = { secs: S.secs, assisted: S.assisted, when: Date.now() };
    if (!prev || (!rec.assisted && (prev.assisted || rec.secs < prev.secs))) data.solved[P.id] = rec;
    // Streak: solving today's puzzle on consecutive days without reveals.
    if (P.id === todayId() && !S.assisted && data.lastDaily !== dateKey()) {
      const y = new Date(); y.setDate(y.getDate() - 1);
      data.streak = data.lastDaily === dateKey(y) ? data.streak + 1 : 1;
      data.maxStreak = Math.max(data.maxStreak, data.streak);
      data.lastDaily = dateKey();
    }
    persist(); save();
    paint();
    $('board').classList.add('solved');
    sfx('win');
    setTimeout(showDone, 900);
    renderStats();
  }
  function showDone() {
    const clean = Object.values(data.solved).filter(s => !s.assisted);
    $('doneText').textContent = S.assisted
      ? `You finished No. ${P.id + 1} in ${fmtTime(S.secs)}, with a little help.`
      : `You solved No. ${P.id + 1} in ${fmtTime(S.secs)}.${data.solved[P.id].secs === S.secs && clean.length > 1 && S.secs <= Math.min(...clean.map(s => s.secs)) ? ' That is your fastest yet!' : ''}`;
    $('doneNums').innerHTML = `<div>${fmtTime(S.secs)}<span>Time</span></div><div>${Object.keys(data.solved).length}<span>Solved</span></div><div>${data.streak}<span>Streak</span></div>`;
    const burst = $('burst'); burst.innerHTML = '';
    const cols = ['#f6c344', '#b9dcef', '#6fcf8e', '#ff6a3d', '#c59cf2'];
    for (let i = 0; i < 40; i++) {
      const el = document.createElement('i'); const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 180;
      el.style.cssText = `background:${cols[i % 5]};--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px;--r:${Math.random() * 720}deg;animation-delay:${Math.random() * .15}s`;
      burst.appendChild(el);
    }
    $('done').hidden = false;
  }

  function renderStats() {
    const s = Object.values(data.solved), clean = s.filter(x => !x.assisted);
    const avg = clean.length ? Math.round(clean.reduce((t, x) => t + x.secs, 0) / clean.length) : 0;
    const best = clean.length ? Math.min(...clean.map(x => x.secs)) : 0;
    $('stats').innerHTML = `<div>${s.length}<span>Solved</span></div><div>${clean.length ? fmtTime(best) : '–'}<span>Best</span></div><div>${clean.length ? fmtTime(avg) : '–'}<span>Average</span></div><div>${data.streak}<span>Streak</span></div><div>${data.maxStreak}<span>Max streak</span></div>`;
  }

  // ---------- Archive ----------
  function renderArchive() {
    const t = todayId();
    $('archiveNote').textContent = `${PUZZLES.length} puzzles. A green border means solved; the yellow outline is today's. Times shown are your best.`;
    $('archiveGrid').innerHTML = PUZZLES.map((p, i) => {
      const s = data.solved[i], g = data.progress[i];
      const mini = p.grid.join('').split('').map((ch, k) => `<i class="${ch === '#' ? 'b' : g && g.fill && g.fill[Math.floor(k / 5)][k % 5] ? 'f' : ''}"></i>`).join('');
      return `<button class="pc-arch${s ? ' solved' : ''}${i === t ? ' today' : ''}" data-i="${i}"><div class="mini">${mini}</div><b>No. ${i + 1}</b><small>${s ? fmtTime(s.secs) + (s.assisted ? ' ✱' : '') : g && g.secs ? 'In progress' : 'New'}</small></button>`;
    }).join('');
  }

  // ---------- Input wiring ----------
  const sink = $('sink');
  function focusSink() { if (matchMedia('(pointer: coarse)').matches) return; /* desktop keys come via keydown */ }
  document.addEventListener('keydown', e => {
    if (!P || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!$('archive').hidden || !$('done').hidden) { if (e.key === 'Escape') { $('archive').hidden = true; $('done').hidden = true; } return; }
    const tag = (e.target.tagName || '').toUpperCase();
    if (tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && e.target !== sink)) return;
    const k = e.key;
    if (/^[a-zA-Z]$/.test(k)) { e.preventDefault(); type(k.toUpperCase()); }
    else if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); backspace(); }
    else if (k === 'ArrowLeft') { e.preventDefault(); move(0, -1); }
    else if (k === 'ArrowRight') { e.preventDefault(); move(0, 1); }
    else if (k === 'ArrowUp') { e.preventDefault(); move(-1, 0); }
    else if (k === 'ArrowDown') { e.preventDefault(); move(1, 0); }
    else if (k === ' ') { e.preventDefault(); toggleDir(); paint(); }
    else if (k === 'Tab' || k === 'Enter') { e.preventDefault(); nextWord(e.shiftKey ? -1 : 1); }
  });

  // On-screen keyboard for touch screens.
  const rows = ['QWERTYUIOP', 'ASDFGHJKL', '⇄ZXCVBNM⌫'];
  $('keys').innerHTML = rows.map(r => `<div class="kr">${[...r].map(ch => `<button data-k="${ch}" class="${'⇄⌫'.includes(ch) ? 'wide' : ''}">${ch === '⇄' ? 'A/D' : ch}</button>`).join('')}</div>`).join('');
  $('keys').addEventListener('click', e => {
    const k = e.target.closest('button'); if (!k) return;
    const ch = k.dataset.k;
    if (ch === '⌫') backspace(); else if (ch === '⇄') { toggleDir(); paint(); } else type(ch);
  });

  // Menus
  function closeMenus() { document.querySelectorAll('.pc-drop').forEach(d => d.classList.remove('open')); }
  document.querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation();
    const d = $('menu-' + b.dataset.menu), was = d.classList.contains('open');
    closeMenus(); if (!was) d.classList.add('open');
  }));
  document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); act(b.dataset.act); }));
  document.addEventListener('click', closeMenus);
  $('pencilBtn').addEventListener('click', () => { S.pencil = !S.pencil; paint(); });
  $('pauseBtn').addEventListener('click', pause);
  $('resumeBtn').addEventListener('click', pause);
  $('prevClue').addEventListener('click', () => nextWord(-1));
  $('nextClue').addEventListener('click', () => nextWord(1));
  $('clueBarText').addEventListener('click', () => { toggleDir(); paint(); });

  $('todayBtn').addEventListener('click', () => open(todayId(), { daily: true }));
  $('randomBtn').addEventListener('click', () => {
    const unsolved = PUZZLES.map((_, i) => i).filter(i => !data.solved[i] && i !== P.id);
    const pool = unsolved.length ? unsolved : PUZZLES.map((_, i) => i);
    open(pool[Math.floor(Math.random() * pool.length)]);
  });
  $('archiveBtn').addEventListener('click', () => { renderArchive(); $('archive').hidden = false; });
  $('closeArchive').addEventListener('click', () => ($('archive').hidden = true));
  $('archive').addEventListener('click', e => {
    if (e.target === $('archive')) return ($('archive').hidden = true);
    const b = e.target.closest('.pc-arch'); if (!b) return;
    $('archive').hidden = true; open(+b.dataset.i);
  });
  let admiring = false;
  $('admireBtn').addEventListener('click', () => { $('done').hidden = true; admiring = true; });
  $('nextBtn').addEventListener('click', () => {
    $('done').hidden = true;
    const next = PUZZLES.map((_, k) => (P.id + 1 + k) % PUZZLES.length).find(i => !data.solved[i]);
    open(next === undefined ? (P.id + 1) % PUZZLES.length : next);
  });
  $('done').addEventListener('click', e => { if (e.target === $('done')) $('done').hidden = true; });

  if (!PUZZLES.length) { $('clueBarText').textContent = 'No puzzles found.'; return; }
  const q = new URLSearchParams(location.search).get('p');
  open(q && PUZZLES[q - 1] ? q - 1 : todayId(), { daily: !q });
  renderStats();
  window.__pocket = { get P() { return P; }, get S() { return S; }, open, type, act, todayId, data };
})();
