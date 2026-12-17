// Prism Break rules with no page code: field, swept collision, paddle bounce, levels, bosses, level codes.
// Tested in tests/prismbreak.test.js.
(function (root) {
  'use strict';
  const FW = 520, FH = 640, COLS = 13, ROWS = 10, BW = 40, BH = 20, TOP = 64;
  const PADDLE_Y = 596, PADDLE_H = 12, BALL_R = 7;
  const MIN_VERTICAL = 0.34;   // |vy| / speed never drops below this (about 20 degrees off horizontal)
  const MAX_BOUNCE = 62 * Math.PI / 180;

  // ---------- bricks ----------
  // . empty  1-4 crystal (1 hit)  5 thick crystal (2)  A armoured (3)  X explosive  R regenerating (2, heals)
  // M moving  P portal (pairs, in reading order)  # indestructible
  const KINDS = {
    1: { hp: 1, pts: 50 }, 2: { hp: 1, pts: 50 }, 3: { hp: 1, pts: 50 }, 4: { hp: 1, pts: 50 }, 5: { hp: 2, pts: 80 },
    A: { hp: 3, pts: 120 }, X: { hp: 1, pts: 70 }, R: { hp: 2, pts: 100 }, M: { hp: 1, pts: 90 },
    P: { hp: Infinity, pts: 0 }, '#': { hp: Infinity, pts: 0 },
  };
  const PALETTE = ['.', '1', '2', '3', '4', '5', 'A', 'X', 'R', 'M', 'P', '#'];

  // ---------- 40 levels in 4 worlds; every tenth is a boss ----------
  const WORLDS = [
    { name: 'Quartz Shelf', hue: 195 }, { name: 'Amethyst Deep', hue: 280 }, { name: 'Emerald Vault', hue: 140 }, { name: 'Diamond Core', hue: 50 },
  ];
  const L = (name, ...rows) => ({ name, rows });
  const B = (name, boss) => ({ name, boss });
  const LEVELS = [
    L('First Light', '.............', '..111111111..', '..222222222..', '..333333333..', '..444444444..'),
    L('Facets', '1.2.3.4.3.2.1', '.1.2.3.3.2.1.', '1.2.3.4.3.2.1', '.1.2.3.3.2.1.'),
    L('Twin Spires', '..55.....55..', '..11.....11..', '..22.....22..', '..33.....33..', '..44.....44..', '4444444444444'),
    L('Fuse Line', '1111111111111', '2222222222222', '..X.......X..', '3333333333333', '4444444444444'),
    L('Hourglass', '5555555555555', '.44444444444.', '..333333333..', '...2222222...', '....11111....', '...2222222...', '..333333333..'),
    L('Ember Rows', 'X1X1X1X1X1X1X', '2222222222222', '3X3X3X3X3X3X3', '4444444444444'),
    L('Chevron', '1...........1', '21.........12', '321.......123', '4321.....1234', '54321...12345', '.54321.12345.'),
    L('Crown', '5.5.5.5.5.5.5', '5555555555555', '4444444444444', '3333X333X3333', '2222222222222'),
    L('Lattice', '5.5.5.5.5.5.5', '.X.X.X.X.X.X.', '5.5.5.5.5.5.5', '.4.4.4.4.4.4.', '3.3.3.3.3.3.3', '.2.2.2.2.2.2.'),
    B('The Geode', { hp: 28, w: 120, h: 56, move: 'sway', speed: 70, shields: 0, shardEvery: 2.6, pattern: 'rain' }),
    L('Plated', 'AAAAAAAAAAAAA', '1111111111111', '2222222222222', '3333333333333'),
    L('Drift', 'M....M....M..', '1111111111111', '..M.....M....', '2222222222222'),
    L('Mending', 'RRRRRRRRRRRRR', '3333333333333', '..RRRRRRRRR..', '4444444444444'),
    L('Shield Wall', '..AAAAAAAAA..', '..A5555555A..', '..A5XXXXX5A..', '..A5555555A..', '..AAAAAAAAA..'),
    L('Conveyor', 'MMM...MMM....', '5555555555555', '....MMM...MMM', '4444444444444', 'MMM...MMM....'),
    L('Scales', 'A.A.A.A.A.A.A', '1R1R1R1R1R1R1', 'A.A.A.A.A.A.A', '2R2R2R2R2R2R2'),
    L('Amethyst Arch', '.....AAA.....', '...AA555AA...', '..A5544455A..', '.A554...455A.', '.A54.....45A.', '.A5.......5A.'),
    L('Pendulum', 'M...........M', '..AAAAAAAAA..', '..RRRRRRRRR..', 'M...........M', '..555555555..'),
    L('Vault', '#AAAAAAAAAAA#', '#R5555555555#', '#5XXXXXXXXX5#', '#5555555555R#', '#AAAAAA.AAAA#'),
    B('Prism Warden', { hp: 34, w: 96, h: 48, move: 'figure8', speed: 0.55, shields: 6, shardEvery: 2.2, pattern: 'aimed' }),
    L('Gateway', 'P...........P', '1111111111111', '2222222222222', '#####...#####', '3333333333333'),
    L('Labyrinth', '5555555555555', '#.#.#.#.#.#.#', '4444444444444', '.#.#.#.#.#.#.', '3333333333333'),
    L('Two Rooms', '5555555555555', '5555555555555', '#####P#P#####', '3333333333333', '4444444444444'),
    L('Emerald Cross', '......#......', '..5555#5555..', '..4444#4444..', '###...#...###', '..3333#3333..', '......#......'),
    L('Funnel', '#...........#', '#55555555555#', '.#444444444#.', '..#3333333#..', '...#22222#...', '....#111#....'),
    L('Warp Grid', 'P.....5.....P', '..55555555...', '..4X4X4X4X4..', 'P....###....P', '3333333333333'),
    L('Sealed Core', '..#########..', '..#AAAAAAA#..', '..#AXXXXXA#..', '..#AAAAAAA#..', '..####P####..', 'P............', '2222222222222'),
    L('Stepping', '5.#.5.#.5.#.5', '.4.#.4.#.4.#.', '3.#.3.#.3.#.3', '.2.#.2.#.2.#.', '1.#.1.#.1.#.1'),
    L('Mirror Hall', '#55#55#55#55#', '#44#44#44#44#', 'P...........P', '.33.33.33.33.', '.2.2.2.2.2.2.'),
    B('The Splitter', { hp: 40, w: 110, h: 50, move: 'dash', speed: 160, shields: 4, shardEvery: 1.9, pattern: 'spread' }),
    L('Brilliant', '5555555555555', 'AAAAAAAAAAAAA', 'XRXRXRXRXRXRX', '5555555555555', 'MMM..MMM..MMM'),
    L('Shards', 'A.A.A.A.A.A.A', '.5.5.5.5.5.5.', 'X.X.X.X.X.X.X', '.R.R.R.R.R.R.', 'A.A.A.A.A.A.A'),
    L('Prism Gate', 'P#AAAAAAAAA#P', '.#555555555#.', '.#5XXXXXXX5#.', '.#555555555#.', '.##.......##.'),
    L('Spiral', 'AAAAAAAAAAAA.', '............A', '.5555555555.A', '.5.......R5.A', '.5.XXXXX.R5.A', '.5.......R5.A', '.5555555555.A', '............A'),
    L('Dual Hearts', '.55.55.55.55.', '5XX5XX5XX5XX5', '.5R5.5R5.5R5.', '..5...5...5..', 'MMMMM...MMMMM'),
    L('Last Light', '#AAAAAAAAAAA#', '#XRXRXRXRXRX#', '#55555555555#', '#MMMM...MMMM#', '#P.........P#', '4444444444444'),
    L('Cascade', '5555555555555', '.AAAAAAAAAAA.', '..XXXXXXXXX..', '...RRRRRRR...', '....MMMMM....'),
    L('Fortress', '#############', '#A5A5A5A5A5A#', '#5X5X5X5X5X5#', '#A5A5A5A5A5A#', 'P###.....###P', '..R.R.R.R.R..'),
    L('Event Horizon', 'AXAXAXAXAXAXA', 'R5R5R5R5R5R5R', 'MMMM.....MMMM', '5A5A5A5A5A5A5', 'P...........P', 'X5X5X5X5X5X5X'),
    B('Heart of Light', { hp: 52, w: 100, h: 60, move: 'orbit', speed: 0.7, shields: 8, shardEvery: 1.5, pattern: 'mixed' }),
  ];

  /** Turn level rows into bricks. Portals pair up in reading order. */
  function parseLevel(rows) {
    const bricks = [];
    let portalWait = null;
    rows.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === '.' || !KINDS[ch]) return;
      const b = { kind: ch, x: c * BW, y: TOP + r * BH, w: BW, h: BH, hp: KINDS[ch].hp, maxHp: KINDS[ch].hp, healAt: 0, id: bricks.length };
      if (ch === 'M') { b.vx = (c % 2 ? -1 : 1) * 60; }
      if (ch === 'P') { if (portalWait) { b.pair = portalWait.id; portalWait.pair = b.id; portalWait = null; } else portalWait = b; }
      bricks.push(b);
    }));
    if (portalWait) portalWait.kind = '#';   // an unpaired portal is just a solid block
    return bricks;
  }
  const breakable = b => b.kind !== '#' && b.kind !== 'P';

  // ---------- level codes for the editor ----------
  function encodeLevel(rows, name = 'Custom') {
    const text = `${name.replace(/[|/]/g, ' ').slice(0, 24)}|${rows.map(r => r.replace(/\.+$/, '')).join('/')}`;
    const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(text))) : Buffer.from(text, 'utf8').toString('base64');
    return 'PB1-' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeLevel(code) {
    const m = /^PB1-([A-Za-z0-9_-]+)$/.exec(String(code).trim());
    if (!m) throw new Error('Not a Prism Break level code.');
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const text = typeof atob === 'function' ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, 'base64').toString('utf8');
    const [name, body] = text.split('|');
    if (body === undefined) throw new Error('Level code is damaged.');
    const rows = body.split('/').slice(0, ROWS).map(r => (r + '.'.repeat(COLS)).slice(0, COLS).replace(/[^.12345AXRMP#]/g, '.'));
    while (rows.length < ROWS) rows.push('.'.repeat(COLS));
    if (!parseLevel(rows).some(breakable)) throw new Error('That level has nothing to break.');
    return { name: name || 'Custom', rows };
  }

  // ---------- swept collision ----------
  /** Time of impact of a moving circle (centre p, velocity v, radius r) against a rectangle,
   *  as the fraction t in [0, 1] of this move, with the surface normal. Uses the rectangle grown by r
   *  (corners treated as square, which is fine at these sizes). Null when there is no hit. */
  function sweepRect(px, py, vx, vy, r, rect) {
    const x0 = rect.x - r, x1 = rect.x + rect.w + r, y0 = rect.y - r, y1 = rect.y + rect.h + r;
    let tmin = -Infinity, tmax = Infinity, nx = 0, ny = 0;
    if (vx === 0) { if (px <= x0 || px >= x1) return null; }
    else {
      let t1 = (x0 - px) / vx, t2 = (x1 - px) / vx, n = -1;
      if (t1 > t2) { [t1, t2] = [t2, t1]; n = 1; }
      if (t1 > tmin) { tmin = t1; nx = n; ny = 0; }
      tmax = Math.min(tmax, t2);
    }
    if (vy === 0) { if (py <= y0 || py >= y1) return null; }
    else {
      let t1 = (y0 - py) / vy, t2 = (y1 - py) / vy, n = -1;
      if (t1 > t2) { [t1, t2] = [t2, t1]; n = 1; }
      if (t1 > tmin) { tmin = t1; nx = 0; ny = n; }
      tmax = Math.min(tmax, t2);
    }
    if (tmin > tmax || tmin > 1 || tmax < 0) return null;
    if (tmin < 0) {
      // already overlapping (e.g. a brick moved into the ball): push out along the shallowest axis
      const dl = px - x0, dr = x1 - px, dt = py - y0, db = y1 - py, m = Math.min(dl, dr, dt, db);
      return { t: 0, nx: m === dl ? -1 : m === dr ? 1 : 0, ny: m === dt ? -1 : m === db ? 1 : 0, inside: true };
    }
    return { t: tmin, nx, ny };
  }

  /** Move a ball through `dt` seconds of travel, bouncing off every solid in time order.
   *  `solids` is a list of rects with an optional `onHit(ball, hit)` that returns 'pass' to let the
   *  ball through (pierce, portals). Never skips a solid however fast the ball goes. */
  function moveBall(ball, dt, solids) {
    let remaining = 1, guard = 0;
    const hits = [];
    while (remaining > 1e-6 && guard++ < 12) {
      const vx = ball.vx * dt * remaining, vy = ball.vy * dt * remaining;
      let best = null;
      for (const s of solids) {
        if (s.ignore && s.ignore(ball)) continue;
        const h = sweepRect(ball.x, ball.y, vx, vy, ball.r, s);
        if (!h) continue;
        // moving away from a surface we're touching: not a hit
        if (h.nx * vx + h.ny * vy >= 0 && !h.inside) continue;
        if (h.inside && (h.nx * ball.vx + h.ny * ball.vy) > 0) continue;
        if (!best || h.t < best.h.t) best = { s, h };
      }
      if (!best) { ball.x += vx; ball.y += vy; break; }
      const { s, h } = best;
      ball.x += vx * h.t; ball.y += vy * h.t;
      remaining *= (1 - h.t);
      const res = s.onHit ? s.onHit(ball, h) : null;
      hits.push({ solid: s, nx: h.nx, ny: h.ny, res });
      if (res === 'pass') continue;   // the solid is gone (pierce); its ignore() now skips it
      if (res === 'teleported') continue;
      if (h.inside) { ball.x += h.nx * 1.5; ball.y += h.ny * 1.5; }
      if (h.nx) ball.vx = Math.abs(ball.vx) * h.nx;
      if (h.ny) ball.vy = Math.abs(ball.vy) * h.ny;
      ball.x += h.nx * 0.01; ball.y += h.ny * 0.01;
    }
    return hits;
  }

  /** Paddle bounce: the further from centre the ball lands, the steeper the angle (up to 62 degrees). */
  function paddleBounce(ball, paddleX, paddleW, speed) {
    const off = Math.max(-1, Math.min(1, (ball.x - paddleX) / (paddleW / 2)));
    const a = off * MAX_BOUNCE;
    ball.vx = Math.sin(a) * speed; ball.vy = -Math.cos(a) * speed;
    enforceVertical(ball);
  }
  /** Keep the ball from travelling too flat, so it can never loop sideways forever. */
  function enforceVertical(ball) {
    const sp = Math.hypot(ball.vx, ball.vy) || 1;
    if (Math.abs(ball.vy) / sp < MIN_VERTICAL) {
      const vy = MIN_VERTICAL * sp * (ball.vy < 0 ? -1 : 1) || -MIN_VERTICAL * sp;
      const vx = Math.sqrt(Math.max(0, sp * sp - vy * vy)) * (ball.vx < 0 ? -1 : 1);
      ball.vx = vx; ball.vy = vy;
    }
  }
  function setSpeed(ball, speed) { const sp = Math.hypot(ball.vx, ball.vy) || 1; ball.vx *= speed / sp; ball.vy *= speed / sp; }

  /** Bricks hit by an explosion at brick b: its eight neighbours (explosives chain). */
  function blastArea(bricks, b) {
    return bricks.filter(o => o !== b && o.hp > 0 && Math.abs(o.x - b.x) <= BW + 1 && Math.abs(o.y - b.y) <= BH + 1);
  }

  /** Heat: unbroken chains of brick breaks between paddle touches. Score multiplier and speed bonus. */
  const heatMult = heat => 1 + Math.min(heat, 30) / 10;          // up to x4
  const heatSpeed = heat => 1 + Math.min(heat, 30) / 120;        // up to +25% ball speed

  const PERKS = [
    { id: 'wide', name: 'Broad Deflector', text: 'Paddle 15% wider for good.' },
    { id: 'life', name: 'Spare Core', text: 'One extra life now.' },
    { id: 'long', name: 'Lasting Charge', text: 'Power-ups last 40% longer.' },
    { id: 'heat', name: 'Banked Heat', text: 'The first empty paddle return keeps your heat.' },
    { id: 'luck', name: 'Lucky Facets', text: 'Power-ups drop 50% more often.' },
    { id: 'steady', name: 'Steady Hand', text: 'Ball 8% slower.' },
    { id: 'net', name: 'Standing Net', text: 'Start every level with a safety net.' },
    { id: 'catch', name: 'Deep Charge', text: 'Charged releases hit twice as hard.' },
  ];

  const api = { FW, FH, COLS, ROWS, BW, BH, TOP, PADDLE_Y, PADDLE_H, BALL_R, MIN_VERTICAL, KINDS, PALETTE, WORLDS, LEVELS, PERKS, parseLevel, breakable, encodeLevel, decodeLevel, sweepRect, moveBall, paddleBounce, enforceVertical, setSpeed, blastArea, heatMult, heatSpeed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PrismLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
