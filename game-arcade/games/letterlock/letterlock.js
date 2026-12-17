// Letterlock page: modes, board, keyboard, perks, stats. Rules live in logic.js.
(() => {
  'use strict';
  const L = window.LetterlockLogic;
  const ANS = {}, OK = {};
  for (const n of [4, 5, 6]) { ANS[n] = window.LETTERLOCK_ANSWERS[n].split(' '); OK[n] = new Set(window.LETTERLOCK_GUESSES[n].split(' ')); }
  const STORE = 'arcadeshelf.letterlock.v1';
  const $ = id => document.getElementById(id);
  const sfx = n => { try { window.Sfx && Sfx.play(n); } catch (e) { /* optional */ } };

  let store = {};
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }
  store.stats = store.stats || {}; store.daily = store.daily || {}; store.recent = store.recent || {};
  store.vaultBest = store.vaultBest || 0;
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* storage full or blocked */ } };
  function statsFor(n) {
    return store.stats[n] = store.stats[n] || { played: 0, won: 0, streak: 0, best: 0, dist: {}, time: 0, lastDailyWin: null };
  }

  // ---------- game state ----------
  let mode = 'daily', len = 5;
  let g = null;          // the word being played
  let vault = null;      // vault run progress
  let duel = null;       // duel progress
  let timerId = 0;

  function newGame(answer, maxGuesses, opts = {}) {
    g = { answer, max: maxGuesses, rows: [], cur: '', done: false, won: false, start: Date.now(), elapsed: 0, hinted: opts.hinted || null, removed: opts.removed || [] };
    $('panel').hidden = true;
    $('vault').className = 'll-vault';
    render();
  }

  // ---------- modes ----------
  function setMode(m, fromHash = false) {
    mode = m;
    for (const t of document.querySelectorAll('.ll-tab')) t.setAttribute('aria-selected', String(t.dataset.mode === m));
    if (!fromHash && location.hash) history.replaceState(null, '', location.pathname);
    if (m === 'daily') startDaily();
    else if (m === 'unlimited') startUnlimited();
    else if (m === 'vault') startVault();
    else if (m === 'duel') startDuel(fromHash ? parseDuelHash() : null);
  }
  function day() { return L.dayNumber(); }
  function startDaily() {
    const d = day(), saved = (store.daily[d] || {})[len];
    newGame(L.dailyWord(ANS[len], len, d), L.LENGTHS[len]);
    if (saved) {
      g.rows = saved.rows.map(w => ({ word: w, marks: L.feedback(w, g.answer) }));
      g.done = saved.done; g.won = saved.won; g.elapsed = saved.time || 0;
      if (g.done) finish(true);
    }
    label(`Daily #${d + 1} · ${len} letters · one attempt`);
    render();
  }
  function saveDaily() {
    const d = day();
    store.daily[d] = store.daily[d] || {};
    store.daily[d][len] = { rows: g.rows.map(r => r.word), done: g.done, won: g.won, time: g.elapsed };
    for (const k of Object.keys(store.daily)) if (+k < d - 3) delete store.daily[k];   // keep a few days only
    persist();
  }
  function startUnlimited() {
    // no repeats until every answer of this length has been used
    const used = new Set(store.recent[len] || []);
    let pool = ANS[len].filter(w => !used.has(w));
    if (!pool.length) { store.recent[len] = []; pool = ANS[len]; }
    const word = pool[Math.floor(Math.random() * pool.length)];
    (store.recent[len] = store.recent[len] || []).push(word); persist();
    newGame(word, L.LENGTHS[len]);
    label(`Unlimited · ${len} letters · ${ANS[len].length - store.recent[len].length} left before repeats`);
  }
  function startVault() {
    vault = { i: 0, carried: 0, perk: null, seed: Math.floor(Math.random() * 1e9), start: Date.now(), words: [] };
    nextVaultWord();
  }
  function nextVaultWord() {
    const n = L.VAULT_LENGTHS[vault.i];
    len = n; syncLen();
    const word = L.shuffled(ANS[n], vault.seed + vault.i)[0];
    let max = L.vaultGuesses(n, vault.carried), hinted = null, removed = [];
    if (vault.perk === 'guess') max += 1;
    if (vault.perk === 'vowel') { const p = L.vowelToReveal(word, new Set()); if (p !== null) hinted = { pos: p, ch: word[p] }; }
    if (vault.perk === 'remove') removed = L.lettersToRemove(word, {}, vault.seed + vault.i * 31);
    vault.perk = null;
    newGame(word, max, { hinted, removed });
    label(`Vault ${vault.i + 1} of 5 · ${n} letters · ${max} guesses${vault.carried ? ` (${vault.carried} carried)` : ''}`);
  }
  function parseDuelHash() {
    const m = location.hash.match(/duel=(\d+)(?:&t=(\d+))?(?:&g=(\d+))?/);
    return m ? { seed: +m[1], theirTime: m[2] ? +m[2] : null, theirGuesses: m[3] ? +m[3] : null } : null;
  }
  function startDuel(from) {
    const seed = from ? from.seed : Math.floor(Math.random() * 1e8);
    duel = { seed, words: L.duelWords(ANS, seed), i: 0, total: 0, guesses: 0, fails: 0, theirTime: from && from.theirTime, theirGuesses: from && from.theirGuesses };
    nextDuelWord();
  }
  function nextDuelWord() {
    const word = duel.words[duel.i];
    len = word.length; syncLen();
    newGame(word, L.LENGTHS[len]);
    const target = duel.theirTime ? ` · time to beat ${fmtTime(duel.theirTime)}` : '';
    label(`Duel word ${duel.i + 1} of 3 · ${len} letters${target}`);
  }

  // ---------- input ----------
  function type(ch) {
    if (!g || g.done || g.cur.length >= len) return;
    g.cur += ch; sfx('key'); renderRow();
  }
  function back() { if (!g || g.done || !g.cur) return; g.cur = g.cur.slice(0, -1); sfx('key'); renderRow(); }
  function enter() {
    if (!g || g.done) return;
    const row = $('board').children[g.rows.length];
    if (g.cur.length < len) return reject(row, 'Not enough letters');
    if (!OK[len].has(g.cur)) return reject(row, 'Not in the word list');
    if (store.hard) { const why = L.hardModeError(g.cur, g.rows); if (why) return reject(row, why); }
    const marks = L.feedback(g.cur, g.answer);
    g.rows.push({ word: g.cur, marks }); g.cur = '';
    $('vault').classList.toggle('turn');
    sfx('flip');
    if (marks.every(m => m === 'locked')) { g.done = g.won = true; }
    else if (g.rows.length >= g.max) { g.done = true; }
    if (g.done) g.elapsed = elapsed();
    render();
    if (mode === 'daily') saveDaily();
    if (g.done) setTimeout(() => finish(false), 500);
  }
  function reject(row, why) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); sfx('bad'); toast(why); }

  // ---------- results ----------
  function record() {
    const s = statsFor(len);
    s.played++;
    if (g.won) {
      s.won++; s.dist[g.rows.length] = (s.dist[g.rows.length] || 0) + 1; s.time += g.elapsed;
    }
    if (mode === 'daily') {
      const d = day();
      if (g.won) { s.streak = s.lastDailyWin === d - 1 ? s.streak + 1 : 1; s.lastDailyWin = d; s.best = Math.max(s.best, s.streak); }
      else s.streak = 0;
    }
    persist();
  }
  function finish(restored) {
    if (!restored) record();
    $('vault').classList.toggle('open', g.won);
    sfx(g.won ? 'win' : 'lose');
    const p = $('panel'); p.hidden = false;
    const word = g.answer.toUpperCase();
    if (mode === 'vault') return vaultResult();
    if (mode === 'duel') return duelResult();
    const head = g.won ? `Vault open in ${g.rows.length}/${g.max} · ${fmtTime(g.elapsed)}` : `Locked out. The word was <b>${word}</b>`;
    p.innerHTML = `<h2>${head}</h2>${g.won ? `<p>The word was <b>${word}</b>.</p>` : ''}
      <textarea class="ll-share" readonly rows="${g.rows.length + 1}">${shareText()}</textarea>
      <div class="row"><button class="btn small" id="copyBtn">Copy result</button>${mode === 'unlimited' ? '<button class="btn primary small" id="againBtn">Next word</button>' : '<button class="btn small" id="toUnl">Play unlimited</button>'}</div>
      ${mode === 'daily' ? '<p class="help">A new daily word for each length arrives at midnight.</p>' : ''}`;
    $('copyBtn').onclick = () => copy(shareText());
    if ($('againBtn')) $('againBtn').onclick = startUnlimited;
    if ($('toUnl')) $('toUnl').onclick = () => setMode('unlimited');
    renderStats();
  }
  function vaultResult() {
    const p = $('panel');
    vault.words.push({ word: g.answer, won: g.won, used: g.rows.length });
    if (!g.won) {
      store.vaultBest = Math.max(store.vaultBest, vault.i); persist();
      p.innerHTML = `<h2>The vault held. You opened ${vault.i} of 5.</h2><p>The word was <b>${g.answer.toUpperCase()}</b>. Best run: ${store.vaultBest} of 5.</p><div class="row"><button class="btn primary small" id="againBtn">New vault run</button></div>`;
      $('againBtn').onclick = startVault; return;
    }
    vault.carried = Math.min(5, g.max - g.rows.length);   // capped so later boards stay a sensible height
    vault.i++;
    if (vault.i >= 5) {
      store.vaultBest = 5; store.vaultWins = (store.vaultWins || 0) + 1; persist();
      p.innerHTML = `<h2>All five vaults open!</h2><p>${vault.words.map(w => w.word.toUpperCase()).join(' · ')} in ${fmtTime(Date.now() - vault.start)}.</p><div class="row"><button class="btn primary small" id="againBtn">New vault run</button></div>`;
      $('againBtn').onclick = startVault; return;
    }
    p.innerHTML = `<h2>Vault ${vault.i} open</h2><p>${vault.carried} unused guess${vault.carried === 1 ? '' : 'es'} carried to the next word (5 at most). Pick one perk:</p>
      <div class="ll-perks">
        <button class="ll-perk" data-perk="vowel"><b>Reveal a vowel</b>One vowel shown in its place</button>
        <button class="ll-perk" data-perk="guess"><b>Extra guess</b>+1 guess on the next word</button>
        <button class="ll-perk" data-perk="remove"><b>Remove 5 letters</b>Five wrong letters crossed off</button>
      </div>`;
    for (const b of p.querySelectorAll('.ll-perk')) b.onclick = () => { vault.perk = b.dataset.perk; sfx('power'); nextVaultWord(); };
  }
  function duelResult() {
    const p = $('panel');
    duel.total += g.elapsed + (g.won ? 0 : 60000);
    duel.guesses += g.rows.length; if (!g.won) duel.fails++;
    duel.i++;
    if (duel.i < 3) {
      p.innerHTML = `<h2>${g.won ? 'Cracked' : `Missed (+60 s) · it was ${g.answer.toUpperCase()}`}</h2><p>Running time ${fmtTime(duel.total)}.</p><div class="row"><button class="btn primary small" id="nextBtn">Next word</button></div>`;
      $('nextBtn').onclick = nextDuelWord; $('nextBtn').focus(); return;
    }
    const link = `${location.origin}${location.pathname}#duel=${duel.seed}&t=${duel.total}&g=${duel.guesses}`;
    let verdict = '';
    if (duel.theirTime) verdict = duel.total < duel.theirTime ? `<p><b>You win</b> by ${fmtTime(duel.theirTime - duel.total)}.</p>` : duel.total > duel.theirTime ? `<p>They win by ${fmtTime(duel.total - duel.theirTime)}.</p>` : '<p>A dead heat!</p>';
    p.innerHTML = `<h2>Duel done: ${fmtTime(duel.total)}</h2><p>${duel.guesses} guesses${duel.fails ? `, ${duel.fails} missed word${duel.fails > 1 ? 's' : ''} (+60 s each)` : ''}.</p>${verdict}
      <p class="help">Send this link. Your friend gets the same three words and sees your time to beat:</p>
      <textarea class="ll-share" readonly rows="2">${link}</textarea>
      <div class="row"><button class="btn small" id="copyBtn">Copy link</button><button class="btn primary small" id="againBtn">New duel</button></div>`;
    $('copyBtn').onclick = () => copy(`Letterlock duel: 3 words in ${fmtTime(duel.total)}. Beat me: ${link}`);
    $('againBtn').onclick = () => { history.replaceState(null, '', location.pathname); startDuel(null); };
  }
  function shareText() {
    const glyph = { locked: '🟩', loose: '🟨', absent: '⬛' };
    const title = mode === 'daily' ? `Letterlock ${len} · #${day() + 1}` : `Letterlock ${len}`;
    return `${title} · ${g.won ? g.rows.length : 'X'}/${g.max}${store.hard ? '*' : ''} · ${fmtTime(g.elapsed)}\n` + g.rows.map(r => r.marks.map(m => glyph[m]).join('')).join('\n');
  }

  // ---------- drawing ----------
  function render() {
    const board = $('board'); board.innerHTML = '';
    for (let r = 0; r < g.max; r++) {
      const row = document.createElement('div'); row.className = 'll-row';
      row.style.gridTemplateColumns = `repeat(${len}, auto)`;
      for (let c = 0; c < len; c++) {
        const t = document.createElement('div'); t.className = 'll-tile';
        const done = g.rows[r];
        if (done) { t.textContent = done.word[c]; t.classList.add(done.marks[c]); t.style.animationDelay = `${c * 70}ms`; t.append(shape()); t.setAttribute('aria-label', `${done.word[c]} ${done.marks[c]}`); }
        else if (r > g.rows.length || g.done) t.classList.add('spare');
        row.append(t);
      }
      board.append(row);
    }
    renderRow(); renderKeys();
    const hint = $('hint');
    hint.hidden = !g.hinted;
    if (g.hinted) hint.textContent = `Perk: letter ${g.hinted.pos + 1} is ${g.hinted.ch.toUpperCase()}`;
    if (g.removed.length && !g.hinted) { hint.hidden = false; hint.textContent = `Perk: ${g.removed.map(c => c.toUpperCase()).join(' ')} are not in the word`; }
  }
  function renderRow() {
    if (g.done) return;
    const row = $('board').children[g.rows.length]; if (!row) return;
    [...row.children].forEach((t, i) => {
      const ch = g.cur[i] || '';
      t.textContent = ch; t.className = 'll-tile' + (ch ? ' filled' : '');
      if (!ch && g.hinted && g.hinted.pos === i) { t.textContent = g.hinted.ch; t.classList.add('hinted'); }
    });
  }
  const shape = () => { const i = document.createElement('i'); i.className = 'sh'; return i; };
  const KEYS = ['qwertyuiop', 'asdfghjkl', '+zxcvbnm-'];
  function buildKeys() {
    const kb = $('keyboard');
    kb.innerHTML = KEYS.map(r => `<div class="ll-kr">${[...r].map(k => k === '+' ? '<button class="ll-k wide" data-k="enter">Enter</button>' : k === '-' ? '<button class="ll-k wide" data-k="back" aria-label="Delete">⌫</button>' : `<button class="ll-k" data-k="${k}">${k}</button>`).join('')}</div>`).join('');
    kb.addEventListener('click', e => {
      const b = e.target.closest('.ll-k'); if (!b) return;
      const k = b.dataset.k; if (k === 'enter') enter(); else if (k === 'back') back(); else type(k);
    });
  }
  function renderKeys() {
    const st = L.keyStates(g.rows);
    for (const c of g.removed) if (!st[c]) st[c] = 'absent';
    for (const b of $('keyboard').querySelectorAll('.ll-k')) {
      const k = b.dataset.k; if (k.length > 1) continue;
      b.className = 'll-k' + (st[k] ? ' ' + st[k] : '');
      b.innerHTML = k + (st[k] ? '<i class="sh"></i>' : '');
    }
  }
  function renderStats() {
    $('stats').innerHTML = `<div class="ll-stats-grid">${[4, 5, 6].map(n => {
      const s = statsFor(n), max = Math.max(1, ...Object.values(s.dist));
      const rows = Array.from({ length: L.LENGTHS[n] }, (_, i) => i + 1).map(i => `<div><span>${i}</span><i style="width:${((s.dist[i] || 0) / max) * 100}%"></i><span>${s.dist[i] || 0}</span></div>`).join('');
      return `<div><h3>${n} letters</h3><div class="ll-nums"><span>Played</span><b>${s.played}</b><span>Won</span><b>${s.played ? Math.round((s.won / s.played) * 100) : 0}%</b><span>Daily streak</span><b>${s.streak}</b><span>Best streak</span><b>${s.best}</b><span>Average time</span><b>${s.won ? fmtTime(s.time / s.won) : '—'}</b></div><div class="ll-dist">${rows}</div></div>`;
    }).join('')}</div><p class="help">Vault runs: best ${store.vaultBest} of 5${store.vaultWins ? ` · ${store.vaultWins} full runs` : ''}.</p>`;
  }
  function syncLen() {
    for (const b of $('lenSeg').querySelectorAll('button')) { b.classList.toggle('on', +b.dataset.len === len); b.disabled = mode === 'vault' || mode === 'duel'; }
  }
  function label(t) { $('modeLabel').textContent = t; syncLen(); }
  function elapsed() { return g.done ? g.elapsed : g.elapsed + (Date.now() - g.start); }
  function fmtTime(ms) { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  let toastT = 0;
  function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1600); }
  function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied'), () => toast('Select the text and copy it')); }

  // ---------- wiring ----------
  buildKeys();
  for (const t of document.querySelectorAll('.ll-tab')) t.addEventListener('click', () => { sfx('click'); setMode(t.dataset.mode); });
  for (const b of $('lenSeg').querySelectorAll('button')) b.addEventListener('click', () => { if (b.disabled) return; len = +b.dataset.len; store.len = len; persist(); setMode(mode); });
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('textarea, input, summary, button.ll-perk'))) return;
    if (e.key === 'Enter') { if (g && g.done) { const b = $('panel').querySelector('.btn.primary'); if (b) b.click(); } else enter(); e.preventDefault(); }
    else if (e.key === 'Backspace') back();
    else if (/^[a-z]$/i.test(e.key)) type(e.key.toLowerCase());
  });
  $('hardMode').checked = !!store.hard;
  $('hardMode').addEventListener('change', e => {
    if (g && g.rows.length && !g.done && e.target.checked) { e.target.checked = false; toast('Hard mode can only be turned on before your first guess'); return; }
    store.hard = e.target.checked; persist();
  });
  $('contrast').checked = !!store.contrast; document.body.classList.toggle('hc', !!store.contrast);
  $('contrast').addEventListener('change', e => { store.contrast = e.target.checked; document.body.classList.toggle('hc', store.contrast); persist(); });
  timerId = setInterval(() => { if (g) $('timer').textContent = fmtTime(elapsed()); }, 250);
  len = store.len || 5;
  renderStats();
  if (/duel=\d+/.test(location.hash)) setMode('duel', true); else setMode('daily');
  window.addEventListener('hashchange', () => { if (/duel=\d+/.test(location.hash)) setMode('duel', true); });
  window.__letterlock = { get g() { return g; }, get vault() { return vault; }, get duel() { return duel; } };
})();
