// Chess — board UI, game flow and history (rules live in engine.js)
(() => {
  'use strict';
  const E = window.ChessEngine;
  const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  const $ = id => document.getElementById(id);
  const boardEl = $('board'), statusEl = $('status'), movesEl = $('moves'), promoEl = $('promo');

  let state, history, legal, selected, flipped, over, positions, aiThinking, lastMove;
  let settings = { mode: 'ai', level: 2, human: 'w' };

  function newGame() {
    settings = { mode: $('mode').value, level: +$('level').value, human: $('color').value };
    state = E.newGame();
    history = []; // { state(before), move, san }
    positions = { [E.positionKey(state)]: 1 };
    selected = -1; over = null; lastMove = null; aiThinking = false;
    flipped = settings.mode === 'ai' && settings.human === 'b';
    promoEl.classList.add('hidden');
    refresh();
    maybeAI();
  }

  function refresh() {
    legal = E.legalMoves(state);
    if (!over) over = gameOverReason();
    render();
  }

  function gameOverReason() {
    if (!legal.length) {
      if (E.inCheck(state, state.turn)) return `Checkmate! ${state.turn === 'w' ? 'Black' : 'White'} wins.`;
      return 'Stalemate: draw.';
    }
    if (state.half >= 100) return 'Draw by the 50-move rule.';
    if ((positions[E.positionKey(state)] || 0) >= 3) return 'Draw by threefold repetition.';
    if (E.insufficientMaterial(state.b)) return 'Draw: insufficient material.';
    return null;
  }

  function isHumanTurn() { return settings.mode === 'pvp' || state.turn === settings.human; }

  function render() {
    boardEl.innerHTML = '';
    const targets = selected >= 0 ? legal.filter(m => m.from === selected) : [];
    const checkSq = E.inCheck(state, state.turn) ? state.b.indexOf(state.turn === 'w' ? 'K' : 'k') : -1;
    for (let vi = 0; vi < 64; vi++) {
      const i = flipped ? 63 - vi : vi;
      const r = E.R(i), c = E.C(i);
      const d = document.createElement('div');
      d.className = 'sq ' + ((r + c) % 2 ? 'dark' : 'light');
      d.dataset.sq = i;
      d.setAttribute('role', 'gridcell');
      d.setAttribute('aria-label', E.sqName(i) + (state.b[i] ? ' ' + state.b[i] : ''));
      if (lastMove && (i === lastMove.from || i === lastMove.to)) d.classList.add('last');
      if (i === selected) d.classList.add('sel');
      if (i === checkSq) d.classList.add('check');
      const p = state.b[i];
      if (p) {
        const s = document.createElement('span');
        s.className = 'piece ' + E.colorOf(p);
        s.textContent = GLYPH[E.typeOf(p)];
        d.appendChild(s);
      }
      if (targets.some(m => m.to === i)) {
        const mark = document.createElement('span');
        mark.className = p || targets.find(m => m.to === i).ep ? 'ring' : 'dot';
        d.appendChild(mark);
      }
      const viewRow = Math.floor(vi / 8), viewCol = vi % 8;
      if (viewRow === 7) d.insertAdjacentHTML('beforeend', `<span class="coord file">${'abcdefgh'[c]}</span>`);
      if (viewCol === 0) d.insertAdjacentHTML('beforeend', `<span class="coord rank">${8 - r}</span>`);
      boardEl.appendChild(d);
    }
    renderStatus();
    renderMoves();
    renderBars();
  }

  function renderStatus() {
    statusEl.classList.toggle('over', !!over);
    if (over) { statusEl.textContent = over; return; }
    const side = state.turn === 'w' ? 'White' : 'Black';
    let txt = `${side} to move` + (E.inCheck(state, state.turn) ? ' (check!)' : '');
    if (aiThinking) txt += ' · computer is thinking…';
    statusEl.textContent = txt;
  }

  function renderMoves() {
    movesEl.innerHTML = '';
    for (let i = 0; i < history.length; i += 2) {
      const li = document.createElement('li');
      li.innerHTML = `<span>${history[i].san}</span><span>${history[i + 1] ? history[i + 1].san : ''}</span>`;
      movesEl.appendChild(li);
    }
    movesEl.scrollTop = movesEl.scrollHeight;
  }

  function renderBars() {
    // Captured pieces: compare with the starting set.
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1 }, val = { P: 1, N: 3, B: 3, R: 5, Q: 9 };
    const count = { w: {}, b: {} };
    state.b.forEach(p => { if (p) { const c = E.colorOf(p), t = E.typeOf(p); count[c][t] = (count[c][t] || 0) + 1; } });
    const lost = col => Object.keys(start).flatMap(t => Array(Math.max(0, start[t] - (count[col][t] || 0))).fill(t));
    const material = col => Object.keys(val).reduce((s, t) => s + (count[col][t] || 0) * val[t], 0);
    const diff = material('w') - material('b');
    const bar = col => {
      const name = settings.mode === 'ai' ? (col === settings.human ? 'You' : `Computer (${['', 'Easy', 'Medium', 'Hard'][settings.level]})`) : (col === 'w' ? 'White' : 'Black');
      const taken = lost(E.colorOf(col === 'w' ? 'p' : 'P')).map(t => GLYPH[t]).join('');
      const adv = (col === 'w' ? diff : -diff) > 0 ? `<span class="adv">+${Math.abs(diff)}</span>` : '';
      return `<span>${name} ${col === 'w' ? '(white)' : '(black)'}</span><span class="captured">${taken}${adv}</span>`;
    };
    const bottom = flipped ? 'b' : 'w';
    $('bottomBar').innerHTML = bar(bottom);
    $('topBar').innerHTML = bar(bottom === 'w' ? 'b' : 'w');
  }

  boardEl.addEventListener('click', e => {
    const el = e.target.closest('.sq');
    if (!el || over || aiThinking || !isHumanTurn() || !promoEl.classList.contains('hidden')) return;
    const i = +el.dataset.sq;
    const p = state.b[i];
    if (selected >= 0) {
      const options = legal.filter(m => m.from === selected && m.to === i);
      if (options.length) {
        if (options.length > 1) askPromotion(options);
        else play(options[0]);
        return;
      }
    }
    selected = p && E.colorOf(p) === state.turn && legal.some(m => m.from === i) ? i : -1;
    render();
  });

  function askPromotion(options) {
    promoEl.innerHTML = '';
    ['Q', 'R', 'B', 'N'].forEach(t => {
      const b = document.createElement('button');
      b.textContent = GLYPH[t];
      b.style.color = state.turn === 'w' ? '#fff' : '#111';
      b.style.textShadow = state.turn === 'w' ? '0 0 2px #000,0 0 2px #000' : 'none';
      b.setAttribute('aria-label', 'Promote to ' + { Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }[t]);
      b.addEventListener('click', () => { promoEl.classList.add('hidden'); play(options.find(m => m.promo === t)); });
      promoEl.appendChild(b);
    });
    promoEl.classList.remove('hidden');
  }

  function play(m) {
    const san = E.toSAN(state, m, legal);
    history.push({ state, move: m, san });
    state = E.makeMove(state, m);
    const key = E.positionKey(state);
    positions[key] = (positions[key] || 0) + 1;
    lastMove = m; selected = -1;
    refresh();
    maybeAI();
  }

  function maybeAI() {
    if (over || settings.mode !== 'ai' || state.turn === settings.human) return;
    aiThinking = true; renderStatus();
    // Let the browser paint the human move before the search blocks the thread.
    setTimeout(() => {
      const m = E.bestMove(state, settings.level);
      aiThinking = false;
      if (m) play(m);
    }, 250);
  }

  $('undo').addEventListener('click', () => {
    if (aiThinking || !history.length) return;
    const steps = settings.mode === 'ai' ? (state.turn === settings.human ? 2 : 1) : 1;
    for (let k = 0; k < steps && history.length; k++) {
      const key = E.positionKey(state);
      positions[key]--;
      const h = history.pop();
      state = h.state;
    }
    lastMove = history.length ? history[history.length - 1].move : null;
    selected = -1; over = null;
    promoEl.classList.add('hidden');
    refresh();
    maybeAI();
  });
  $('flip').addEventListener('click', () => { flipped = !flipped; render(); });
  $('newGame').addEventListener('click', newGame);
  $('mode').addEventListener('change', () => {
    const ai = $('mode').value === 'ai';
    $('levelWrap').style.display = ai ? '' : 'none';
    $('colorWrap').style.display = ai ? '' : 'none';
  });

  newGame();
})();
