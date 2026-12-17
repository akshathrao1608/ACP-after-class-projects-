// Longshot page: modes (daily, unlimited, packs, solo vs computer rivals, pass-and-play), the 30-second prompt, wagers, results and reports.
(() => {
  'use strict';
  const L = window.LongshotLogic, PROMPTS = window.LONGSHOT_PROMPTS;
  const byId = id => PROMPTS.find(p => p.id === id);
  const STORE = 'arcadeshelf.longshot.v1';
  const $ = id => document.getElementById(id);
  const sfx = n => { try { window.Sfx && Sfx.play(n); } catch (e) { /* optional */ } };
  let store = {};
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }
  store.daily = store.daily || {}; store.seen = store.seen || []; store.seenPack = store.seenPack || {}; store.reports = store.reports || []; store.best = store.best || 0;
  store.rivals = store.rivals || { wins: 0, played: 0, skill: 'normal', count: 2 };
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* ignore */ } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const packName = id => (L.PACKS.find(p => p.id === id) || {}).name || id;
  const stage = $('stage');
  const show = html => { stage.innerHTML = html; };

  // starry background
  $('sky').innerHTML = Array.from({ length: 90 }, () => `<i style="left:${Math.random() * 100}%;top:${Math.random() * 100}%;animation-delay:${(Math.random() * 4).toFixed(2)}s;${Math.random() < .2 ? 'width:3px;height:3px' : ''}"></i>`).join('');

  // ---------- session ----------
  let S = null;        // {mode, title, ids, players:[{name, results, wagerUsed, streak}], pi (prompt index), pl (player index), dailyN}
  let timer = null;    // {deadline, raf}
  const today = () => L.dayNumber();

  function start(mode, opts = {}) {
    let ids, title;
    if (mode === 'daily') { ids = L.dailyRound(PROMPTS, today()); title = `Longshot #${today()}`; }
    else if (mode === 'pack') {
      const pool = PROMPTS.filter(p => p.pack === opts.pack);
      const out = L.drawUnseen(pool, store.seenPack[opts.pack] || []);
      ids = out.ids; store.seenPack[opts.pack] = out.seen; persist();
      title = `Longshot · ${packName(opts.pack)}`;
    } else {
      const out = L.drawUnseen(PROMPTS, store.seen);
      ids = out.ids; store.seen = out.seen; persist();
      title = mode === 'party' ? 'Longshot · pass and play' : mode === 'rival' ? 'Longshot · vs rivals' : 'Longshot · unlimited';
    }
    let names = opts.players || ['You'];
    if (mode === 'rival') names = ['You'].concat(L.shuffled(L.RIVAL_NAMES, Math.random).slice(0, opts.count || 2));
    S = { mode, title, ids, pi: 0, pl: 0, dailyN: mode === 'daily' ? today() : null, players: names.map((name, i) => ({ name, results: [], wagerUsed: false, streak: 0, bot: mode === 'rival' && i > 0, wagerAt: Math.floor(Math.random() * L.PROMPTS_PER_ROUND) })) };
    if (mode === 'rival') S.skill = opts.skill || 'normal';
    if (mode === 'daily') saveDaily();
    next();
  }
  function saveDaily(shown = false) {
    if (!S || S.mode !== 'daily') return;
    const p = S.players[0];
    store.daily[S.dailyN] = { ids: S.ids, results: p.results, wagerUsed: p.wagerUsed, streak: p.streak, shown, done: p.results.length >= S.ids.length };
    persist();
  }
  function resumeDaily() {
    const d = store.daily[today()];
    S = { mode: 'daily', title: `Longshot #${today()}`, ids: d.ids, pi: d.results.length, pl: 0, dailyN: today(), players: [{ name: 'You', results: d.results, wagerUsed: d.wagerUsed, streak: d.streak }] };
    if (d.done) return endScreen();
    if (d.shown) { record(byId(S.ids[S.pi]), null, d.shownWager); return; }   // left during a prompt: it counts as a timeout
    next();
  }

  // ---------- flow ----------
  function next() {
    if (S.pi >= S.ids.length) return endScreen();
    if (S.mode === 'party') return passScreen();
    preScreen();
  }
  const player = () => S.players[S.pl];
  function header() {
    const p = player();
    const pips = S.ids.map((_, i) => `<span class="${i < S.pi ? 'done' : i === S.pi ? 'now' : ''}"></span>`).join('');
    const total = p.results.reduce((a, r) => a + r.points, 0);
    const standings = S.mode === 'rival' ? ' · ' + S.players.map(q => `${esc(q.name)} <b>${q.results.reduce((a, r) => a + r.points, 0)}</b>`).join(' · ') : '';
    return `<div class="ls-top"><span>${esc(S.title)}${S.mode === 'party' ? ` · <b>${esc(p.name)}</b>` : ''}${standings}</span><div class="ls-pips">${pips}</div><span>Score <b>${total}</b>${p.streak >= L.STREAK_AT ? ` · streak ×${L.STREAK_MULT}` : ''}</span></div>`;
  }
  function passScreen() {
    show(`${header()}<div class="ls-card ls-pass"><p>Prompt ${S.pi + 1} of ${S.ids.length}</p><h2>Pass to ${esc(player().name)}</h2><p class="help">Everyone else, look away.</p><button class="btn primary" id="readyBtn">I'm ${esc(player().name)} — ready</button></div>`);
    $('readyBtn').onclick = preScreen;
  }
  function preScreen() {
    const p = byId(S.ids[S.pi]), pl = player();
    const can = !pl.wagerUsed;
    show(`${header()}<div class="ls-card ls-wager"><p>Prompt ${S.pi + 1} of ${S.ids.length} · <b>${esc(packName(p.pack))}</b></p>
      ${can ? `<p>You have one <b>double or nothing</b> wager this round. Decide before you see the prompt: an uncommon or rarer answer scores double, anything else scores nothing.</p>` : '<p>Your wager for this round is used.</p>'}
      <div class="ls-row"><button class="btn primary" id="goBtn">Show the prompt</button>${can ? '<button class="btn" id="wagerBtn">Wager ×2 and show it</button>' : ''}</div></div>`);
    $('goBtn').onclick = () => promptScreen(false);
    if (can) $('wagerBtn').onclick = () => promptScreen(true);
    $('goBtn').focus();
  }
  function promptScreen(wager) {
    const p = byId(S.ids[S.pi]);
    if (wager) player().wagerUsed = true;
    if (S.mode === 'daily') { saveDaily(true); store.daily[S.dailyN].shownWager = wager; persist(); }
    show(`${header()}
      <div class="ls-lens"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" stroke="#1a2040"/><circle id="ring" cx="50" cy="50" r="48" stroke="#ffd36e" stroke-dasharray="301.6" stroke-dashoffset="0"/></svg>
        <div><div class="q">${esc(p.q)}</div><span class="note">${esc(p.note)}</span></div><div class="time" id="time">${L.SECONDS}</div></div>
      ${wager ? '<p class="ls-msg">Wager on: ×2 for uncommon or rarer</p>' : ''}
      <form class="ls-answer" id="form" autocomplete="off"><input id="ans" aria-label="Your answer" placeholder="Your answer" maxlength="80" spellcheck="false" autocapitalize="off"><button class="btn primary">Lock in</button></form>
      <p class="ls-msg" id="msg"></p>`);
    $('ans').focus();
    $('form').onsubmit = e => {
      e.preventDefault();
      const m = L.match(p, $('ans').value);
      if (m.status === 'empty') return;
      if (m.status === 'ambiguous') { $('msg').textContent = 'More than one answer fits that. Be more specific.'; sfx('tick'); return; }
      record(p, m, wager, $('ans').value);
    };
    const deadline = performance.now() + L.SECONDS * 1000;
    stopTimer();
    const tick = () => {
      const left = Math.max(0, deadline - performance.now());
      const t = $('time'), ring = $('ring');
      if (!t) return;
      t.textContent = Math.ceil(left / 1000);
      ring.setAttribute('stroke-dashoffset', String(301.6 * (1 - left / (L.SECONDS * 1000))));
      if (left <= 5000) ring.setAttribute('stroke', '#ff6a6a');
      if (left <= 0) { record(p, null, wager, $('ans').value); return; }
      timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
    S.expire = () => record(p, null, wager, $('ans') ? $('ans').value : '');
  }
  function stopTimer() { if (timer) cancelAnimationFrame(timer); timer = null; }

  function record(p, m, wager, input = '') {
    stopTimer(); S.expire = null;
    const pl = player();
    const valid = !!(m && m.status === 'ok');
    const sc = L.score({ tier: valid ? m.tier : 0, valid, wager, streakBefore: pl.streak });
    pl.streak = sc.streak;
    const r = { id: p.id, input: String(input).slice(0, 80), answer: valid ? m.answer : null, tier: valid ? m.tier : null, valid, wager, points: sc.points, mult: sc.mult, timedOut: !m, typo: valid && m.typo };
    pl.results.push(r);
    if (S.mode === 'daily') saveDaily(false);
    if (S.mode === 'rival') for (const b of S.players.slice(1)) {
      const a = L.rivalAnswer(p, S.skill), w = !b.wagerUsed && S.pi === b.wagerAt;
      if (w) b.wagerUsed = true;
      const bs = L.score({ tier: a ? a.tier : 0, valid: !!a, wager: w, streakBefore: b.streak });
      b.streak = bs.streak;
      b.results.push({ id: p.id, input: a ? a.answer : '', answer: a ? a.answer : null, tier: a ? a.tier : null, valid: !!a, wager: w, points: bs.points, mult: bs.mult, timedOut: !a });
    }
    sfx(valid ? (m.tier >= 3 ? 'win' : 'good') : 'bad');
    resultScreen(p, r);
  }
  function resultScreen(p, r) {
    const tier = r.valid ? L.TIERS[r.tier] : null;
    const lastTurn = S.mode !== 'party' || S.pl === S.players.length - 1;
    const rivalRows = S.mode === 'rival' ? `<div class="ls-rivals">${S.players.slice(1).map(b => { const x = b.results[b.results.length - 1]; return `<div><b>${esc(b.name)}</b> ${x.valid ? `${esc(x.answer)} <span class="tier t${x.tier}">${L.TIERS[x.tier].label}</span>` : '<span class="tier tmiss">blank</span>'}${x.wager ? ' · wager' : ''} <span class="pts-s">+${x.points}</span></div>`; }).join('')}</div>` : '';
    show(`${header()}<div class="ls-card ls-result">
      <p>${esc(p.q)}</p>
      ${r.valid ? `<h2>${esc(r.answer)}${r.typo ? ' <small>(spelling accepted)</small>' : ''}</h2><span class="tier t${r.tier}">${tier.label} · ${tier.sky}</span><span class="est">Tiers are our estimates of how often people give each answer.</span>`
        : `<h2>${r.timedOut && !r.input ? 'Out of time' : r.timedOut ? 'Out of time' : 'Not on our list'}</h2>${r.input ? `<p>“${esc(r.input)}”</p>` : ''}<span class="tier tmiss">No score</span>`}
      <div class="pts">+${r.points}</div>
      ${r.wager ? `<p>${r.valid && r.tier >= 1 ? 'Wager won: double points!' : 'Wager lost: nothing scored.'}</p>` : ''}
      ${r.valid && r.mult > 1 ? `<p>Streak bonus ×${L.STREAK_MULT}</p>` : ''}
      ${rivalRows}
      <p class="ls-src">${L.answerCount(p)} answers on the list · source: ${esc(p.source)}</p>
      <div class="ls-row"><button class="btn primary" id="nextBtn">${S.pi === S.ids.length - 1 && lastTurn ? 'See results' : S.mode === 'party' && !lastTurn ? 'Next player' : 'Next prompt'}</button>
      ${!r.valid && r.input ? '<button class="btn small" id="reportBtn">Report a missing answer</button>' : ''}</div></div>`);
    $('nextBtn').onclick = () => {
      if (S.mode === 'party') { S.pl++; if (S.pl >= S.players.length) { S.pl = 0; S.pi++; } }
      else S.pi++;
      next();
    };
    $('nextBtn').focus();
    const rb = $('reportBtn');
    if (rb) rb.onclick = () => {
      store.reports.push({ prompt: p.id, q: p.q, answer: r.input, date: new Date().toISOString().slice(0, 10) });
      persist(); rb.disabled = true; rb.textContent = 'Reported'; toast('Saved. Reports are listed on the Longshot home screen.');
    };
  }

  function endScreen() {
    stopTimer();
    if (S.mode === 'party' || S.mode === 'rival') return partyEnd();
    const pl = S.players[0], total = pl.results.reduce((a, r) => a + r.points, 0);
    if (S.mode !== 'daily' && total > store.best) { store.best = total; persist(); }
    const rows = pl.results.map(r => {
      const p = byId(r.id), missed = L.bestMissed(p, r.answer).map(x => `${esc(x.answer)} (${L.TIERS[x.tier].label.toLowerCase()})`).join(', ');
      return `<tr><td><b>${esc(p.q)}</b><br>${r.valid ? `${esc(r.answer)} · <span class="tier t${r.tier}" style="padding:1px 8px;font-size:12px">${L.TIERS[r.tier].label}</span>` : `<span class="tier tmiss" style="padding:1px 8px;font-size:12px">${r.timedOut ? 'timed out' : 'not listed'}</span>`}${r.wager ? ' · wager' : ''}<div class="missed">Rarest answers: ${missed}</div></td><td>${r.points}</td></tr>`;
    }).join('');
    const share = L.shareText(S.title, pl.results, total);
    show(`<div class="ls-card"><h2>${esc(S.title)}</h2><div class="ls-big">${total}</div>
      <table class="ls-table">${rows}</table>
      <p>Share (no spoilers):</p><div class="ls-share" id="share">${esc(share)}</div>
      <div class="ls-row" style="margin-top:10px"><button class="btn primary" id="copyBtn">Copy result</button><button class="btn" id="homeBtn">Home</button>${S.mode !== 'daily' ? '<button class="btn" id="againBtn">Play again</button>' : ''}</div></div>`);
    $('copyBtn').onclick = () => copy(share);
    $('homeBtn').onclick = home;
    if ($('againBtn')) { const m = S.mode, pack = S.mode === 'pack' ? byId(S.ids[0]).pack : null; $('againBtn').onclick = () => start(m, { pack }); }
  }
  function partyEnd() {
    const board = S.players.map(p => ({ name: p.name, total: p.results.reduce((a, r) => a + r.points, 0), rare: p.results.filter(r => r.valid && r.tier >= 3).length })).sort((a, b) => b.total - a.total);
    const perPrompt = S.ids.map((id, i) => `<tr><td><b>${esc(byId(id).q)}</b><br>${S.players.map(p => { const r = p.results[i]; return `${esc(p.name)}: ${r.valid ? `${esc(r.answer)} (${L.TIERS[r.tier].label.toLowerCase()})` : '—'}`; }).join(' · ')}</td><td></td></tr>`).join('');
    const rival = S.mode === 'rival', tie = board.length > 1 && board[0].total === board[1].total;
    const title = rival ? (board[0].name === 'You' && !tie ? 'You beat the rivals!' : tie && board.some((b, i) => i < 2 && b.name === 'You') ? 'A tie at the top' : `${esc(board[0].name)} wins`) : `${esc(board[0].name)} wins!`;
    if (rival && !S.counted) { S.counted = true; store.rivals.played++; if (board[0].name === 'You' && !tie) store.rivals.wins++; persist(); }
    show(`<div class="ls-card"><h2>${title}</h2><ol class="ls-board">${board.map(b => `<li><span>${esc(b.name)}</span><span>${b.total} pts${b.rare ? ` · ${b.rare} very rare+` : ''}</span></li>`).join('')}</ol>
      <table class="ls-table">${perPrompt}</table>
      <div class="ls-row" style="margin-top:10px"><button class="btn primary" id="againBtn">Play again</button><button class="btn" id="homeBtn">Home</button></div></div>`);
    sfx(!rival || board[0].name === 'You' ? 'win' : 'lose');
    const names = S.players.map(p => p.name);
    $('againBtn').onclick = () => rival ? start('rival', { skill: S.skill, count: S.players.length - 1 }) : start('party', { players: names });
    $('homeBtn').onclick = home;
  }

  // ---------- home ----------
  function home() {
    stopTimer(); S = null;
    const d = store.daily[today()];
    const dailyTotal = d && d.done ? d.results.reduce((a, r) => a + r.points, 0) : null;
    const seenCount = store.seen.length % PROMPTS.length;
    const rv = store.rivals;
    show(`<h3 class="ls-group">1 player</h3><div class="ls-modes">
      <button class="ls-mode" id="dailyBtn"><b>Daily #${today()}</b><small>${dailyTotal !== null ? `Played: ${dailyTotal} pts. See your results.` : d ? 'In progress: carry on.' : 'Seven prompts, the same for everyone today. One attempt.'}</small></button>
      <button class="ls-mode" id="unlBtn"><b>Unlimited</b><small>No repeats until you have seen all ${PROMPTS.length} prompts (${seenCount} seen this cycle). Best ${store.best}.</small></button>
      <div class="ls-mode"><b>Category packs</b><small>Seven prompts from one pack.</small><div class="ls-packs">${L.PACKS.map(k => `<button class="btn small" data-pack="${k.id}">${esc(k.name)}</button>`).join('')}</div></div>
      <div class="ls-mode"><b>Solo vs rivals</b><small>You against computer stargazers who answer the same prompts. Beat their total. Won ${rv.wins} of ${rv.played}.</small>
        <div class="ls-row ls-rivalopts"><label>Rivals <select id="rvCount" class="btn small">${[1, 2, 3].map(n => `<option ${n === rv.count ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Skill <select id="rvSkill" class="btn small">${['easy', 'normal', 'hard'].map(k => `<option value="${k}" ${k === rv.skill ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label>
        <button class="btn primary small" id="rivalBtn">Start</button></div></div>
    </div>
    <h3 class="ls-group">2–6 players</h3><div class="ls-modes">
      <div class="ls-mode"><b>Pass and play</b><small>2–6 players answer the same prompts in turn on one device.</small><div class="ls-players" id="players">${['Player 1', 'Player 2'].map(n => `<input value="${n}" maxlength="16">`).join('')}</div><div class="ls-row"><button class="btn small" id="addP">+ Player</button><button class="btn small" id="remP">− Player</button><button class="btn primary small" id="partyBtn">Start</button></div></div>
    </div>
    <div class="ls-card"><b>Scoring.</b> Common 10 · uncommon 25 · rare 50 · very rare 80 · legendary 100. Three valid answers in a row give ×1.2 until a miss. Answers not on the list, and timeouts, score 0. Spelling mistakes are forgiven only when they clearly point at one listed answer. <button class="btn small" id="repBtn">Missing-answer reports (${store.reports.length})</button></div>`);
    $('dailyBtn').onclick = () => store.daily[today()] ? resumeDaily() : start('daily');
    $('unlBtn').onclick = () => start('unlimited');
    for (const b of stage.querySelectorAll('[data-pack]')) b.onclick = () => start('pack', { pack: b.dataset.pack });
    $('addP').onclick = () => { const box = $('players'); if (box.children.length < 6) box.insertAdjacentHTML('beforeend', `<input value="Player ${box.children.length + 1}" maxlength="16">`); };
    $('remP').onclick = () => { const box = $('players'); if (box.children.length > 2) box.lastElementChild.remove(); };
    $('partyBtn').onclick = () => start('party', { players: [...$('players').querySelectorAll('input')].map((i, k) => i.value.trim() || `Player ${k + 1}`) });
    $('repBtn').onclick = reports;
    $('rivalBtn').onclick = () => { rv.count = +$('rvCount').value; rv.skill = $('rvSkill').value; persist(); start('rival', { skill: rv.skill, count: rv.count }); };
  }
  function reports() {
    const text = store.reports.map(r => `${r.date}  [${r.prompt}] ${r.q} -> "${r.answer}"`).join('\n');
    show(`<div class="ls-card ls-reports"><h2>Missing-answer reports</h2><p class="help">Longshot never accepts answers that are not on its lists. If you think one is missing, it is saved here so you can send it on. Nothing leaves this browser by itself.</p>
      <textarea readonly id="repText">${esc(text || 'No reports yet.')}</textarea>
      <div class="ls-row"><button class="btn small" id="copyRep">Copy all</button><button class="btn small" id="clearRep">Clear</button><button class="btn primary small" id="homeBtn">Home</button></div></div>`);
    $('copyRep').onclick = () => copy(text);
    $('clearRep').onclick = () => { store.reports = []; persist(); reports(); };
    $('homeBtn').onclick = home;
  }

  let toastT = 0;
  function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200); }
  function copy(text) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied'), () => toast('Select the text and copy it')); }

  home();
  window.__longshot = { get S() { return S; }, store: () => store, expire: () => S && S.expire && S.expire(), home, start, L };
})();
