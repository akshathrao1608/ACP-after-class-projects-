// Chess rules engine + iterative-deepening alpha-beta computer opponent.
// Board: array of 64, index 0 = a8 (top-left), 63 = h1. White pieces uppercase, black lowercase.
// Written as a factory so the same code can also run inside a Web Worker.
function chessEngineFactory() {
  'use strict';
  const FILES = 'abcdefgh';
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const N_OFF = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const K_OFF = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };

  const R = i => i >> 3, C = i => i & 7;
  const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const colorOf = p => (p ? (p === p.toUpperCase() ? 'w' : 'b') : null);
  const typeOf = p => (p ? p.toUpperCase() : null);
  const sqName = i => FILES[C(i)] + (8 - R(i));
  const other = c => (c === 'w' ? 'b' : 'w');

  function parseBoard(f) {
    const b = [];
    for (const ch of f) {
      if (ch === '/') continue;
      if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) b.push(null);
      else b.push(ch);
    }
    return b;
  }
  function newGame() {
    return { b: parseBoard(START), turn: 'w', castle: { K: true, Q: true, k: true, q: true }, ep: -1, half: 0, full: 1 };
  }

  function attacked(b, sq, by) {
    const r = R(sq), c = C(sq);
    const pr = by === 'w' ? r + 1 : r - 1, pawn = by === 'w' ? 'P' : 'p';
    for (const dc of [-1, 1]) { const cc = c + dc; if (inB(pr, cc) && b[pr * 8 + cc] === pawn) return true; }
    const kn = by === 'w' ? 'N' : 'n';
    for (const [dr, dc] of N_OFF) { const rr = r + dr, cc = c + dc; if (inB(rr, cc) && b[rr * 8 + cc] === kn) return true; }
    const kg = by === 'w' ? 'K' : 'k';
    for (const [dr, dc] of K_OFF) { const rr = r + dr, cc = c + dc; if (inB(rr, cc) && b[rr * 8 + cc] === kg) return true; }
    const diag = by === 'w' ? 'BQ' : 'bq', orth = by === 'w' ? 'RQ' : 'rq';
    for (const [dirs, set] of [[DIAG, diag], [ORTH, orth]]) {
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (inB(rr, cc)) {
          const p = b[rr * 8 + cc];
          if (p) { if (set.includes(p)) return true; break; }
          rr += dr; cc += dc;
        }
      }
    }
    return false;
  }
  const kingSq = (b, col) => b.indexOf(col === 'w' ? 'K' : 'k');
  const inCheck = (s, col) => attacked(s.b, kingSq(s.b, col), other(col));

  function pseudoMoves(s) {
    const moves = [], b = s.b, me = s.turn, opp = other(me);
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p || colorOf(p) !== me) continue;
      const t = typeOf(p), r = R(i), c = C(i);
      if (t === 'P') {
        const dir = me === 'w' ? -1 : 1, start = me === 'w' ? 6 : 1, last = me === 'w' ? 0 : 7;
        const add = (to, extra) => {
          if (R(to) === last) for (const pr of ['Q', 'R', 'B', 'N']) moves.push(Object.assign({ from: i, to, promo: pr }, extra));
          else moves.push(Object.assign({ from: i, to }, extra));
        };
        if (inB(r + dir, c) && !b[(r + dir) * 8 + c]) {
          add((r + dir) * 8 + c, {});
          const f2 = (r + 2 * dir) * 8 + c;
          if (r === start && !b[f2]) moves.push({ from: i, to: f2, double: true });
        }
        for (const dc of [-1, 1]) {
          const rr = r + dir, cc = c + dc;
          if (!inB(rr, cc)) continue;
          const to = rr * 8 + cc;
          if (b[to] && colorOf(b[to]) === opp) add(to, { capture: b[to] });
          else if (to === s.ep) moves.push({ from: i, to, ep: true, capture: me === 'w' ? 'p' : 'P' });
        }
      } else if (t === 'N' || t === 'K') {
        for (const [dr, dc] of (t === 'N' ? N_OFF : K_OFF)) {
          const rr = r + dr, cc = c + dc;
          if (!inB(rr, cc)) continue;
          const to = rr * 8 + cc;
          if (!b[to]) moves.push({ from: i, to });
          else if (colorOf(b[to]) === opp) moves.push({ from: i, to, capture: b[to] });
        }
        if (t === 'K') {
          const home = me === 'w' ? 60 : 4, rook = me === 'w' ? 'R' : 'r';
          if (i === home && !attacked(b, home, opp)) {
            if (s.castle[me === 'w' ? 'K' : 'k'] && !b[home + 1] && !b[home + 2] && b[home + 3] === rook &&
                !attacked(b, home + 1, opp) && !attacked(b, home + 2, opp)) moves.push({ from: home, to: home + 2, castle: 'K' });
            if (s.castle[me === 'w' ? 'Q' : 'q'] && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === rook &&
                !attacked(b, home - 1, opp) && !attacked(b, home - 2, opp)) moves.push({ from: home, to: home - 2, castle: 'Q' });
          }
        }
      } else {
        const dirs = t === 'B' ? DIAG : t === 'R' ? ORTH : DIAG.concat(ORTH);
        for (const [dr, dc] of dirs) {
          let rr = r + dr, cc = c + dc;
          while (inB(rr, cc)) {
            const to = rr * 8 + cc;
            if (!b[to]) moves.push({ from: i, to });
            else { if (colorOf(b[to]) === opp) moves.push({ from: i, to, capture: b[to] }); break; }
            rr += dr; cc += dc;
          }
        }
      }
    }
    return moves;
  }

  function makeMove(s, m) {
    const b = s.b.slice(), p = b[m.from], me = s.turn;
    b[m.to] = m.promo ? (me === 'w' ? m.promo : m.promo.toLowerCase()) : p;
    b[m.from] = null;
    if (m.ep) b[m.to + (me === 'w' ? 8 : -8)] = null;
    if (m.castle === 'K') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = null; }
    if (m.castle === 'Q') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = null; }
    const castle = Object.assign({}, s.castle);
    if (typeOf(p) === 'K') { if (me === 'w') castle.K = castle.Q = false; else castle.k = castle.q = false; }
    for (const sq of [m.from, m.to]) {
      if (sq === 63) castle.K = false; if (sq === 56) castle.Q = false;
      if (sq === 7) castle.k = false; if (sq === 0) castle.q = false;
    }
    return {
      b, turn: other(me), castle,
      ep: m.double ? (m.from + m.to) / 2 : -1,
      half: typeOf(p) === 'P' || m.capture ? 0 : s.half + 1,
      full: s.full + (me === 'b' ? 1 : 0),
    };
  }

  function legalMoves(s) {
    return pseudoMoves(s).filter(m => !inCheck(makeMove(s, m), s.turn));
  }

  function positionKey(s) {
    const c = s.castle;
    return s.b.map(p => p || '.').join('') + s.turn + (c.K ? 'K' : '') + (c.Q ? 'Q' : '') + (c.k ? 'k' : '') + (c.q ? 'q' : '') + s.ep;
  }

  function insufficientMaterial(b) {
    const pieces = b.filter(p => p && typeOf(p) !== 'K');
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && 'NB'.includes(typeOf(pieces[0]))) return true;
    if (pieces.length === 2 && pieces.every(p => typeOf(p) === 'B')) {
      // Same-coloured bishops on both sides can't mate.
      const sqs = b.map((p, i) => (p && typeOf(p) === 'B' ? (R(i) + C(i)) % 2 : -1)).filter(x => x >= 0);
      return sqs[0] === sqs[1] && colorOf(pieces[0]) !== colorOf(pieces[1]);
    }
    return false;
  }

  function toSAN(s, m, legal) {
    let str;
    if (m.castle) str = m.castle === 'K' ? 'O-O' : 'O-O-O';
    else {
      const p = s.b[m.from], t = typeOf(p), dest = sqName(m.to);
      if (t === 'P') str = (m.capture ? FILES[C(m.from)] + 'x' : '') + dest + (m.promo ? '=' + m.promo : '');
      else {
        let dis = '';
        const others = legal.filter(o => o.to === m.to && o.from !== m.from && s.b[o.from] === p);
        if (others.length) {
          const sameFile = others.some(o => C(o.from) === C(m.from));
          const sameRank = others.some(o => R(o.from) === R(m.from));
          if (!sameFile) dis = FILES[C(m.from)];
          else if (!sameRank) dis = String(8 - R(m.from));
          else dis = sqName(m.from);
        }
        str = t + dis + (m.capture ? 'x' : '') + dest;
      }
    }
    const n = makeMove(s, m);
    if (inCheck(n, n.turn)) str += legalMoves(n).length ? '+' : '#';
    return str;
  }

  // ---------- Evaluation & search ----------
  // Piece-square tables (white's view, a8..h1). Black uses the mirrored square.
  const PST = {
    P: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    N: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    B: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    R: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    Q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    K: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
    KE: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
  };

  // Static evaluation in centipawns from white's point of view.
  function evaluate(b) {
    let score = 0, nonPawn = 0, queens = 0;
    for (let i = 0; i < 64; i++) { const p = b[i]; if (p && 'NBRQ'.includes(typeOf(p))) { nonPawn += VAL[typeOf(p)]; if (typeOf(p) === 'Q') queens++; } }
    const endgame = queens === 0 || nonPawn <= 2 * VAL.Q + 2 * VAL.N;
    let wb = 0, bb = 0;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const t = typeOf(p), w = colorOf(p) === 'w';
      const idx = w ? i : (7 - R(i)) * 8 + C(i);
      const table = t === 'K' ? (endgame ? PST.KE : PST.K) : PST[t];
      const v = VAL[t] + table[idx];
      if (t === 'B') { if (w) wb++; else bb++; }
      score += w ? v : -v;
    }
    if (wb >= 2) score += 30;
    if (bb >= 2) score -= 30;
    return score;
  }

  const MATE = 100000;
  function moveScore(m, pv, killers) {
    if (pv && m.from === pv.from && m.to === pv.to && m.promo === pv.promo) return 1e7;
    if (m.capture) return 1e6 + 10 * VAL[typeOf(m.capture)] - (m.attackerVal || 0);
    if (m.promo) return 9e5 + VAL[m.promo];
    if (killers && killers.some(k => k && k.from === m.from && k.to === m.to)) return 8e5;
    return 0;
  }
  function order(s, moves, pv, killers) {
    for (const m of moves) m.attackerVal = VAL[typeOf(s.b[m.from])] / 10;
    return moves.sort((a, b) => moveScore(b, pv, killers) - moveScore(a, pv, killers));
  }

  // Search with a node/time budget. Throws 'timeout' to unwind when time is up.
  function makeSearcher(deadline) {
    let nodes = 0;
    const killers = [];
    const check = () => { if ((++nodes & 1023) === 0 && performance.now() > deadline) throw 'timeout'; };

    function quiesce(s, alpha, beta, depth) {
      check();
      const stand = evaluate(s.b) * (s.turn === 'w' ? 1 : -1);
      if (stand >= beta) return stand;
      if (depth === 0) return stand;
      if (stand > alpha) alpha = stand;
      const caps = order(s, pseudoMoves(s).filter(m => m.capture || m.promo === 'Q'));
      for (const m of caps) {
        const n = makeMove(s, m);
        if (inCheck(n, s.turn)) continue;
        const v = -quiesce(n, -beta, -alpha, depth - 1);
        if (v >= beta) return v;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }

    function negamax(s, depth, alpha, beta, ply, useQ) {
      check();
      if (s.half >= 100) return 0;
      const checked = inCheck(s, s.turn);
      if (checked && ply < 12) depth++; // check extension
      if (depth <= 0) return useQ ? quiesce(s, alpha, beta, 6) : evaluate(s.b) * (s.turn === 'w' ? 1 : -1);
      const moves = legalMoves(s);
      if (!moves.length) return checked ? -MATE + ply : 0;
      let best = -Infinity;
      for (const m of order(s, moves, null, killers[ply])) {
        const v = -negamax(makeMove(s, m), depth - 1, -beta, -alpha, ply + 1, useQ);
        if (v > best) best = v;
        if (v > alpha) alpha = v;
        if (alpha >= beta) {
          if (!m.capture) { killers[ply] = killers[ply] || []; killers[ply].unshift(m); killers[ply].length = 2; }
          break;
        }
      }
      return best;
    }
    return { negamax, get nodes() { return nodes; } };
  }

  // Levels 1-5. Returns { move, score (from side to move), depth }.
  const LEVELS = {
    1: { depth: 1, time: 300, noise: 160, q: false },
    2: { depth: 2, time: 500, noise: 60, q: false },
    3: { depth: 3, time: 900, noise: 18, q: true },
    4: { depth: 4, time: 1600, noise: 6, q: true },
    5: { depth: 7, time: 2600, noise: 0, q: true },
  };
  // level: 1-5, or a config { depth, time, noise, q } (used by analysis and puzzle tools).
  function search(s, level) {
    const L = typeof level === 'object' ? level : (LEVELS[level] || LEVELS[3]);
    const deadline = performance.now() + L.time;
    const S = makeSearcher(deadline);
    const root = legalMoves(s);
    if (!root.length) return null;
    let best = root[0], bestScore = -Infinity, reached = 0, pv = null;
    let lastScores = null;
    for (let depth = 1; depth <= L.depth; depth++) {
      try {
        let iterBest = null, iterScore = -Infinity, alpha = -Infinity;
        const scores = new Map();
        for (const m of order(s, root.slice(), pv)) {
          const noise = L.noise ? (Math.random() * 2 - 1) * L.noise : 0;
          const bonus = L.style ? styleBonus(s, m, L.style) : 0;
          const v = -S.negamax(makeMove(s, m), depth - 1, -Infinity, -alpha + Math.abs(noise) + bonus + 1, 1, L.q) + noise + bonus;
          scores.set(m, v);
          if (v > iterScore) { iterScore = v; iterBest = m; }
          if (v > alpha) alpha = v;
        }
        best = iterBest; bestScore = iterScore; reached = depth; pv = iterBest; lastScores = scores;
        if (Math.abs(bestScore) > MATE - 100) break;
      } catch (e) {
        if (e !== 'timeout') throw e;
        break;
      }
    }
    // Weaker personalities sometimes play a clearly worse (but not suicidal) move.
    if (L.blunder && lastScores && Math.random() < L.blunder && Math.abs(bestScore) < MATE - 100) {
      const worse = [...lastScores].filter(([, v]) => v < bestScore - 60 && v > bestScore - (L.blunderSize || 350) && v > -MATE + 100);
      if (worse.length) { const [m, v] = worse[Math.floor(Math.random() * worse.length)]; best = m; bestScore = v; }
    }
    return { move: best, score: bestScore, depth: reached };
  }
  // Playing-style nudges at the root, in centipawns. style: { capture, check, push, queen, castle, king }
  function styleBonus(s, m, st) {
    let v = 0;
    const p = typeOf(s.b[m.from]);
    if (m.capture) v += st.capture || 0;
    if (m.castle) v += st.castle || 0;
    if (p === 'P') v += st.push || 0;
    if (p === 'Q' && s.full < 12) v += st.queen || 0;
    if (st.check && inCheck(makeMove(s, m), s.turn === 'w' ? 'b' : 'w')) v += st.check;
    if (st.king) {
      // Moving pieces towards the enemy king.
      const ek = s.b.findIndex(x => x === (s.turn === 'w' ? 'k' : 'K'));
      if (ek >= 0) { const d = q => Math.max(Math.abs((q >> 3) - (ek >> 3)), Math.abs((q & 7) - (ek & 7))); v += (d(m.from) - d(m.to)) * st.king; }
    }
    return v;
  }
  function bestMove(s, level) { const r = search(s, level); return r && r.move; }

  // Quick evaluation for the eval bar: shallow search, white's perspective.
  function quickEval(s) {
    const moves = legalMoves(s);
    if (!moves.length) return inCheck(s, s.turn) ? (s.turn === 'w' ? -MATE : MATE) : 0;
    const S = makeSearcher(performance.now() + 150);
    let v;
    try { v = S.negamax(s, 2, -Infinity, Infinity, 0, true); } catch (e) { v = evaluate(s.b) * (s.turn === 'w' ? 1 : -1); }
    return s.turn === 'w' ? v : -v;
  }

  // FEN helpers for puzzles and sharing positions.
  function fromFEN(fen) {
    const [pos, turn, cas = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
    return { b: parseBoard(pos), turn, castle: { K: cas.includes('K'), Q: cas.includes('Q'), k: cas.includes('k'), q: cas.includes('q') },
      ep: ep === '-' ? -1 : (8 - +ep[1]) * 8 + FILES.indexOf(ep[0]), half: +half, full: +full };
  }
  function toFEN(s) {
    let out = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let c = 0; c < 8; c++) { const p = s.b[r * 8 + c]; if (!p) empty++; else { if (empty) out += empty; empty = 0; out += p; } }
      if (empty) out += empty;
      if (r < 7) out += '/';
    }
    const cas = ['K', 'Q', 'k', 'q'].filter(k => s.castle[k]).join('') || '-';
    return `${out} ${s.turn} ${cas} ${s.ep >= 0 ? sqName(s.ep) : '-'} ${s.half} ${s.full}`;
  }
  // Fixed-budget analysis without randomness. Score is from white's point of view.
  function analyse(s, ms, maxDepth = 6) {
    const moves = legalMoves(s);
    if (!moves.length) return { move: null, score: inCheck(s, s.turn) ? (s.turn === 'w' ? -MATE : MATE) : 0, depth: 0 };
    const r = search(s, { depth: maxDepth, time: ms, noise: 0, q: true });
    return { move: r.move, score: s.turn === 'w' ? r.score : -r.score, depth: r.depth };
  }

  return { fromFEN, toFEN, analyse, newGame, legalMoves, makeMove, inCheck, toSAN, positionKey, insufficientMaterial, bestMove, search, quickEval, evaluate, MATE, colorOf, typeOf, sqName, R, C };
}
window.ChessEngine = chessEngineFactory();

