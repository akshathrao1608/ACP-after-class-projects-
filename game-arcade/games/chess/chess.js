// Chess — board UI, drag-and-drop, clocks, review and computer opponent (rules in engine.js)
(() => {
  'use strict';
  const E = window.ChessEngine;
  const $ = id => document.getElementById(id);
  const boardEl = $('board'), statusEl = $('status'), movesEl = $('moves'), promoEl = $('promo'), resultEl = $('result');
  // Computer opponents. Ratings are estimates on this site's own scale, not official Elo.
  const BOTS = [
    { id: 'pip',    name: 'Pip',        rating: 250,  color: '#8fb8de', blurb: 'Just learned how the knight moves.', cfg: { depth: 1, time: 250, noise: 220, q: false, blunder: 0.35, blunderSize: 900, style: { push: 25 } } },
    { id: 'mabel',  name: 'Mabel',      rating: 450,  color: '#e2a06b', blurb: 'Grabs anything that isn\'t nailed down.', cfg: { depth: 1, time: 300, noise: 140, q: false, blunder: 0.25, blunderSize: 700, style: { capture: 70, queen: 40 } } },
    { id: 'theo',   name: 'Theo',       rating: 650,  color: '#9ccf8f', blurb: 'Moves fast and hopes for the best.', cfg: { depth: 2, time: 400, noise: 90, q: false, blunder: 0.18, blunderSize: 500 } },
    { id: 'rosa',   name: 'Rosa',       rating: 850,  color: '#d98ca6', blurb: 'Castles early and plays it safe.', cfg: { depth: 2, time: 600, noise: 50, q: true, blunder: 0.12, blunderSize: 400, style: { castle: 70, push: -6 } } },
    { id: 'dax',    name: 'Dax',        rating: 1050, color: '#d4604f', blurb: 'All-out attack, every single game.', cfg: { depth: 3, time: 800, noise: 35, q: true, blunder: 0.08, blunderSize: 300, style: { check: 35, king: 8, capture: 15 } } },
    { id: 'ines',   name: 'Ines',       rating: 1250, color: '#6f9fd8', blurb: 'A solid club player. Few gifts.', cfg: { depth: 3, time: 1000, noise: 18, q: true, blunder: 0.04, blunderSize: 250 } },
    { id: 'bruno',  name: 'Bruno',      rating: 1450, color: '#a88d63', blurb: 'Trades pieces and grinds out endgames.', cfg: { depth: 4, time: 1300, noise: 10, q: true, blunder: 0.02, blunderSize: 200, style: { capture: 18 } } },
    { id: 'kaito',  name: 'Kaito',      rating: 1650, color: '#b07ad6', blurb: 'A sharp tactician who loves checks.', cfg: { depth: 5, time: 1800, noise: 5, q: true, style: { check: 12, king: 3 } } },
    { id: 'vera',   name: 'Vera',       rating: 1850, color: '#5fb3a3', blurb: 'Positional, patient and precise.', cfg: { depth: 6, time: 2300, noise: 2, q: true } },
    { id: 'warden', name: 'The Warden', rating: 2050, color: '#2c2f36', blurb: 'The full engine at full strength.', cfg: { depth: 8, time: 3000, noise: 0, q: true } },
  ];
  const botOf = () => BOTS[settings.bot] || BOTS[5];
  const initials = n => n.replace(/^The /, '').slice(0, 2);
  const OPENINGS = [
    ['e4 e5 Nf3 Nc6 Bb5', 'Spanish Game'], ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'], ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'],
    ['e4 e5 Nf3 Nf6', 'Petrov Defence'], ['e4 e5 f4', "King's Gambit"], ['e4 e5 Nc3', 'Vienna Game'], ['e4 e5 Nf3 d6', 'Philidor Defence'],
    ['e4 c5 Nf3 d6', 'Sicilian Defence'], ['e4 c5', 'Sicilian Defence'], ['e4 e6', 'French Defence'], ['e4 c6', 'Caro-Kann Defence'],
    ['e4 d5', 'Scandinavian Defence'], ['e4 d6', 'Pirc Defence'], ['e4 Nf6', "Alekhine's Defence"], ['e4 g6', 'Modern Defence'],
    ['d4 d5 c4 e6', "Queen's Gambit Declined"], ['d4 d5 c4 dxc4', "Queen's Gambit Accepted"], ['d4 d5 c4 c6', 'Slav Defence'],
    ['d4 d5 c4', "Queen's Gambit"], ['d4 Nf6 c4 g6', "King's Indian Defence"], ['d4 Nf6 c4 e6 Nc3 Bb4', 'Nimzo-Indian Defence'],
    ['d4 Nf6 c4 e6', 'Indian Game'], ['d4 f5', 'Dutch Defence'], ['d4 d5 Bf4', 'London System'], ['d4 Nf6 Bf4', 'London System'],
    ['c4', 'English Opening'], ['Nf3', 'Réti Opening'], ['e4 e5', "King's Pawn Game"], ['d4 d5', "Queen's Pawn Game"], ['e4', "King's Pawn Opening"], ['d4', "Queen's Pawn Opening"],
  ];

  let live, history, positions, legal, selected, flipped, over, view, lastMove, hintSqs;
  let settings = { mode: 'ai', level: 3, human: 'w' };
  let clock = null, clockTimer = null, thinking = false, reqId = 0;
  let app = 'play', puzzle = null, analysis = null, rated = false;

  const PROFILE_KEY = 'arcadeshelf.chess.profile';
  let profile = { rating: 1200, games: 0, w: 0, l: 0, d: 0, puzzle: 1200, puzzles: 0, streak: 0, solved: [] };
  try { Object.assign(profile, JSON.parse(localStorage.getItem(PROFILE_KEY)) || {}); } catch (e) { /* ignore */ }
  const saveProfile = () => { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (e) { /* ignore */ } };
  const elo = (me, opp, score, k) => Math.round(me + k * (score - 1 / (1 + Math.pow(10, (opp - me) / 400))));
  const uci = m => E.sqName(m.from) + E.sqName(m.to) + (m.promo ? m.promo.toLowerCase() : '');

  // ---------- Background engine (Web Worker built from the engine source) ----------
  let worker = null;
  const pending = {};
  try {
    const src = `self.window = self; const E = (${chessEngineFactory.toString()})();
      self.onmessage = e => { const d = e.data;
        if (d.type === 'search') { const r = E.search(d.state, d.level); self.postMessage({ id: d.id, move: r && r.move, score: r && r.score, depth: r && r.depth }); }
        else if (d.type === 'analyse') { const r = E.analyse(d.state, d.level); self.postMessage({ id: d.id, move: r.move, score: r.score }); }
        else self.postMessage({ id: d.id, value: E.quickEval(d.state) }); };`;
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = e => { const p = pending[e.data.id]; delete pending[e.data.id]; if (p) p.cb(e.data); };
    worker.onerror = () => {
      // Worker unavailable (some browsers block it on file://): redo any waiting requests on the main thread.
      worker = null;
      for (const id in pending) { const p = pending[id]; delete pending[id]; ask(p.type, p.state, p.level).then(p.cb); }
    };
  } catch (err) { worker = null; }
  let msgId = 0;
  function ask(type, state, level) {
    return new Promise(resolve => {
      if (worker) { const id = ++msgId; pending[id] = { cb: resolve, type, state, level }; worker.postMessage({ id, type, state, level }); return; }
      // Fallback: run on the main thread after letting the page paint.
      setTimeout(() => {
        if (type === 'search') { const r = E.search(state, level); resolve({ move: r && r.move, score: r && r.score }); }
        else if (type === 'analyse') { const r = E.analyse(state, level); resolve({ move: r.move, score: r.score }); }
        else resolve({ value: E.quickEval(state) });
      }, 30);
    });
  }

  // ---------- Game flow ----------
  function newGame() {
    reqId++;
    const color = $('color').value;
    settings = { mode: $('mode').value, bot: selectedBot, human: color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : color };
    live = E.newGame();
    history = []; positions = { [E.positionKey(live)]: 1 };
    selected = -1; over = null; view = null; lastMove = null; hintSqs = null; thinking = false; analysis = null; rated = false;
    $('analysis').classList.add('hidden'); $('analyseBtn').disabled = true; $('analyseBtn').textContent = 'Analyse game';
    flipped = settings.mode === 'ai' && settings.human === 'b';
    promoEl.classList.add('hidden'); resultEl.classList.add('hidden');
    const tc = $('tc').value;
    if (tc === '0') clock = null;
    else { const [base, inc] = tc.split('+').map(Number); clock = { w: base * 1000, b: base * 1000, inc: inc * 1000, started: false, last: performance.now() }; }
    refresh();
    updateEval();
    maybeAI();
  }

  function refresh() {
    legal = E.legalMoves(live);
    if (app === 'play') {
      if (!over) over = gameOverReason();
      if (over) finish();
    }
    render();
  }

  function gameOverReason() {
    if (!legal.length) {
      if (E.inCheck(live, live.turn)) return { text: `${live.turn === 'w' ? 'Black' : 'White'} wins by checkmate`, winner: live.turn === 'w' ? 'b' : 'w' };
      return { text: 'Draw by stalemate', winner: null };
    }
    if (live.half >= 100) return { text: 'Draw by the 50-move rule', winner: null };
    if ((positions[E.positionKey(live)] || 0) >= 3) return { text: 'Draw by threefold repetition', winner: null };
    if (E.insufficientMaterial(live.b)) return { text: 'Draw: insufficient material', winner: null };
    return null;
  }

  function finish() {
    reqId++; thinking = false;
    const youWon = settings.mode === 'ai' && over.winner === settings.human;
    const youLost = settings.mode === 'ai' && over.winner && over.winner !== settings.human;
    Sfx.play(youLost ? 'lose' : 'win');
    let ratingLine = '';
    if (settings.mode === 'ai' && !rated && history.length >= 2) {
      rated = true;
      const opp = botOf().rating, before = profile.rating;
      const rec = (profile.vs = profile.vs || {})[botOf().id] = profile.vs[botOf().id] || { w: 0, l: 0, d: 0 };
      if (youWon) rec.w++; else if (youLost) rec.l++; else rec.d++;
      const score = youWon ? 1 : youLost ? 0 : 0.5;
      profile.rating = Math.max(100, elo(before, opp, score, profile.games < 10 ? 40 : 24));
      profile.games++; if (youWon) profile.w++; else if (youLost) profile.l++; else profile.d++;
      saveProfile(); renderProfile(); renderBots();
      const d = profile.rating - before;
      ratingLine = `<p class="rating-change">Rating ${before} → <b>${profile.rating}</b> (${d >= 0 ? '+' : ''}${d})</p>`;
    }
    $('analyseBtn').disabled = history.length < 2;
    resultEl.innerHTML = `<div class="card"><div class="big">${over.winner === 'w' ? '1-0' : over.winner === 'b' ? '0-1' : '½-½'}</div>
      <h2>${youWon ? 'You won!' : youLost ? 'You lost' : over.winner ? over.text.split(' wins')[0] + ' wins' : 'Draw'}</h2>
      <p>${over.text}.</p>${ratingLine}<button class="btn primary" id="again">New game</button> <button class="btn" id="review">Review</button> <button class="btn" id="analyseNow">Analyse</button></div>`;
    resultEl.classList.remove('hidden');
    $('again').onclick = () => { newGame(); frameBoard(); };
    $('review').onclick = () => resultEl.classList.add('hidden');
    $('analyseNow').onclick = () => { resultEl.classList.add('hidden'); analyseGame(); };
    if (history.length < 2) $('analyseNow').remove();
  }

  const isHumanTurn = () => (app === 'puzzle' ? puzzle && !puzzle.done && live.turn === puzzle.side : settings.mode === 'pvp' || live.turn === settings.human);
  const canInteract = () => (app === 'puzzle' || !over) && !thinking && view === null && isHumanTurn() && promoEl.classList.contains('hidden');
  // view: null = live position, -1 = starting position, n = after move n.
  const shown = () => (view === null ? live : view === -1 ? (history[0] ? history[0].before : live) : history[view].after);

  function play(m) {
    applyMove(m);
    if (app === 'play' && settings.mode === 'pvp' && $('autoFlip').checked && !over) flipped = live.turn === 'b';
    updateEval();
    maybeAI();
    render();
  }
  function applyMove(m) {
    const before = live;
    const san = E.toSAN(live, m, legal);
    live = E.makeMove(live, m);
    history.push({ before, after: live, move: m, san });
    const key = E.positionKey(live);
    positions[key] = (positions[key] || 0) + 1;
    lastMove = m; selected = -1; hintSqs = null;
    if (clock) {
      if (!clock.started && history.length >= 2) { clock.started = true; clock.last = performance.now(); }
      if (history.length > 1 || clock.started) clock[before.turn] += clock.inc;
    }
    if (E.inCheck(live, live.turn)) Sfx.play('check');
    else if (m.capture) Sfx.play('chessCapture');
    else Sfx.play('chessMove');
    refresh();
  }

  function maybeAI() {
    if (over || settings.mode !== 'ai' || live.turn === settings.human) return;
    thinking = true; renderStatus();
    const my = ++reqId;
    const started = performance.now();
    ask('search', live, botOf().cfg).then(r => {
      if (my !== reqId) return;
      // Small minimum delay so instant replies don't feel robotic.
      const wait = Math.max(0, 350 - (performance.now() - started));
      setTimeout(() => {
        if (my !== reqId) return;
        thinking = false;
        const m = r.move && legal.find(x => x.from === r.move.from && x.to === r.move.to && x.promo === r.move.promo);
        if (m) play(m); else render();
      }, wait);
    });
  }

  let evalReq = 0;
  function updateEval() {
    const my = ++evalReq;
    const st = live;
    ask('eval', st).then(r => {
      if (my !== evalReq) return;
      const v = r.value, mate = Math.abs(v) > E.MATE - 1000;
      const pct = mate ? (v > 0 ? 100 : 0) : 50 + 50 * Math.tanh(v / 700);
      $('evalFill').style.height = pct + '%';
      $('evalText').textContent = mate ? (v > 0 ? '+M' : '-M') : (v >= 0 ? '+' : '') + (v / 100).toFixed(1);
    });
  }

  // ---------- Rendering ----------
  function render() {
    const s = shown();
    const legalNow = view === null ? legal : [];
    const targets = selected >= 0 ? legalNow.filter(m => m.from === selected) : [];
    const lm = view === null ? lastMove : view === -1 ? null : history[view].move;
    // While reviewing an analysed game, outline the engine's preferred move for the position before the shown move.
    const bestShown = analysis && analysis.done && view !== null && view >= 0 && analysis.cls[view] !== 'best' && analysis.cls[view] !== 'book' ? analysis.best[view] : null;
    const checkSq = E.inCheck(s, s.turn) ? s.b.indexOf(s.turn === 'w' ? 'K' : 'k') : -1;
    let html = '';
    for (let vi = 0; vi < 64; vi++) {
      const i = flipped ? 63 - vi : vi;
      const r = E.R(i), c = E.C(i);
      let cls = 'sq ' + ((r + c) % 2 ? 'dark' : 'light');
      if (lm && (i === lm.from || i === lm.to)) cls += ' last';
      if (i === selected) cls += ' sel';
      if (i === checkSq) cls += ' check';
      if (hintSqs && hintSqs.includes(i)) cls += ' hint';
      if (bestShown && i === bestShown.from) cls += ' best-from';
      if (bestShown && i === bestShown.to) cls += ' best-to';
      const p = s.b[i];
      let inner = p ? `<div class="piece">${ChessPieces.svg(E.typeOf(p), E.colorOf(p))}</div>` : '';
      const t = targets.find(m => m.to === i);
      if (t) inner += `<span class="${p || t.ep ? 'ring' : 'dot'}"></span>`;
      if (Math.floor(vi / 8) === 7) inner += `<span class="coord file">${'abcdefgh'[c]}</span>`;
      if (vi % 8 === 0) inner += `<span class="coord rank">${8 - r}</span>`;
      html += `<div class="${cls}" data-sq="${i}" role="gridcell" aria-label="${E.sqName(i)}${p ? ' ' + p : ''}">${inner}</div>`;
    }
    boardEl.innerHTML = html;
    renderStatus(); renderMoves(); renderBars(); renderOpening(); renderVerdict();
  }

  function renderStatus() {
    statusEl.classList.toggle('over', !!over);
    if (app === 'puzzle') {
      statusEl.textContent = !puzzle ? '' : puzzle.done ? (puzzle.failed ? 'Puzzle finished' : 'Solved!') : `Find the best move for ${puzzle.side === 'w' ? 'White' : 'Black'}`;
      return;
    }
    if (view !== null) { statusEl.textContent = view === -1 ? 'Reviewing: starting position' : `Reviewing move ${view + 1} of ${history.length}`; return; }
    if (over) { statusEl.textContent = over.text; return; }
    let txt = `${live.turn === 'w' ? 'White' : 'Black'} to move` + (E.inCheck(live, live.turn) ? ' · check!' : '');
    if (thinking) txt = 'Computer is thinking…';
    statusEl.textContent = txt;
  }

  function renderMoves() {
    let html = '';
    for (let i = 0; i < history.length; i += 2) {
      const glyph = j => { if (!analysis || !analysis.done) return ''; const c = analysis.cls[j]; const g = { inaccuracy: '?!', mistake: '?', blunder: '??' }[c]; return g ? `<span class="g cls-${c}">${g}</span>` : ''; };
      const cell = j => (history[j] ? `<span class="mv ${view === j || (view === null && j === history.length - 1) ? 'cur' : ''}" data-i="${j}">${history[j].san}${glyph(j)}</span>` : '<span></span>');
      html += `<li>${cell(i)}${cell(i + 1)}</li>`;
    }
    movesEl.innerHTML = html;
    // Scroll only the move list, never the page.
    const cur = movesEl.querySelector('.cur');
    if (cur) {
      const r = cur.getBoundingClientRect(), c = movesEl.getBoundingClientRect();
      if (r.bottom > c.bottom) movesEl.scrollTop += r.bottom - c.bottom + 4;
      else if (r.top < c.top) movesEl.scrollTop -= c.top - r.top + 4;
    }
  }

  function renderOpening() {
    const sans = history.map(h => h.san.replace(/[+#]/g, '')).join(' ');
    const hit = sans ? OPENINGS.find(([seq]) => (sans + ' ').startsWith(seq + ' ')) : null;
    $('opening').textContent = hit ? `Opening: ${hit[1]}` : '';
  }

  const fmtClock = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return ms < 10000 ? (ms / 1000).toFixed(1) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function renderBars() {
    const s = shown();
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1 }, val = { P: 1, N: 3, B: 3, R: 5, Q: 9 };
    const count = { w: {}, b: {} };
    s.b.forEach(p => { if (p) { const c = E.colorOf(p), t = E.typeOf(p); count[c][t] = (count[c][t] || 0) + 1; } });
    const material = col => Object.keys(val).reduce((sum, t) => sum + (count[col][t] || 0) * val[t], 0);
    const diff = material('w') - material('b');
    const bar = col => {
      const opp = col === 'w' ? 'b' : 'w';
      const taken = Object.keys(start).flatMap(t => Array(Math.max(0, start[t] - (count[opp][t] || 0))).fill(t))
        .map(t => `<i class="cap">${ChessPieces.svg(t, opp)}</i>`).join('');
      const adv = (col === 'w' ? diff : -diff) > 0 ? `<span class="adv">+${Math.abs(diff)}</span>` : '';
      const name = app === 'puzzle' ? (puzzle && col === puzzle.side ? 'You' : 'Opponent') : settings.mode === 'ai' ? (col === settings.human ? 'You' : `${botOf().name} (${botOf().rating})`) : (col === 'w' ? 'White' : 'Black');
      const active = !over && live.turn === col;
      const clk = clock && app === 'play' ? `<span class="clock ${active ? 'active' : ''} ${clock[col] < 20000 ? 'low' : ''}">${fmtClock(clock[col])}</span>` : '';
      return `<div class="who"><span class="avatar ${col}"></span><b>${name}</b><span class="captured">${taken}${adv}</span></div>${clk}`;
    };
    const bottom = flipped ? 'b' : 'w';
    $('bottomBar').innerHTML = bar(bottom);
    $('topBar').innerHTML = bar(bottom === 'w' ? 'b' : 'w');
  }

  // ---------- Clocks ----------
  clockTimer = setInterval(() => {
    if (!clock || over || !clock.started || app !== 'play') { if (clock) clock.last = performance.now(); return; }
    const now = performance.now();
    clock[live.turn] -= now - clock.last;
    clock.last = now;
    if (clock[live.turn] <= 0) {
      clock[live.turn] = 0;
      const loser = live.turn, winner = loser === 'w' ? 'b' : 'w';
      // A lone king can never deliver mate, so flagging against one is a draw.
      const winnerHasMaterial = live.b.some(p => p && E.colorOf(p) === winner && E.typeOf(p) !== 'K');
      over = winnerHasMaterial ? { text: `${winner === 'w' ? 'White' : 'Black'} wins on time`, winner } : { text: 'Draw: time out vs insufficient material', winner: null };
      finish(); render();
      return;
    }
    renderBars();
  }, 100);

  // ---------- Input: click and drag ----------
  let drag = null;
  boardEl.addEventListener('pointerdown', e => {
    const el = e.target.closest('.sq');
    if (!el || !canInteract()) return;
    e.preventDefault();
    const i = +el.dataset.sq;
    if (selected >= 0 && selected !== i && legal.some(m => m.from === selected && m.to === i)) { attempt(selected, i); return; }
    const p = live.b[i];
    if (p && E.colorOf(p) === live.turn && legal.some(m => m.from === i)) {
      const wasSelected = selected === i;
      selected = i; render();
      startDrag(e, i, wasSelected);
    } else { selected = -1; render(); }
  });

  function startDrag(e, from, wasSelected) {
    const sqEl = boardEl.querySelector(`[data-sq="${from}"]`);
    const size = sqEl.getBoundingClientRect().width;
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.style.width = ghost.style.height = size + 'px';
    ghost.innerHTML = ChessPieces.svg(E.typeOf(live.b[from]), E.colorOf(live.b[from]));
    document.body.appendChild(ghost);
    const pieceEl = sqEl.querySelector('.piece');
    drag = { from, ghost, pieceEl, moved: false, wasSelected, x0: e.clientX, y0: e.clientY };
    const move = ev => {
      if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 4) return;
      drag.moved = true;
      if (pieceEl) pieceEl.style.opacity = '0.25';
      ghost.style.display = 'block';
      ghost.style.left = ev.clientX - size / 2 + 'px';
      ghost.style.top = ev.clientY - size / 2 + 'px';
    };
    const up = ev => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      ghost.remove();
      const d = drag; drag = null;
      if (!d.moved) { if (d.wasSelected) { selected = -1; render(); } return; }
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const sq = target && target.closest && target.closest('.sq');
      const to = sq ? +sq.dataset.sq : -1;
      if (to >= 0 && to !== d.from && legal.some(m => m.from === d.from && m.to === to)) attempt(d.from, to);
      else render();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  }

  function attempt(from, to) {
    const options = legal.filter(m => m.from === from && m.to === to);
    if (!options.length) return;
    if (options.length > 1) askPromotion(options);
    else commit(options[0]);
  }

  function askPromotion(options) {
    const col = live.turn;
    promoEl.innerHTML = '<div class="promo-card"><p>Promote to</p><div class="promo-row"></div></div>';
    const row = promoEl.querySelector('.promo-row');
    ['Q', 'R', 'B', 'N'].forEach(t => {
      const b = document.createElement('button');
      b.innerHTML = ChessPieces.svg(t, col);
      b.setAttribute('aria-label', 'Promote to ' + { Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }[t]);
      b.addEventListener('click', () => { promoEl.classList.add('hidden'); commit(options.find(m => m.promo === t)); });
      row.appendChild(b);
    });
    promoEl.classList.remove('hidden');
  }

  function commit(m) { if (app === 'puzzle') puzzleMove(m); else play(m); }

  // ---------- Profile ----------
  function renderProfile() {
    $('myRating').textContent = profile.rating;
    $('myRecord').textContent = profile.games ? `(${profile.w}W ${profile.d}D ${profile.l}L)` : '';
    $('pzMine').textContent = profile.puzzle;
    $('pzStreak').textContent = profile.streak;
    $('pzSolved').textContent = profile.solved.length;
  }

  // ---------- Puzzles ----------
  const PUZZLES = window.CHESS_PUZZLES || [];
  function pickPuzzle() {
    const fresh = PUZZLES.filter(p => !profile.solved.includes(p.fen));
    const pool = fresh.length ? fresh : PUZZLES;
    const near = pool.filter(p => Math.abs(p.rating - profile.puzzle) < 250);
    const list = near.length ? near : pool.slice().sort((a, b) => Math.abs(a.rating - profile.puzzle) - Math.abs(b.rating - profile.puzzle)).slice(0, 10);
    return list[Math.floor(Math.random() * list.length)];
  }
  const THEME_NAMES = { mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3', material: 'Win material' };
  function loadPuzzle() {
    reqId++;
    const p = pickPuzzle();
    if (!p) { feedback('No puzzles available.', ''); return; }
    live = E.fromFEN(p.fen);
    history = []; positions = {}; over = null; view = null; lastMove = null; hintSqs = null; selected = -1; analysis = null;
    puzzle = { p, step: 0, side: live.turn, failed: false, done: false, counted: false };
    flipped = puzzle.side === 'b';
    $('pzRating').textContent = p.rating;
    $('pzTheme').textContent = THEME_NAMES[p.themes[p.themes.length - 1]] || 'Tactic';
    feedback(`${puzzle.side === 'w' ? 'White' : 'Black'} to play. Find the best move.`, '');
    refresh();
  }
  function feedback(text, kind) { const f = $('pzFeedback'); f.textContent = text; f.className = 'pz-feedback ' + (kind || ''); }
  function scorePuzzle(success) {
    if (puzzle.counted) return;
    puzzle.counted = true;
    const before = profile.puzzle;
    profile.puzzle = Math.max(100, elo(before, puzzle.p.rating, success ? 1 : 0, profile.puzzles < 15 ? 40 : 20));
    profile.puzzles++;
    profile.streak = success ? profile.streak + 1 : 0;
    if (success && !profile.solved.includes(puzzle.p.fen)) profile.solved.push(puzzle.p.fen);
    saveProfile(); renderProfile();
    return profile.puzzle - before;
  }
  function puzzleMove(m) {
    const want = puzzle.p.line[puzzle.step];
    const after = E.makeMove(live, m);
    const mates = !E.legalMoves(after).length && E.inCheck(after, after.turn);
    applyMove(m);
    if (uci(m) === want || mates) {
      puzzle.step++;
      if (puzzle.step >= puzzle.p.line.length || mates) return puzzleSolved();
      feedback('Best move! Keep going…', 'good');
      thinking = true; render();
      const my = reqId;
      setTimeout(() => {
        if (my !== reqId) return;
        thinking = false;
        playLine(puzzle.p.line[puzzle.step]); puzzle.step++;
        render();
      }, 450);
      return;
    }
    Sfx.play('bad');
    const d = scorePuzzle(false);
    puzzle.failed = true;
    feedback(`That's not it.${d !== undefined ? ` Puzzle rating ${d}.` : ''} Try again, or show the solution.`, 'bad');
    thinking = true; render();
    const my = reqId;
    setTimeout(() => {
      if (my !== reqId) return;
      thinking = false;
      live = history.pop().before; lastMove = history.length ? history[history.length - 1].move : null;
      refresh();
    }, 700);
  }
  function playLine(code) {
    const m = E.legalMoves(live).find(x => uci(x) === code);
    if (m) applyMove(m);
  }
  function puzzleSolved() {
    puzzle.done = true;
    const d = scorePuzzle(true);
    Sfx.play('win');
    feedback(puzzle.failed ? 'Solved, but not on the first try.' : `Solved!${d !== undefined ? ` Puzzle rating +${d}.` : ''}`, 'good');
    render();
  }
  $('pzNext').addEventListener('click', loadPuzzle);
  $('pzHint').addEventListener('click', () => {
    if (!puzzle || puzzle.done || thinking) return;
    const code = puzzle.p.line[puzzle.step];
    const from = legal.find(x => uci(x) === code);
    if (from) { hintSqs = [from.from]; scorePuzzle(false); puzzle.failed = true; feedback('Hint: move the highlighted piece.', ''); render(); }
  });
  $('pzSolution').addEventListener('click', () => {
    if (!puzzle || puzzle.done) return;
    reqId++; thinking = false; scorePuzzle(false); puzzle.failed = true;
    const my = reqId;
    const stepOne = () => {
      if (my !== reqId || puzzle.step >= puzzle.p.line.length) { puzzle.done = true; feedback('Here is the solution. Try the next one!', ''); render(); return; }
      playLine(puzzle.p.line[puzzle.step]); puzzle.step++; render();
      setTimeout(stepOne, 650);
    };
    stepOne();
  });
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    if (t.dataset.app === app) return;
    app = t.dataset.app;
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
    $('puzzlePanel').classList.toggle('hidden', app !== 'puzzle');
    $('playPanel').classList.toggle('hidden', app !== 'play');
    document.querySelector('.eval').style.visibility = app === 'puzzle' ? 'hidden' : '';
    resultEl.classList.add('hidden');
    if (app === 'puzzle') loadPuzzle(); else newGame();
  }));

  // ---------- Game analysis ----------
  const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-2000, Math.min(2000, cp)))) - 1);
  async function analyseGame() {
    if (!history.length || (analysis && analysis.running)) return;
    const btn = $('analyseBtn');
    const states = [history[0].before, ...history.map(h => h.after)];
    analysis = { running: true, done: false, evals: [], best: [], cls: [] };
    const token = analysis;
    for (let i = 0; i < states.length; i++) {
      btn.textContent = `Analysing… ${Math.round(i / states.length * 100)}%`; btn.disabled = true;
      const r = await ask('analyse', states[i], 260);
      if (analysis !== token) return;
      token.evals[i] = r.score; token.best[i] = r.move;
    }
    // Opening moves that match the named-opening table count as "book".
    const sans = history.map(h => h.san.replace(/[+#]/g, ''));
    let bookLen = 0;
    for (const [seq] of OPENINGS) { const p = seq.split(' '); if (p.length > bookLen && p.every((x, k) => sans[k] === x)) bookLen = p.length; }
    const acc = { w: [], b: [] }, counts = { w: {}, b: {} };
    history.forEach((h, i) => {
      const side = h.before.turn, sign = side === 'w' ? 1 : -1;
      const drop = Math.max(0, winPct(token.evals[i] * sign) - winPct(token.evals[i + 1] * sign));
      const best = token.best[i];
      let c;
      if (i < bookLen) c = 'book';
      else if (best && best.from === h.move.from && best.to === h.move.to) c = 'best';
      else if (drop < 2) c = 'excellent';
      else if (drop < 5) c = 'good';
      else if (drop < 10) c = 'inaccuracy';
      else if (drop < 20) c = 'mistake';
      else c = 'blunder';
      token.cls[i] = c;
      counts[side][c] = (counts[side][c] || 0) + 1;
      acc[side].push(Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669)));
    });
    token.acc = { w: avg(acc.w), b: avg(acc.b) };
    token.running = false; token.done = true;
    btn.textContent = 'Analysis complete'; btn.disabled = true;
    const rows = ['best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'blunder'];
    $('accTable').innerHTML = `<tr><th></th><th>White</th><th>Black</th></tr>
      <tr class="big"><td>Accuracy</td><td>${token.acc.w.toFixed(1)}</td><td>${token.acc.b.toFixed(1)}</td></tr>` +
      rows.map(r => `<tr><td class="cls-${r}">${r[0].toUpperCase() + r.slice(1)}</td><td>${counts.w[r] || 0}</td><td>${counts.b[r] || 0}</td></tr>`).join('');
    $('analysis').classList.remove('hidden');
    drawGraph();
    render();
  }
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 100);
  function drawGraph() {
    const ev = analysis.evals, n = ev.length, W = 300, H = 80;
    const x = i => (n > 1 ? i / (n - 1) * W : 0), y = i => H - winPct(ev[i]) / 100 * H;
    let d = `M0,${H} `;
    for (let i = 0; i < n; i++) d += `L${x(i).toFixed(1)},${y(i).toFixed(1)} `;
    d += `L${W},${H} Z`;
    const dots = analysis.cls.map((c, i) => (['mistake', 'blunder', 'inaccuracy'].includes(c) ? `<circle cx="${x(i + 1)}" cy="${y(i + 1)}" r="2.6" class="dot-${c}"/>` : '')).join('');
    const cur = view === null ? n - 1 : view + 1;
    $('graph').innerHTML = `<path d="${d}" fill="#f2f0ea"/><line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#888" stroke-width=".5"/>
      <line x1="${x(cur)}" y1="0" x2="${x(cur)}" y2="${H}" stroke="#5ad1ff" stroke-width="1.2"/>${dots}`;
  }
  $('graph').addEventListener('click', e => {
    if (!analysis || !analysis.done) return;
    const r = $('graph').getBoundingClientRect();
    const i = Math.round((e.clientX - r.left) / r.width * (analysis.evals.length - 1));
    goTo(i - 1);
  });
  function renderVerdict() {
    const el = $('moveVerdict');
    if (!analysis || !analysis.done || app !== 'play') { el.textContent = ''; return; }
    drawGraph();
    const i = view === null ? history.length - 1 : view;
    if (i < 0) { el.textContent = 'Starting position'; return; }
    const c = analysis.cls[i], h = history[i];
    const ev = analysis.evals[i + 1], mate = Math.abs(ev) > E.MATE - 1000;
    const evTxt = mate ? (ev > 0 ? '#+' : '#-') : (ev >= 0 ? '+' : '') + (ev / 100).toFixed(2);
    let txt = `<b>${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${h.san}</b> is <span class="cls-${c}">${{ best: 'the best move', excellent: 'excellent', good: 'a good move', book: 'a book move', inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder' }[c]}</span> (${evTxt})`;
    const best = analysis.best[i];
    if (best && !['best', 'book'].includes(c)) txt += `. Best was <b>${E.toSAN(h.before, best, E.legalMoves(h.before))}</b>.`;
    el.innerHTML = txt;
    const v = ev, pct = mate ? (v > 0 ? 100 : 0) : 50 + 50 * Math.tanh(v / 700);
    $('evalFill').style.height = pct + '%';
    $('evalText').textContent = mate ? (v > 0 ? '+M' : '-M') : (v >= 0 ? '+' : '') + (v / 100).toFixed(1);
  }
  $('analyseBtn').addEventListener('click', analyseGame);

  // ---------- Buttons & review ----------
  movesEl.addEventListener('click', e => { const m = e.target.closest('.mv'); if (m) goTo(+m.dataset.i); });
  function goTo(i) {
    if (!history.length) return;
    i = Math.max(-1, Math.min(history.length - 1, i));
    view = i === history.length - 1 ? null : i;
    if (i === -1) view = -1;
    selected = -1; resultEl.classList.add('hidden');
    Sfx.play('chessMove');
    render();
  }

  $('navStart').onclick = () => goTo(-1);
  $('navPrev').onclick = () => goTo((view === null ? history.length - 1 : view) - 1);
  $('navNext').onclick = () => goTo((view === null ? history.length - 1 : view) + 1);
  $('navEnd').onclick = () => goTo(history.length - 1);
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); $('navPrev').click(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); $('navNext').click(); }
    // Keep the page still during a game: these keys would otherwise scroll it.
    if (e.key === 'ArrowUp') { e.preventDefault(); $('navStart').click(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); $('navEnd').click(); }
    if (e.key === ' ' && e.target === document.body) e.preventDefault();
  });
  // Bring the whole board into view once when a game starts, then leave the page alone.
  function frameBoard() {
    const el = document.querySelector('.board-col');
    if (!el) return;
    const r = el.getBoundingClientRect(), top = 64;
    if (r.top < top || r.bottom > window.innerHeight) window.scrollBy({ top: r.top - top, behavior: 'auto' });
  }

  $('undo').addEventListener('click', () => {
    if (!history.length || app !== 'play') return;
    reqId++; thinking = false;
    const steps = settings.mode === 'ai' ? (live.turn === settings.human ? 2 : 1) : 1;
    for (let k = 0; k < steps && history.length; k++) {
      positions[E.positionKey(live)]--;
      live = history.pop().before;
    }
    lastMove = history.length ? history[history.length - 1].move : null;
    selected = -1; over = null; view = null; hintSqs = null;
    promoEl.classList.add('hidden'); resultEl.classList.add('hidden');
    refresh(); updateEval(); maybeAI();
  });
  $('hint').addEventListener('click', () => {
    if (!canInteract()) return;
    statusEl.textContent = 'Finding a good move…';
    const my = reqId;
    ask('search', live, 4).then(r => {
      if (my !== reqId || !r.move) return;
      hintSqs = [r.move.from, r.move.to]; render();
    });
  });
  $('resign').addEventListener('click', () => {
    if (over || !history.length) return;
    const loser = settings.mode === 'ai' ? settings.human : live.turn;
    const winner = loser === 'w' ? 'b' : 'w';
    over = { text: `${loser === 'w' ? 'White' : 'Black'} resigned`, winner };
    finish(); render();
  });
  $('flip').addEventListener('click', () => { flipped = !flipped; render(); });
  $('newGame').addEventListener('click', () => { newGame(); frameBoard(); });
  let selectedBot = 5;
  try { const v = +localStorage.getItem('arcadeshelf.chess.bot'); if (v >= 0 && v < BOTS.length && localStorage.getItem('arcadeshelf.chess.bot') !== null) selectedBot = v; } catch (e) { /* ignore */ }
  function renderBots() {
    $('botList').innerHTML = BOTS.map((b, i) => {
      const r = profile.vs && profile.vs[b.id];
      return `<button class="bot ${i === selectedBot ? 'on' : ''}" data-i="${i}" title="${b.blurb}">
        <span class="av" style="background:${b.color}">${initials(b.name)}</span>
        <span class="bn">${b.name}<small>${b.rating}</small></span>
        ${r ? `<span class="rec">${r.w}–${r.l}–${r.d}</span>` : ''}</button>`;
    }).join('');
    const b = BOTS[selectedBot];
    $('botBlurb').innerHTML = `<b>${b.name}</b> · about ${b.rating} · ${b.blurb}`;
  }
  $('botList').addEventListener('click', e => {
    const btn = e.target.closest('.bot'); if (!btn) return;
    selectedBot = +btn.dataset.i;
    try { localStorage.setItem('arcadeshelf.chess.bot', selectedBot); } catch (err) { /* ignore */ }
    renderBots();
  });
  renderBots();
  $('mode').addEventListener('change', () => {
    const ai = $('mode').value === 'ai';
    $('botPicker').style.display = ai ? '' : 'none';
    $('colorWrap').style.display = ai ? '' : 'none';
    $('autoFlipWrap').style.display = ai ? 'none' : '';
  });

  // Read-only hooks for automated checks.
  window.__chess = { get live() { return live; }, get history() { return history; }, get over() { return over; }, get puzzle() { return puzzle; }, get analysis() { return analysis; }, get profile() { return profile; }, play: (f, t) => attempt(f, t), analyseGame };

  renderProfile();
  newGame();
})();
