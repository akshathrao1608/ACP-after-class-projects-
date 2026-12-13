// Chess rules engine + simple alpha-beta computer opponent.
// Board: array of 64, index 0 = a8 (top-left), 63 = h1. White pieces uppercase, black lowercase.
window.ChessEngine = (() => {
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
  function evaluate(b) {
    let score = 0;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const t = typeOf(p), w = colorOf(p) === 'w', r = R(i), c = C(i);
      const centre = 7 - (Math.abs(3.5 - r) + Math.abs(3.5 - c)); // 0..6
      let v = VAL[t];
      if (t === 'N') v += centre * 6 - (r === (w ? 7 : 0) ? 10 : 0);
      else if (t === 'B') v += centre * 4;
      else if (t === 'Q') v += centre * 2;
      else if (t === 'P') { const adv = w ? 6 - r : r - 1; v += adv * adv * 2 + (c >= 2 && c <= 5 ? centre * 3 : 0); }
      else if (t === 'R') { if (r === (w ? 1 : 6)) v += 20; }
      else if (t === 'K') {
        const pieces = b.filter(x => x && 'QRBN'.includes(typeOf(x))).length;
        v += pieces > 6 ? (r === (w ? 7 : 0) && (c <= 2 || c >= 6) ? 30 : -centre * 4) : centre * 6;
      }
      score += w ? v : -v;
    }
    return score;
  }

  const MATE = 100000;
  function orderMoves(moves) {
    return moves.sort((a, b) => score(b) - score(a));
    function score(m) { return (m.capture ? 10 * VAL[typeOf(m.capture)] + 50 : 0) + (m.promo ? VAL[m.promo] : 0); }
  }

  function quiesce(s, alpha, beta, depth) {
    const stand = evaluate(s.b) * (s.turn === 'w' ? 1 : -1);
    if (depth === 0 || stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const caps = orderMoves(pseudoMoves(s).filter(m => m.capture || m.promo));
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
    const moves = legalMoves(s);
    if (!moves.length) return inCheck(s, s.turn) ? -MATE + ply : 0;
    if (s.half >= 100) return 0;
    if (depth === 0) return useQ ? quiesce(s, alpha, beta, 4) : evaluate(s.b) * (s.turn === 'w' ? 1 : -1);
    let best = -Infinity;
    for (const m of orderMoves(moves)) {
      const v = -negamax(makeMove(s, m), depth - 1, -beta, -alpha, ply + 1, useQ);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  // level: 1 easy, 2 medium, 3 hard
  function bestMove(s, level) {
    const depth = level === 1 ? 1 : level === 2 ? 2 : 3;
    const noise = level === 1 ? 120 : level === 2 ? 25 : 4;
    const moves = orderMoves(legalMoves(s));
    let best = null, bestScore = -Infinity;
    for (const m of moves) {
      const v = -negamax(makeMove(s, m), depth - 1, -Infinity, Infinity, 1, level === 3) + (Math.random() * 2 - 1) * noise;
      if (v > bestScore) { bestScore = v; best = m; }
    }
    return best;
  }

  return { newGame, legalMoves, makeMove, inCheck, toSAN, positionKey, insufficientMaterial, bestMove, colorOf, typeOf, sqName, R, C };
})();
