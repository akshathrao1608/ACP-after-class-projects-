// Six Tries — five-letter word puzzle logic
(() => {
  'use strict';
  const WORDS = window.SIX_TRIES_WORDS;
  const VALID = new Set([...WORDS, ...(window.SIX_TRIES_GUESSES || [])]);
  const ROWS = 6, LEN = 5;
  const STORE = 'arcadeshelf.sixtries.v1';

  // Deterministic shuffle so consecutive days don't follow alphabetical order.
  function seededShuffle(arr, seed) {
    const a = arr.slice();
    let s = seed >>> 0;
    const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const ANSWERS = seededShuffle(WORDS, 20260101);
  function dayNumber() {
    const now = new Date();
    const local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.floor((local - Date.UTC(2026, 0, 1)) / 86400000);
  }

  // Score a guess against the answer, handling repeated letters correctly.
  function score(guess, answer) {
    const res = Array(LEN).fill('absent');
    const remaining = {};
    for (let i = 0; i < LEN; i++) {
      if (guess[i] === answer[i]) res[i] = 'correct';
      else remaining[answer[i]] = (remaining[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < LEN; i++) {
      if (res[i] === 'correct') continue;
      if (remaining[guess[i]] > 0) { res[i] = 'present'; remaining[guess[i]]--; }
    }
    return res;
  }

  const $ = id => document.getElementById(id);
  const boardEl = $('board'), kbEl = $('keyboard'), statsEl = $('stats');
  let store = loadStore();
  let game; // { mode, answer, guesses: [], current: '', done, won, day }

  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  function saveStore() { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* ignore */ } }
  store.stats = store.stats || { played: 0, wins: 0, streak: 0, best: 0, dist: [0, 0, 0, 0, 0, 0] };

  function toast(msg, ms = 1800) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), ms);
  }

  function startDaily() {
    const day = dayNumber();
    const answer = ANSWERS[((day % ANSWERS.length) + ANSWERS.length) % ANSWERS.length];
    const saved = store.daily && store.daily.day === day ? store.daily : null;
    game = { mode: 'daily', day, answer, guesses: saved ? saved.guesses : [], current: '', done: false, won: false };
    game.won = game.guesses.includes(answer);
    game.done = game.won || game.guesses.length >= ROWS;
    $('modeLabel').textContent = `Daily puzzle #${day + 1}`;
    buildBoard(); redrawAll();
    if (game.done) endMessage();
  }
  function startPractice() {
    game = { mode: 'practice', answer: WORDS[Math.floor(Math.random() * WORDS.length)], guesses: [], current: '', done: false, won: false };
    $('modeLabel').textContent = 'Practice mode: a random word that doesn\'t count toward your stats';
    buildBoard(); redrawAll();
  }

  function buildBoard() {
    boardEl.innerHTML = '';
    for (let r = 0; r < ROWS; r++) {
      const row = document.createElement('div'); row.className = 'st-row';
      for (let c = 0; c < LEN; c++) { const t = document.createElement('div'); t.className = 'tile'; row.appendChild(t); }
      boardEl.appendChild(row);
    }
  }

  function redrawAll() {
    const rows = boardEl.children;
    for (let r = 0; r < ROWS; r++) {
      const tiles = rows[r].children;
      const g = game.guesses[r];
      const res = g ? score(g, game.answer) : null;
      for (let c = 0; c < LEN; c++) {
        const t = tiles[c];
        t.className = 'tile';
        t.style.animationDelay = '';
        if (g) { t.textContent = g[c]; t.classList.add(res[c]); }
        else if (r === game.guesses.length) { t.textContent = game.current[c] || ''; if (game.current[c]) t.classList.add('filled'); }
        else t.textContent = '';
      }
    }
    colorKeyboard();
    renderStats();
  }

  function colorKeyboard() {
    const best = {};
    const rank = { absent: 1, present: 2, correct: 3 };
    game.guesses.forEach(g => score(g, game.answer).forEach((s, i) => {
      if (!best[g[i]] || rank[s] > rank[best[g[i]]]) best[g[i]] = s;
    }));
    kbEl.querySelectorAll('.key[data-k]').forEach(k => {
      k.classList.remove('correct', 'present', 'absent');
      if (best[k.dataset.k]) k.classList.add(best[k.dataset.k]);
    });
  }

  function typeLetter(ch) {
    if (game.done || game.current.length >= LEN) return;
    game.current += ch; updateCurrentRow(); Sfx.play('key');
  }
  function backspace() {
    if (game.done) return;
    game.current = game.current.slice(0, -1); updateCurrentRow(); Sfx.play('key');
  }
  function updateCurrentRow() {
    const row = boardEl.children[game.guesses.length];
    if (!row) return;
    [...row.children].forEach((t, i) => {
      t.textContent = game.current[i] || '';
      t.className = 'tile' + (game.current[i] ? ' filled' : '');
    });
  }

  function submit() {
    if (game.done) return;
    const row = boardEl.children[game.guesses.length];
    if (game.current.length < LEN) { shake(row); Sfx.play('bad'); toast('Not enough letters'); return; }
    if (!VALID.has(game.current)) { shake(row); Sfx.play('bad'); toast('Not in word list'); return; }
    if (store.hard) { const why = hardModeProblem(game.current); if (why) { shake(row); Sfx.play('bad'); toast(why); return; } }
    const guess = game.current;
    game.guesses.push(guess); game.current = '';
    const res = score(guess, game.answer);
    [...row.children].forEach((t, i) => {
      t.style.animationDelay = (i * 0.18) + 's';
      t.textContent = guess[i];
      t.className = 'tile ' + res[i];
      setTimeout(() => Sfx.play('flip'), i * 180 + 120);
    });
    setTimeout(colorKeyboard, LEN * 180);
    game.won = guess === game.answer;
    game.done = game.won || game.guesses.length >= ROWS;
    if (game.mode === 'daily') {
      store.daily = { day: game.day, guesses: game.guesses };
      if (game.done) recordResult();
      saveStore();
    }
    if (game.done) setTimeout(endMessage, LEN * 180 + 300);
  }

  // Hard mode: revealed hints must be used in every later guess.
  function hardModeProblem(guess) {
    const ord = n => ['1st', '2nd', '3rd', '4th', '5th'][n];
    for (const g of game.guesses) {
      const res = score(g, game.answer);
      for (let i = 0; i < LEN; i++) if (res[i] === 'correct' && guess[i] !== g[i]) return `${ord(i)} letter must be ${g[i].toUpperCase()}`;
      const need = {};
      for (let i = 0; i < LEN; i++) if (res[i] !== 'absent') need[g[i]] = (need[g[i]] || 0) + 1;
      for (const ch in need) if ([...guess].filter(c => c === ch).length < need[ch]) return `Guess must contain ${ch.toUpperCase()}`;
    }
    return null;
  }
  function shareText() {
    const contrast = document.body.classList.contains('contrast');
    const sq = { correct: contrast ? '🟧' : '🟩', present: contrast ? '🟦' : '🟨', absent: '⬛' };
    const head = `Six Tries ${game.mode === 'daily' ? '#' + (game.day + 1) : '(practice)'} ${game.won ? game.guesses.length : 'X'}/6${store.hard ? '*' : ''}`;
    return head + '\n\n' + game.guesses.map(g => score(g, game.answer).map(r => sq[r]).join('')).join('\n');
  }
  function share() {
    if (!game.done) { toast('Finish the puzzle first'); return; }
    const text = shareText();
    const done = () => toast('Results copied to the clipboard');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text));
    else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Results copied to the clipboard'); } catch (e) { toast('Copy failed'); }
    ta.remove();
  }

  function recordResult() {
    const s = store.stats;
    if (store.lastCounted === game.day) return;
    store.lastCounted = game.day;
    s.played++;
    if (game.won) {
      s.wins++; s.dist[game.guesses.length - 1]++;
      s.streak = store.lastWinDay === game.day - 1 ? s.streak + 1 : 1;
      store.lastWinDay = game.day;
      s.best = Math.max(s.best, s.streak);
    } else s.streak = 0;
    renderStats();
  }

  function endMessage() {
    const praise = ['Genius!', 'Magnificent!', 'Impressive!', 'Splendid!', 'Great!', 'Phew!'];
    if (game.won) {
      Sfx.play('win');
      const row = boardEl.children[game.guesses.length - 1];
      [...row.children].forEach((t, i) => { t.style.animationDelay = (i * 0.09) + 's'; t.classList.add('bounce'); });
    } else Sfx.play('lose');
    if (game.won) toast(praise[game.guesses.length - 1] + ' Solved in ' + game.guesses.length, 3500);
    else toast('The word was ' + game.answer.toUpperCase(), 5000);
    renderStats();
  }

  function shake(row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }

  function renderStats() {
    const s = store.stats;
    const pct = s.played ? Math.round(s.wins / s.played * 100) : 0;
    const max = Math.max(1, ...s.dist);
    const hl = game && game.mode === 'daily' && game.won ? game.guesses.length - 1 : -1;
    let next = '';
    if (game && game.mode === 'daily' && game.done) {
      const now = new Date(), tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const mins = Math.ceil((tomorrow - now) / 60000);
      next = `<button class="btn primary" id="shareBtn">Share results</button><p class="help">Daily puzzle done. The next one unlocks in ${Math.floor(mins / 60)}h ${mins % 60}m. Try Practice mode while you wait.</p>`;
    }
    statsEl.innerHTML = `<b>Daily stats</b>
      <div class="nums"><div>${s.played}<span>Played</span></div><div>${pct}<span>Win %</span></div><div>${s.streak}<span>Streak</span></div><div>${s.best}<span>Best streak</span></div></div>
      <div class="dist">${s.dist.map((n, i) => `<div class="bar">${i + 1}<div class="fill ${i === hl ? 'hl' : ''}" style="width:${Math.max(6, n / max * 100)}%">${n}</div></div>`).join('')}</div>${next}${game && game.mode === 'practice' && game.done ? '<button class="btn primary" id="shareBtn">Share results</button>' : ''}`;
    const sb = $('shareBtn'); if (sb) sb.onclick = share;
  }

  // On-screen keyboard
  const ROWS_KB = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  ROWS_KB.forEach((letters, i) => {
    const row = document.createElement('div'); row.className = 'kb-row';
    if (i === 2) row.appendChild(makeKey('Enter', submit, true));
    [...letters].forEach(ch => { const k = makeKey(ch, () => typeLetter(ch)); k.dataset.k = ch; row.appendChild(k); });
    if (i === 2) row.appendChild(makeKey('⌫', backspace, true));
    kbEl.appendChild(row);
  });
  function makeKey(label, fn, wide) {
    const b = document.createElement('button');
    b.className = 'key' + (wide ? ' wide' : ''); b.textContent = label;
    b.addEventListener('click', e => { fn(); e.currentTarget.blur(); });
    return b;
  }

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Backspace') backspace();
    else if (/^[a-zA-Z]$/.test(e.key)) typeLetter(e.key.toLowerCase());
  });
  $('dailyBtn').addEventListener('click', e => { startDaily(); e.currentTarget.blur(); });
  $('practiceBtn').addEventListener('click', e => { startPractice(); e.currentTarget.blur(); });

  // Settings
  const hardEl = $('hardMode'), contrastEl = $('contrast');
  hardEl.checked = !!store.hard; contrastEl.checked = !!store.contrast;
  document.body.classList.toggle('contrast', !!store.contrast);
  hardEl.addEventListener('change', () => {
    if (game.guesses.length && !game.done) { hardEl.checked = !!store.hard; toast('Hard mode can only change at the start of a puzzle'); return; }
    store.hard = hardEl.checked; saveStore();
  });
  contrastEl.addEventListener('change', () => { store.contrast = contrastEl.checked; document.body.classList.toggle('contrast', store.contrast); saveStore(); });

  window.__six = { get game() { return game; }, hardModeProblem, shareText, VALID };
  startDaily();
})();
