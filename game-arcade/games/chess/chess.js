// Chess — board UI, drag-and-drop, clocks, review and computer opponent (rules in engine.js)
(() => {
  'use strict';
  const E = window.ChessEngine;
  const $ = id => document.getElementById(id);
  const boardEl = $('board'), statusEl = $('status'), movesEl = $('moves'), promoEl = $('promo'), resultEl = $('result');
  const LEVEL_NAMES = ['', 'Beginner', 'Casual', 'Club', 'Advanced', 'Expert'];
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

  // ---------- Background engine (Web Worker built from the engine source) ----------
  let worker = null;
  const pending = {};
  try {
    const src = `self.window = self; const E = (${chessEngineFactory.toString()})();
      self.onmessage = e => { const d = e.data;
        if (d.type === 'search') { const r = E.search(d.state, d.level); self.postMessage({ id: d.id, move: r && r.move, score: r && r.score, depth: r && r.depth }); }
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
        else resolve({ value: E.quickEval(state) });
      }, 30);
    });
  }

  // ---------- Game flow ----------
  function newGame() {
    reqId++;
    const color = $('color').value;
    settings = { mode: $('mode').value, level: +$('level').value, human: color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : color };
    live = E.newGame();
    history = []; positions = { [E.positionKey(live)]: 1 };
    selected = -1; over = null; view = null; lastMove = null; hintSqs = null; thinking = false;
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
    if (!over) over = gameOverReason();
    if (over) finish();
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
    resultEl.innerHTML = `<div class="card"><div class="big">${over.winner === 'w' ? '1-0' : over.winner === 'b' ? '0-1' : '½-½'}</div>
      <h2>${youWon ? 'You won!' : youLost ? 'You lost' : over.winner ? over.text.split(' wins')[0] + ' wins' : 'Draw'}</h2>
      <p>${over.text}.</p><button class="btn primary" id="again">New game</button> <button class="btn" id="review">Review</button></div>`;
    resultEl.classList.remove('hidden');
    $('again').onclick = newGame;
    $('review').onclick = () => resultEl.classList.add('hidden');
  }

  const isHumanTurn = () => settings.mode === 'pvp' || live.turn === settings.human;
  const canInteract = () => !over && !thinking && view === null && isHumanTurn() && promoEl.classList.contains('hidden');
  // view: null = live position, -1 = starting position, n = after move n.
  const shown = () => (view === null ? live : view === -1 ? (history[0] ? history[0].before : live) : history[view].after);

  function play(m) {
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
    updateEval();
    maybeAI();
  }

  function maybeAI() {
    if (over || settings.mode !== 'ai' || live.turn === settings.human) return;
    thinking = true; renderStatus();
    const my = ++reqId;
    const started = performance.now();
    ask('search', live, settings.level).then(r => {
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
      const p = s.b[i];
      let inner = p ? `<div class="piece">${ChessPieces.svg(E.typeOf(p), E.colorOf(p))}</div>` : '';
      const t = targets.find(m => m.to === i);
      if (t) inner += `<span class="${p || t.ep ? 'ring' : 'dot'}"></span>`;
      if (Math.floor(vi / 8) === 7) inner += `<span class="coord file">${'abcdefgh'[c]}</span>`;
      if (vi % 8 === 0) inner += `<span class="coord rank">${8 - r}</span>`;
      html += `<div class="${cls}" data-sq="${i}" role="gridcell" aria-label="${E.sqName(i)}${p ? ' ' + p : ''}">${inner}</div>`;
    }
    boardEl.innerHTML = html;
    renderStatus(); renderMoves(); renderBars(); renderOpening();
  }

  function renderStatus() {
    statusEl.classList.toggle('over', !!over);
    if (view !== null) { statusEl.textContent = view === -1 ? 'Reviewing: starting position' : `Reviewing move ${view + 1} of ${history.length}`; return; }
    if (over) { statusEl.textContent = over.text; return; }
    let txt = `${live.turn === 'w' ? 'White' : 'Black'} to move` + (E.inCheck(live, live.turn) ? ' · check!' : '');
    if (thinking) txt = 'Computer is thinking…';
    statusEl.textContent = txt;
  }

  function renderMoves() {
    let html = '';
    for (let i = 0; i < history.length; i += 2) {
      const cell = j => (history[j] ? `<span class="mv ${view === j || (view === null && j === history.length - 1) ? 'cur' : ''}" data-i="${j}">${history[j].san}</span>` : '<span></span>');
      html += `<li>${cell(i)}${cell(i + 1)}</li>`;
    }
    movesEl.innerHTML = html;
    const cur = movesEl.querySelector('.cur');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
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
      const name = settings.mode === 'ai' ? (col === settings.human ? 'You' : `Computer · ${LEVEL_NAMES[settings.level]}`) : (col === 'w' ? 'White' : 'Black');
      const active = !over && live.turn === col;
      const clk = clock ? `<span class="clock ${active ? 'active' : ''} ${clock[col] < 20000 ? 'low' : ''}">${fmtClock(clock[col])}</span>` : '';
      return `<div class="who"><span class="avatar ${col}"></span><b>${name}</b><span class="captured">${taken}${adv}</span></div>${clk}`;
    };
    const bottom = flipped ? 'b' : 'w';
    $('bottomBar').innerHTML = bar(bottom);
    $('topBar').innerHTML = bar(bottom === 'w' ? 'b' : 'w');
  }

  // ---------- Clocks ----------
  clockTimer = setInterval(() => {
    if (!clock || over || !clock.started) { if (clock) clock.last = performance.now(); return; }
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
    else play(options[0]);
  }

  function askPromotion(options) {
    const col = live.turn;
    promoEl.innerHTML = '<div class="promo-card"><p>Promote to</p><div class="promo-row"></div></div>';
    const row = promoEl.querySelector('.promo-row');
    ['Q', 'R', 'B', 'N'].forEach(t => {
      const b = document.createElement('button');
      b.innerHTML = ChessPieces.svg(t, col);
      b.setAttribute('aria-label', 'Promote to ' + { Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }[t]);
      b.addEventListener('click', () => { promoEl.classList.add('hidden'); play(options.find(m => m.promo === t)); });
      row.appendChild(b);
    });
    promoEl.classList.remove('hidden');
  }

  // ---------- Buttons & review ----------
  movesEl.addEventListener('click', e => { const m = e.target.closest('.mv'); if (m) goTo(+m.dataset.i); });
  function goTo(i) {
    if (!history.length) return;
    i = Math.max(-1, Math.min(history.length - 1, i));
    view = i === history.length - 1 ? null : i;
    if (i === -1) view = -1;
    selected = -1;
    Sfx.play('chessMove');
    render();
  }

  $('navStart').onclick = () => goTo(-1);
  $('navPrev').onclick = () => goTo((view === null ? history.length - 1 : view) - 1);
  $('navNext').onclick = () => goTo((view === null ? history.length - 1 : view) + 1);
  $('navEnd').onclick = () => goTo(history.length - 1);
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'SELECT') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); $('navPrev').click(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); $('navNext').click(); }
  });

  $('undo').addEventListener('click', () => {
    if (!history.length) return;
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
  $('newGame').addEventListener('click', newGame);
  $('mode').addEventListener('change', () => {
    const ai = $('mode').value === 'ai';
    $('levelWrap').style.display = ai ? '' : 'none';
    $('colorWrap').style.display = ai ? '' : 'none';
  });

  // Read-only hooks for automated checks.
  window.__chess = { get live() { return live; }, get history() { return history; }, get over() { return over; }, play: (f, t) => attempt(f, t) };

  newGame();
})();
