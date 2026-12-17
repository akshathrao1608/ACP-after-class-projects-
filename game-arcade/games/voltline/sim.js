// Voltline shared simulation: runs on the authoritative server (Node or in-page) and, for the local
// player's movement only, on the client for prediction. No DOM, no three.js. Units: metres, seconds.
(function (root) {
  'use strict';
  const TICK_RATE = 60, DT = 1 / TICK_RATE;
  const C = {
    GROUND_SPEED: 7, GROUND_ACCEL: 70, FRICTION: 14, OVERSPEED_DECAY: 9, TURN_BLEND: 6,
    AIR_ACCEL: 40, AIR_WISH_CAP: 1.0, SOFT_CAP: 14, SOFT_DRAG: 3,
    GRAVITY: 20, JUMP_V: 7.2, COYOTE: 0.1, BUFFER: 0.1,
    SLIDE_TIME: 0.7, SLIDE_MIN_SPEED: 4, SLIDE_BOOST: 10, SLIDE_DECEL: 4, SLIDE_COOLDOWN: 0.4, CROUCH_SPEED: 3.5,
    WALLKICK_V: 6.5, WALLKICK_PUSH: 5, WALL_DIST: 0.35,
    RADIUS: 0.4, HEIGHT: 1.8, LOW_HEIGHT: 1.0, EYE: 1.6, LOW_EYE: 0.85, STEP: 0.55,
    HEAD_R: 0.24, BODY_TOP: 1.42,
    MAX_HP: 100, RESPAWN: 3, SPAWN_PROTECT: 5, HEADSHOT: 1.5, LAGCOMP_MAX_TICKS: 9, MATCH_TIME: 240, MAX_PLAYERS: 8,
    PAD_COOLDOWN: 0.4, KILL_CREDIT: 5,
  };
  const CLASSES = {
    runner: { name: 'Runner', color: '#3fd2ff', weapon: { name: 'Burst SMG', kind: 'burst', dmg: 14, burst: 3, gap: 0.07, cooldown: 0.36, spread: 0.014, range: 70, falloff: [18, 40, 0.6] }, ability: { name: 'Air dash', cd: 6 } },
    lancer: { name: 'Lancer', color: '#b48cff', weapon: { name: 'Rail rifle', kind: 'charge', min: 40, max: 95, charge: 0.8, cooldown: 0.7, spread: 0, range: 150 }, ability: { name: 'Grapple', cd: 10, range: 32 } },
    breaker: { name: 'Breaker', color: '#ff7a45', weapon: { name: 'Shotgun', kind: 'pellets', pellets: 10, dmg: 10, cooldown: 0.8, spread: 0.07, range: 40, falloff: [8, 24, 0.35] }, ability: { name: 'Ground slam', cd: 8, radius: 4.5, dmg: 55 } },
    warden: { name: 'Warden', color: '#5de08a', weapon: { name: 'Assault rifle', kind: 'auto', dmg: 10, cooldown: 0.1, spread: 0.011, range: 90, falloff: [25, 60, 0.7] }, ability: { name: 'Shield', cd: 14, hp: 250, life: 8 } },
    sparker: { name: 'Sparker', color: '#ffd23f', weapon: { name: 'Arc launcher', kind: 'grenade', dmg: 80, radius: 3.8, speed: 28, cooldown: 0.75, self: 0.4 }, ability: { name: 'Jump pad', cd: 12, life: 10 } },
    ghost: { name: 'Ghost', color: '#e6e9f2', weapon: { name: 'Marksman pistol', kind: 'semi', dmg: 30, cooldown: 0.42, spread: 0.002, range: 150 }, ability: { name: 'Cloak', cd: 15, time: 3 } },
  };
  const CLASS_IDS = Object.keys(CLASSES);
  const MODES = {
    ffa: { name: 'Free-for-all', teams: false }, tdm: { name: 'Team deathmatch', teams: true },
    cp: { name: 'Control point', teams: true }, course: { name: 'Movement course', teams: false },
  };
  const DIFFICULTY = {   // reaction delay (s), aim error (rad), turn speed (rad/s), fire when within (rad)
    easy: { react: 0.55, aimErr: 0.09, turn: 5, fireAngle: 0.2, sight: 30, headChance: 0 },
    normal: { react: 0.3, aimErr: 0.05, turn: 9, fireAngle: 0.12, sight: 40, headChance: 0.25 },
    hard: { react: 0.18, aimErr: 0.028, turn: 14, fireAngle: 0.08, sight: 50, headChance: 0.4 },
  };
  const SCORE = { kill: 100, head: 25, longShot: 50, longShotDist: 30, airborne: 40, streak: { 3: 50, 5: 100, 8: 150 }, cpPerSecond: 10 };
  const STREAK_NAMES = { 3: 'Surge', 5: 'Overload', 8: 'Blackout' };

  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

  // ---------- maps ----------
  const Bx = (x0, y0, z0, x1, y1, z1, k = 'solid') => ({ min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)], k });

  /** Three-lane arena: a high left lane, an exposed middle lane with gaps, a covered right lane, over a void. */
  function arena(o) {
    const boxes = [], pads = [], nodes = [], links = [];
    const node = (x, y, z, route) => { nodes.push({ x, y, z, route }); return nodes.length - 1; };
    const link = (a, b, jump = false) => links.push([a, b, jump ? 1 : 0]);
    const HY = o.highY, n = Math.round((HY - 1) / 0.5), stepEnd = 34 - n;
    const half = o.beamHalf, [gIn, gOut] = o.midGap, roof = o.roofHalf;
    for (const s of [-1, 1]) {
      boxes.push(Bx(-13, 0, s * 24, 19, 1, s * 36, 'floor'));
      boxes.push(Bx(-18, 0, s * 34, -13, 1, s * 36, 'floor'));
      boxes.push(Bx(-18.6, 1, s * 36, 19.6, 8, s * 36.6, 'wall'));
      boxes.push(Bx(19, 1, s * 24, 19.6, 8, s * 36, 'wall'));
      boxes.push(Bx(-18.6, 1, s * 24, -18, 8, s * 36, 'wall'));
      for (let i = 0; i < n; i++) boxes.push(Bx(-18, 0, s * (33 - i), -13, 1 + 0.5 * (i + 1), s * (34 - i), 'step'));
      boxes.push(Bx(-18, HY - 1, s * half, -13, HY, s * (stepEnd + 1), 'plat'));
      if (o.kickWalls) boxes.push(Bx(-18.6, HY, s * (half + 1), -18, HY + 4, s * (stepEnd - 2), 'wall'));
      boxes.push(Bx(-2.5, 0, s * gOut, 2.5, 1, s * 24, 'floor'));
      boxes.push(Bx(-1, 1, s * 15, 1, 2.3, s * 16, 'cover'));
      boxes.push(Bx(-1.5, 1, s * 20.5, -0.5, 2.3, s * 21.5, 'cover'));
      boxes.push(Bx(-4, 1, s * 26, 4, 3.4, s * 26.8, 'cover'));     // screens the middle exit from the far base
      pads.push({ x: 18, y: 1, z: s * (roof + 3), vx: 0, vy: 14.5, vz: -s * 4.5, r: 0.9, map: true });
    }
    boxes.push(Bx(-5, 0, -gIn, 5, 1, gIn, 'floor'));
    // crossing on the high lane
    if (o.crossing === 'beam') boxes.push(Bx(-16.5, HY - 1, -half, -14.5, HY, half, 'plat'));
    else for (let z = -half + 1.5; z <= half - 1.5 + 1e-6; z += 3) boxes.push(Bx(-16.3, HY - 1, z - 0.8, -14.7, HY, z + 0.8, 'plat'));
    // covered lane
    boxes.push(Bx(13, 0, -24, 19, 1, 24, 'floor'));
    boxes.push(Bx(12.6, 4.5, -roof, 19.6, 5, roof, 'roof'));
    boxes.push(Bx(19, 1, -24, 19.6, 4.5, 24, 'wall'));
    for (const [a, b] of [[-roof, -13], [-10, -1.5], [1.5, 10], [13, roof]]) boxes.push(Bx(12.6, 1, a, 13, 4.5, b, 'wall'));
    boxes.push(Bx(15, 1, -7, 17, 2.2, -5, 'cover'));
    boxes.push(Bx(15, 1, 5, 17, 2.2, 7, 'cover'));
    // centre links
    boxes.push(Bx(5, 0, -1.5, 13, 1, 1.5, 'floor'));
    if (o.tower) { boxes.push(Bx(-2, 1, -2, 2, o.tower, 2, 'tower')); pads.push({ x: 0, y: 1, z: -3.4, vx: 0, vy: 17, vz: 2.2, r: 1, map: true }); pads.push({ x: 0, y: 1, z: 3.4, vx: 0, vy: 17, vz: -2.2, r: 1, map: true }); }
    if (!o.tower && !o.reactor) boxes.push(Bx(-2, 1, -1.2, 2, 3.4, 1.2, 'cover'));
    if (o.reactor) {
      boxes.push(Bx(-1.8, 1, -1.8, 1.8, 9, 1.8, 'reactor'));
      const steps = Math.round((HY - 1) / 0.5);
      for (let i = 0; i < steps; i++) boxes.push(Bx(-5 - i, 0, -1.5, -6 - i, 1 + 0.5 * (i + 1), 1.5, 'step'));
      boxes.push(Bx(-5 - steps, HY - 1, -1.5, -13, HY, 1.5, 'plat'));
    }
    for (const lg of o.ledges || []) boxes.push(Bx(...lg, 'plat'));
    // way points for bots: A base, three routes, B base
    const A = [node(3, 1, -30, 'A'), node(-11, 1, -30, 'A'), node(16, 1, -30, 'A')];
    const Bn = [node(3, 1, 30, 'B'), node(-11, 1, 30, 'B'), node(16, 1, 30, 'B')];
    link(A[0], A[1]); link(A[0], A[2]); link(Bn[0], Bn[1]); link(Bn[0], Bn[2]);
    // left (high)
    const L = [node(-11, 1, -35, 'A'), node(-15.5, 1, -35, 'L'), node(-15.5, HY, -(stepEnd + 0.5), 'L'), node(-15.5, HY, -(half + 2), 'L')];
    const LB = [node(-11, 1, 35, 'B'), node(-15.5, 1, 35, 'L'), node(-15.5, HY, stepEnd + 0.5, 'L'), node(-15.5, HY, half + 2, 'L')];
    link(A[1], L[0]); link(Bn[1], LB[0]);
    for (let i = 0; i < 3; i++) { link(L[i], L[i + 1]); link(LB[i], LB[i + 1]); }
    L[2] = L[3]; LB[2] = LB[3];
    let prev = L[2];
    if (o.crossing === 'beam') { const m = node(-15.5, HY, 0, 'L'); link(prev, m); prev = m; }
    else for (let z = -half + 1.5; z <= half - 1.5 + 1e-6; z += 3) { const m = node(-15.5, HY, z, 'L'); link(prev, m, true); prev = m; }
    link(prev, LB[2], o.crossing !== 'beam');
    // middle (exposed)
    const M = [node(0, 1, -16, 'M'), node(0, 1, -(gOut + 0.6), 'M'), node(0, 1, 0, 'M'), node(0, 1, gOut + 0.6, 'M'), node(0, 1, 16, 'M')];
    const Min = [node(0, 1, -(gIn - 0.6), 'M'), node(0, 1, gIn - 0.6, 'M')];
    link(A[0], M[0]); link(M[0], M[1]); link(M[1], Min[0], true); link(Min[0], M[2]); link(M[2], Min[1]); link(Min[1], M[3], true); link(M[3], M[4]); link(M[4], Bn[0]);
    // right (covered)
    const R = [node(16, 1, -22, 'R'), node(16, 1, -11.5, 'R'), node(16, 1, 0, 'R'), node(16, 1, 11.5, 'R'), node(16, 1, 22, 'R')];
    link(A[2], R[0]); for (let i = 0; i < 4; i++) link(R[i], R[i + 1]); link(R[4], Bn[2]);
    // cross link centre <-> covered lane
    const X = node(9, 1, 0, 'X'); link(M[2], X); link(X, R[2]);
    const spawns = [[], []];
    for (const [x, z] of [[-8, -32], [-2, -32], [4, -32], [10, -32], [-5, -28], [1, -28], [7, -28], [15, -31]]) { spawns[0].push({ x, y: 1, z, yaw: Math.PI }); spawns[1].push({ x, y: 1, z: -z, yaw: 0 }); }
    const cps = [{ x: 0, y: 1, z: 0 }, { x: 16, y: 1, z: 0 }, { x: -15.5, y: HY, z: o.crossing === 'beam' ? 0 : -half + 1.5 + 3 * Math.floor((half - 1.5) / 3) }];
    let map = { id: o.id, name: o.name, theme: o.theme, boxes, pads, nodes, links, spawns, cps, killY: -8, hazardY: -6 };
    if (o.mirror) map = mirrorX(map);
    return map;
  }
  function mirrorX(m) {
    const fx = b => ({ min: [-b.max[0], b.min[1], b.min[2]], max: [-b.min[0], b.max[1], b.max[2]], k: b.k });
    return { ...m, boxes: m.boxes.map(fx), pads: m.pads.map(p => ({ ...p, x: -p.x, vx: -p.vx })), nodes: m.nodes.map(n => ({ ...n, x: -n.x })),
      spawns: m.spawns.map(t => t.map(s => ({ ...s, x: -s.x }))), cps: m.cps.map(c => ({ ...c, x: -c.x })) };
  }
  /** The movement course: slide tunnel, slide-jump gap, wall-kick ledge, drop gap, pad climb. */
  function course() {
    const boxes = [], k = 'floor';
    const wallsTo = 96;
    boxes.push(Bx(-3.6, 1, -2, -3, 9, wallsTo, 'wall'), Bx(3, 1, -2, 3.6, 9, wallsTo, 'wall'), Bx(-3.6, 0, -2.6, 3.6, 9, -2, 'wall'));
    boxes.push(Bx(-3, 0, -2, 3, 1, 22, k));                     // start + tunnel floor
    boxes.push(Bx(-3, 2.25, 11, 3, 4, 15, 'roof'));              // tunnel: slide or crouch under
    boxes.push(Bx(-3, 0, 28.5, 3, 1, 44, k));                   // after a 6.5 m gap: slide-jump
    boxes.push(Bx(-3, 0, 44, 3, 3, 54, 'step'));                // 2 m ledge: wall kick off a side wall
    boxes.push(Bx(-3, 0, 60.5, 3, 1, 72, k));                   // 6.5 m drop gap: slide-jump off the ledge
    boxes.push(Bx(-3, 0, 76, 3, 6, 92, 'plat'));                // finish platform, reached by the pad
    boxes.push(Bx(-3.6, 6, 92, 3.6, 9, 92.6, 'wall'));
    const pads = [{ x: 0, y: 1, z: 70, vx: 0, vy: 15.5, vz: 7, r: 2.2, map: true }];
    const checkpoints = [
      { name: 'Start', min: [-3, 1, -2], max: [3, 4, 5], spawn: { x: 0, y: 1, z: 1, yaw: Math.PI } },
      { name: 'Tunnel', min: [-3, 1, 9], max: [3, 4, 11], spawn: { x: 0, y: 1, z: 8, yaw: Math.PI } },
      { name: 'Ledge', min: [-3, 1, 30], max: [3, 4, 32], spawn: { x: 0, y: 1, z: 31, yaw: Math.PI } },
      { name: 'Drop', min: [-3, 3, 45], max: [3, 6, 47], spawn: { x: 0, y: 3, z: 46, yaw: Math.PI } },
      { name: 'Climb', min: [-3, 1, 63], max: [3, 4, 65], spawn: { x: 0, y: 1, z: 64, yaw: Math.PI } },
      { name: 'Finish', min: [-3, 6, 80], max: [3, 9, 84], spawn: { x: 0, y: 6, z: 82, yaw: Math.PI } },
    ];
    const signs = [{ z: 10, text: 'Slide under (Shift)' }, { z: 21, text: 'Slide, then jump' }, { z: 42, text: 'Jump at a side wall, then jump again' }, { z: 53, text: 'Slide-jump off the edge' }, { z: 69, text: 'Jump pad' }];
    return { id: 'course', name: 'Proving Course', theme: { sky: '#0d1630', fog: '#0d1630', floor: '#2b3550', wall: '#39456b', accent: '#3fd2ff', hazard: '#ff3d6e' }, boxes, pads, nodes: [], links: [], spawns: [[checkpoints[0].spawn], [checkpoints[0].spawn]], cps: [], checkpoints, signs, killY: -6, hazardY: -5 };
  }
  const MAPS = {
    kiln: arena({ id: 'kiln', name: 'Kiln', highY: 5, beamHalf: 6, crossing: 'beam', midGap: [4, 8], roofHalf: 18, theme: { sky: '#1a1210', fog: '#2a1a12', floor: '#4a4038', wall: '#5c4f44', accent: '#ff8a3d', hazard: '#ff5a1f' } }),
    skyline: arena({ id: 'skyline', name: 'Skyline', highY: 7, beamHalf: 9, crossing: 'stones', midGap: [4, 8.5], roofHalf: 18, tower: 8, theme: { sky: '#070c1f', fog: '#0b1430', floor: '#2c3a5c', wall: '#3a4a75', accent: '#4ad7ff', hazard: '#4a6cff' } }),
    reactor: arena({ id: 'reactor', name: 'Reactor', highY: 4, beamHalf: 6, crossing: 'beam', midGap: [4, 8], roofHalf: 16, reactor: true, kickWalls: true, theme: { sky: '#07140c', fog: '#0c2014', floor: '#2f4a38', wall: '#3c5c46', accent: '#5dff9a', hazard: '#3dff7a' } }),
    cliffside: arena({ id: 'cliffside', name: 'Cliffside', highY: 6, beamHalf: 9, crossing: 'stones', midGap: [4, 8.5], roofHalf: 18, mirror: true, ledges: [[-9, 2.5, -14, -7, 3, -10], [-9, 2.5, 10, -7, 3, 14]], theme: { sky: '#2a1d14', fog: '#3a2a1c', floor: '#7a6448', wall: '#8c7354', accent: '#ffcf6e', hazard: '#ff8a3d' } }),
    course: course(),
  };
  const ARENA_IDS = ['kiln', 'skyline', 'reactor', 'cliffside'];

  // ---------- geometry ----------
  function overlaps(x, y, z, r, h, b) {
    return x + r > b.min[0] + 1e-6 && x - r < b.max[0] - 1e-6 && y + h > b.min[1] + 1e-6 && y < b.max[1] - 1e-6 && z + r > b.min[2] + 1e-6 && z - r < b.max[2] - 1e-6;
  }
  function freeAt(map, x, y, z, h) { for (const b of map.boxes) if (overlaps(x, y, z, C.RADIUS, h, b)) return false; return true; }
  /** Ray against an axis-aligned box: distance or Infinity. */
  function rayBox(o, d, b, maxT) {
    let t0 = 0, t1 = maxT;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < b.min[i] || o[i] > b.max[i]) return Infinity; continue; }
      let a = (b.min[i] - o[i]) / d[i], c = (b.max[i] - o[i]) / d[i];
      if (a > c) { const t = a; a = c; c = t; }
      if (a > t0) t0 = a; if (c < t1) t1 = c;
      if (t0 > t1) return Infinity;
    }
    return t0;
  }
  function rayMap(map, o, d, maxT) { let best = maxT; for (const b of map.boxes) { const t = rayBox(o, d, b, best); if (t < best) best = t; } return best; }
  function raySphere(o, d, c, r, maxT) {
    const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
    const bq = ox * d[0] + oy * d[1] + oz * d[2], cq = ox * ox + oy * oy + oz * oz - r * r, disc = bq * bq - cq;
    if (disc < 0) return Infinity;
    const t = -bq - Math.sqrt(disc);
    return t >= 0 && t <= maxT ? t : Infinity;
  }
  /** A shield is a rotated slab; test in its own frame. */
  function rayShield(o, d, s, maxT) {
    const c = Math.cos(-s.yaw), sn = Math.sin(-s.yaw);
    const lx = o[0] - s.x, lz = o[2] - s.z;
    const lo = [lx * c - lz * sn, o[1] - s.y, lx * sn + lz * c], ld = [d[0] * c - d[2] * sn, d[1], d[0] * sn + d[2] * c];
    return rayBox(lo, ld, { min: [-1.5, 0, -0.15], max: [1.5, 2.2, 0.15] }, maxT);
  }
  const forward = yaw => [-Math.sin(yaw), -Math.cos(yaw)];
  const lookDir = (yaw, pitch) => { const [fx, fz] = forward(yaw), cp = Math.cos(pitch); return [fx * cp, Math.sin(pitch), fz * cp]; };
  const heightOf = p => p.low ? C.LOW_HEIGHT : C.HEIGHT;
  const eyeOf = p => [p.x, p.y + (p.low ? C.LOW_EYE : C.EYE), p.z];

  // ---------- players ----------
  function newPlayer(id, name, cls, team, bot) {
    return { id, name, cls, team, bot: !!bot, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, onGround: true, sinceGround: 0, jumped: false,
      jumpBuf: 0, prevJump: false, prevSlide: false, prevAbility: false, prevFire: false, slideT: 0, slideCd: 0, low: false, kickUsed: false, padCd: 0,
      grappleT: 0, gx: 0, gy: 0, gz: 0, slamming: false, slamLand: false, cloakT: 0, abilityCd: 0, fireCd: 0, burstLeft: 0, burstT: 0, charge: 0,
      hp: C.MAX_HP, alive: true, respawnT: 0, kills: 0, deaths: 0, score: 0, streak: 0, lastHit: null, lastHitT: 0, nextCls: cls, lastSeq: 0 };
  }
  /** The fields the client needs to predict its own movement exactly. */
  const MOVE_FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'onGround', 'sinceGround', 'jumped', 'jumpBuf', 'prevJump', 'prevSlide', 'prevAbility', 'slideT', 'slideCd', 'low', 'kickUsed', 'padCd', 'grappleT', 'gx', 'gy', 'gz', 'slamming', 'abilityCd', 'cls', 'alive'];
  function copyMove(dst, src) { for (const f of MOVE_FIELDS) dst[f] = src[f]; return dst; }

  /** Movement abilities shared by server and client prediction. Returns the ability fired, if any. */
  function useAbility(p, inp, map) {
    const edge = !!inp.ability && !p.prevAbility;
    p.prevAbility = !!inp.ability;
    if (!edge || p.abilityCd > 0 || !p.alive) return null;
    const ab = CLASSES[p.cls].ability;
    if (p.cls === 'runner') {
      const w = wishDir(inp, p.yaw), dir = w[0] || w[1] ? w : forward(p.yaw);
      p.vx = dir[0] * 16; p.vz = dir[1] * 16; p.vy = Math.max(p.vy, 2.5); p.onGround = false; p.jumped = true;
    } else if (p.cls === 'lancer') {
      const o = eyeOf(p), d = lookDir(p.yaw, p.pitch), t = rayMap(map, o, d, ab.range);
      if (!Number.isFinite(t) || t >= ab.range) return null;     // missed: no cooldown
      p.grappleT = 1.1; p.gx = o[0] + d[0] * t; p.gy = o[1] + d[1] * t; p.gz = o[2] + d[2] * t; p.onGround = false; p.jumped = true;
    } else if (p.cls === 'breaker') {
      if (p.onGround) p.slamLand = true; else { p.slamming = true; p.vy = -28; p.vx *= 0.3; p.vz *= 0.3; }
    }
    p.abilityCd = ab.cd;
    return p.cls;
  }
  function wishDir(inp, yaw) {
    const mx = clamp(+inp.mx || 0, -1, 1), mz = clamp(+inp.mz || 0, -1, 1);
    if (!mx && !mz) return [0, 0];
    const [fx, fz] = forward(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let x = fx * mz + rx * mx, z = fz * mz + rz * mx;
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  }
  function nearWall(map, p) {
    const h = heightOf(p), d = C.WALL_DIST;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const tx = p.x - nx * d, tz = p.z - nz * d;      // probe on the side opposite the normal
      for (const b of map.boxes) if (overlaps(tx, p.y + 0.3, tz, C.RADIUS, h - 0.5, b)) return [nx, nz];
    }
    return null;
  }

  /** One fixed step of movement for one player. Shared by server and client prediction. */
  function move(p, inp, map, pads, dt = DT) {
    if (!p.alive) return;
    p.yaw = +inp.yaw || 0; p.pitch = clamp(+inp.pitch || 0, -1.5, 1.5);
    const jumpEdge = !!inp.jump && !p.prevJump; p.prevJump = !!inp.jump;
    const slideEdge = !!inp.slide && !p.prevSlide; p.prevSlide = !!inp.slide;
    p.jumpBuf = jumpEdge ? C.BUFFER : Math.max(0, p.jumpBuf - dt);
    p.slideCd = Math.max(0, p.slideCd - dt); p.padCd = Math.max(0, p.padCd - dt); p.abilityCd = Math.max(0, p.abilityCd - dt);
    const wish = wishDir(inp, p.yaw);
    let hs = Math.hypot(p.vx, p.vz);
    // slide start / end, crouch
    if (slideEdge && p.onGround && p.slideT <= 0 && p.slideCd <= 0 && hs >= C.SLIDE_MIN_SPEED) {
      const dx = p.vx / hs, dz = p.vz / hs, sp = Math.max(hs, C.SLIDE_BOOST);
      p.vx = dx * sp; p.vz = dz * sp; p.slideT = C.SLIDE_TIME; p.low = true;
    }
    if (p.slideT > 0) { p.slideT -= dt; if (p.slideT <= 0) { p.slideT = 0; p.slideCd = C.SLIDE_COOLDOWN; } }
    const wantLow = p.slideT > 0 || (!!inp.slide && p.onGround);
    if (wantLow) p.low = true; else if (p.low && freeAt(map, p.x, p.y, p.z, C.HEIGHT)) p.low = false;
    // grapple pulls straight at the anchor
    if (p.grappleT > 0) {
      p.grappleT -= dt;
      const dx = p.gx - p.x, dy = p.gy - (p.y + 1), dz = p.gz - p.z, dist = Math.hypot(dx, dy, dz);
      if (dist < 1.6 || jumpEdge || p.grappleT <= 0) { p.grappleT = 0; if (jumpEdge) p.vy = Math.max(p.vy, C.JUMP_V * 0.8); }
      else { const k = Math.min(1, 10 * dt), sp = 22; p.vx += (dx / dist * sp - p.vx) * k; p.vy += (dy / dist * sp - p.vy) * k; p.vz += (dz / dist * sp - p.vz) * k; }
    }
    let jumped = false;
    if (p.grappleT <= 0) {
      const canJump = (p.onGround || p.sinceGround <= C.COYOTE) && !p.jumped;
      if (p.jumpBuf > 0 && canJump) {
        p.vy = C.JUMP_V; p.onGround = false; p.jumped = true; p.jumpBuf = 0; jumped = true;
        if (p.slideT > 0) { p.slideT = 0; p.slideCd = C.SLIDE_COOLDOWN; }
      } else if (jumpEdge && !p.onGround && !p.kickUsed) {
        const n = nearWall(map, p);
        if (n) {
          const dot = p.vx * n[0] + p.vz * n[1];
          p.vx = p.vx - dot * n[0] + n[0] * C.WALLKICK_PUSH; p.vz = p.vz - dot * n[1] + n[1] * C.WALLKICK_PUSH;
          p.vy = C.WALLKICK_V; p.kickUsed = true; p.jumpBuf = 0; p.slamming = false;
        }
      }
      hs = Math.hypot(p.vx, p.vz);
      if (p.onGround && !jumped) {
        if (p.slideT > 0) {
          if (hs > 0) { const ns = Math.max(0, hs - C.SLIDE_DECEL * dt); p.vx *= ns / hs; p.vz *= ns / hs; }
        } else {
          const max = p.low ? C.CROUCH_SPEED : C.GROUND_SPEED;
          if (hs > max + 1e-6) {
            // over the run speed (after a landing): bleed off, and steer gently toward the wish direction
            const ns = Math.max(max, hs - C.OVERSPEED_DECAY * dt);
            let dx = p.vx / hs, dz = p.vz / hs;
            if (wish[0] || wish[1]) { const k = Math.min(1, C.TURN_BLEND * dt); dx += (wish[0] - dx) * k; dz += (wish[1] - dz) * k; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
            p.vx = dx * ns; p.vz = dz * ns;
          } else if (wish[0] || wish[1]) {
            const tx = wish[0] * max, tz = wish[1] * max, ex = tx - p.vx, ez = tz - p.vz, el = Math.hypot(ex, ez), step = C.GROUND_ACCEL * dt;
            if (el <= step) { p.vx = tx; p.vz = tz; } else { p.vx += ex / el * step; p.vz += ez / el * step; }
          } else {
            const ns = Math.max(0, hs - C.FRICTION * dt); if (hs > 0) { p.vx *= ns / hs; p.vz *= ns / hs; }
          }
        }
      } else if (!p.slamming) {
        // air strafing: speed is only added along the wish direction, up to a small cap per tick
        if (wish[0] || wish[1]) {
          const cur = p.vx * wish[0] + p.vz * wish[1], add = C.AIR_WISH_CAP - cur;
          if (add > 0) { const acc = Math.min(C.AIR_ACCEL * C.GROUND_SPEED * dt, add); p.vx += wish[0] * acc; p.vz += wish[1] * acc; }
        }
        hs = Math.hypot(p.vx, p.vz);
        if (hs > C.SOFT_CAP) { const ns = hs - (hs - C.SOFT_CAP) * C.SOFT_DRAG * dt; p.vx *= ns / hs; p.vz *= ns / hs; }
      }
      p.vy -= C.GRAVITY * dt;
    }
    // integrate with collisions, in small pieces so nothing is skipped
    const wasGround = p.onGround;
    const dist = Math.max(Math.abs(p.vx), Math.abs(p.vy), Math.abs(p.vz)) * dt, parts = Math.max(1, Math.ceil(dist / 0.3));
    p.onGround = false;
    for (let i = 0; i < parts; i++) {
      slideAxis(p, map, 0, p.vx * dt / parts, wasGround);
      slideAxis(p, map, 2, p.vz * dt / parts, wasGround);
      slideAxis(p, map, 1, p.vy * dt / parts, wasGround);
    }
    if (p.onGround) {
      if (!wasGround) { p.kickUsed = false; if (p.slamming) { p.slamming = false; p.slamLand = true; } }
      p.sinceGround = 0; p.jumped = false;
    } else p.sinceGround += dt;
    // jump pads (map pads and deployed ones)
    if (p.padCd <= 0) for (const pad of pads) {
      if (Math.hypot(p.x - pad.x, p.z - pad.z) < pad.r && p.y >= pad.y - 0.2 && p.y <= pad.y + 0.6 && p.vy <= 0.5) {
        p.vy = pad.vy; if (pad.vx || pad.vz) { p.vx = pad.vx; p.vz = pad.vz; }
        p.onGround = false; p.jumped = true; p.kickUsed = false; p.padCd = C.PAD_COOLDOWN; p.slideT = 0; p.grappleT = 0;
        break;
      }
    }
  }
  function slideAxis(p, map, axis, d, wasGround) {
    if (!d) return;
    const h = heightOf(p), pos = ['x', 'y', 'z'][axis];
    p[pos] += d;
    for (const b of map.boxes) {
      if (!overlaps(p.x, p.y, p.z, C.RADIUS, h, b)) continue;
      if (axis !== 1 && (wasGround || p.onGround) && b.max[1] - p.y <= C.STEP && b.max[1] - p.y > 0) {
        const oldY = p.y; p.y = b.max[1] + 1e-4;
        if (freeAt(map, p.x, p.y, p.z, h)) continue;
        p.y = oldY;
      }
      if (axis === 1) {
        if (d < 0) { p.y = b.max[1]; p.vy = 0; p.onGround = true; }
        else { p.y = b.min[1] - h; if (p.vy > 0) p.vy = 0; }
      } else {
        const v = axis === 0 ? 'vx' : 'vz';
        p[pos] = d > 0 ? b.min[axis] - C.RADIUS - 1e-5 : b.max[axis] + C.RADIUS + 1e-5;
        p[v] = 0;
      }
    }
  }

  // ---------- the authoritative game ----------
  class Game {
    constructor({ map = 'kiln', mode = 'ffa', time = C.MATCH_TIME, seed = 1 } = {}) {
      this.mapId = mode === 'course' ? 'course' : map; this.map = MAPS[this.mapId]; this.mode = mode;
      this.tick = 0; this.players = new Map(); this.nextId = 1; this.rand = rng(seed);
      this.projectiles = []; this.shields = []; this.pads = []; this.events = []; this.nextObj = 1;
      this.timeLeft = time; this.matchTime = time; this.phase = 'play'; this.teamScore = [0, 0];
      this.cp = { active: 0, t: 60, progress: [0, 0], holder: -1 };
      this.history = new Map();   // id -> ring of {tick, x, y, z, low}
      this.stats = { droppedInputs: 0, shots: 0 };
    }
    get teams() { return MODES[this.mode].teams; }
    allPads() { return this.map.pads.concat(this.pads); }
    addPlayer({ name = 'Player', cls = 'runner', bot = false, difficulty = 'normal' } = {}) {
      if (!CLASSES[cls]) cls = 'runner';
      const id = this.nextId++;
      let team = 0;
      if (this.teams) { const c = [0, 0]; for (const q of this.players.values()) c[q.team]++; team = c[0] <= c[1] ? 0 : 1; }
      else team = id;   // everyone for themselves
      const p = newPlayer(id, String(name).slice(0, 16), cls, team, bot);
      p.queue = []; p.budget = 6; p.starve = 0; p.lastInput = { mx: 0, mz: 0, yaw: 0, pitch: 0 };
      if (bot) p.ai = { diff: DIFFICULTY[difficulty] ? difficulty : 'normal', t: 0, nextScan: 0, target: null, seen: 0, path: [], goal: null, strafe: 1, strafeT: 0, errYaw: 0, errPitch: 0, errT: 0, stuckT: 0, lastPos: [0, 0], chargeGoal: 0.8, fireToggle: false, jumpLink: false };
      this.players.set(id, p);
      this.spawn(p);
      return p;
    }
    removePlayer(id) { this.players.delete(id); this.history.delete(id); }
    setClass(id, cls) { const p = this.players.get(id); if (p && CLASSES[cls]) { p.nextCls = cls; if (this.mode === 'course' || !p.alive) p.cls = cls; } }
    /** Queue client inputs. Server-side speed check: at most 8 waiting, extra ones are dropped. */
    pushInput(id, inp) {
      const p = this.players.get(id); if (!p || p.bot) return;
      if (p.queue.length >= 12) { this.stats.droppedInputs++; return; }
      p.queue.push(sanitize(inp));
    }
    spawn(p) {
      let s;
      if (this.mode === 'course') { const cp = this.map.checkpoints[p.course ? p.course.cp : 0]; s = cp.spawn; }
      else {
        const list = this.teams ? this.map.spawns[p.team] : this.map.spawns[0].concat(this.map.spawns[1]);
        // the spawn point furthest from living enemies
        let best = -1;
        for (const c of list) {
          let near = Infinity;
          for (const q of this.players.values()) if (q !== p && q.alive && (!this.teams || q.team !== p.team)) near = Math.min(near, Math.hypot(q.x - c.x, q.z - c.z));
          const score = near + this.rand() * 3;
          if (score > best) { best = score; s = c; }
        }
      }
      p.cls = p.nextCls || p.cls;
      Object.assign(p, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, yaw: s.yaw || 0, pitch: 0, hp: C.MAX_HP, alive: true, onGround: true, sinceGround: 0, jumped: false, slideT: 0, low: false, grappleT: 0, slamming: false, slamLand: false, cloakT: 0, kickUsed: false, charge: 0, burstLeft: 0, fireCd: 0.3, abilityCd: 0, lastHit: null, protectT: C.SPAWN_PROTECT });
      if (p.queue) { p.queue.length = 0; p.lastInput = { mx: 0, mz: 0, yaw: p.yaw, pitch: 0 }; p.starve = 0; }
      this.events.push({ k: 'spawn', id: p.id, x: s.x, y: s.y, z: s.z, yaw: p.yaw });
    }
    step() {
      this.tick++;
      if (this.phase !== 'play') { this.timeLeft -= DT; return; }
      if (this.mode !== 'course') { this.timeLeft -= DT; if (this.timeLeft <= 0) { this.timeLeft = 0; this.endMatch(); return; } }
      const pads = this.allPads();
      for (const p of this.players.values()) {
        if (!p.alive) { p.respawnT -= DT; if (p.respawnT <= 0) this.spawn(p); continue; }
        let inputs;
        if (p.bot) inputs = [botThink(this, p)];
        else {
          // speed check: inputs are spent from a budget that refills by one per tick, so a client that
          // sends faster than 60 inputs/s cannot move faster; the surplus waits in a short queue or is dropped
          // (10% allowance for client clock drift and network bunching)
          p.budget = Math.min(6, p.budget + 1.1);
          inputs = [];
          while (p.queue.length && p.budget >= 1 && inputs.length < 3) { inputs.push(p.queue.shift()); p.budget -= 1; }
          if (inputs.length) p.starve = 0;
          else if (++p.starve > 6) inputs = [{ ...p.lastInput, jump: false, fire: false, ability: false, seq: 0 }];   // lost packets: keep falling
        }
        for (const inp of inputs) {
          if (!p.alive) break;
          this.simulate(p, inp, pads);
          if (inp.seq) p.lastSeq = inp.seq;
          p.lastInput = inp;
        }
      }
      this.stepProjectiles();
      for (const s of this.shields) s.t -= DT;
      this.shields = this.shields.filter(s => s.t > 0 && s.hp > 0);
      for (const pd of this.pads) pd.t -= DT;
      this.pads = this.pads.filter(pd => pd.t > 0);
      if (this.mode === 'cp') this.stepCp();
      // remember positions for lag compensation
      for (const p of this.players.values()) {
        let h = this.history.get(p.id); if (!h) this.history.set(p.id, h = []);
        h.push({ tick: this.tick, x: p.x, y: p.y, z: p.z, low: p.low, alive: p.alive });
        if (h.length > 40) h.shift();
      }
    }
    simulate(p, inp, pads) {
      const fired = useAbility(p, inp, this.map);
      if (fired) this.serverAbility(p, fired);
      move(p, inp, this.map, pads);
      if (p.slamLand) { p.slamLand = false; this.slam(p); }
      if (p.cloakT > 0) p.cloakT = Math.max(0, p.cloakT - DT);
      if (p.protectT > 0) p.protectT = Math.max(0, p.protectT - DT);
      this.weapon(p, inp);
      if (this.mode === 'course') this.courseCheck(p);
      if (p.y < this.map.killY && p.alive) {
        if (this.mode === 'course') { this.events.push({ k: 'fell', id: p.id }); this.spawn(p); }
        else { const credit = p.lastHit && this.tick - p.lastHitT <= C.KILL_CREDIT * TICK_RATE ? this.players.get(p.lastHit) : null; this.kill(p, credit, { weapon: 'fall', fall: true }); }
      }
    }
    serverAbility(p, kind) {
      const ab = CLASSES[p.cls].ability;
      this.events.push({ k: 'ability', id: p.id, a: kind });
      if (kind === 'warden') {
        const [fx, fz] = forward(p.yaw);
        this.shields.push({ id: this.nextObj++, owner: p.id, team: p.team, x: p.x + fx * 1.6, y: p.y, z: p.z + fz * 1.6, yaw: p.yaw, hp: ab.hp, t: ab.life });
      } else if (kind === 'sparker') {
        const [fx, fz] = forward(p.yaw), o = [p.x + fx * 1.5, p.y + 0.5, p.z + fz * 1.5];
        const t = rayMap(this.map, o, [0, -1, 0], 6);
        if (Number.isFinite(t) && t < 6) this.pads.push({ id: this.nextObj++, owner: p.id, x: o[0], y: o[1] - t, z: o[2], vx: 0, vy: 15, vz: 0, r: 1.1, t: ab.life });
        else p.abilityCd = 0;
      } else if (kind === 'ghost') p.cloakT = ab.time;
    }
    slam(p) {
      const ab = CLASSES.breaker.ability;
      this.events.push({ k: 'slam', id: p.id, x: p.x, y: p.y, z: p.z, r: ab.radius });
      for (const q of this.players.values()) {
        if (q === p || !q.alive || !this.enemies(p, q)) continue;
        const d = Math.hypot(q.x - p.x, (q.y - p.y) * 1.5, q.z - p.z);
        if (d > ab.radius) continue;
        q.vy = Math.max(q.vy, 8); q.onGround = false;
        this.damage(q, ab.dmg * (1 - 0.5 * d / ab.radius), p, { weapon: 'slam' });
      }
    }
    enemies(a, b) { return this.teams ? a.team !== b.team : a.id !== b.id; }

    // ---------- weapons ----------
    weapon(p, inp) {
      const w = CLASSES[p.cls].weapon, fire = !!inp.fire, edge = fire && !p.prevFire;
      p.prevFire = fire;
      p.fireCd = Math.max(0, p.fireCd - DT);
      const vt = Number.isFinite(inp.vt) ? inp.vt : this.tick;
      if (w.kind === 'auto' || w.kind === 'pellets') { if (fire && p.fireCd <= 0) { this.shoot(p, w, vt); p.fireCd = w.cooldown; } }
      else if (w.kind === 'semi') { if (edge && p.fireCd <= 0) { this.shoot(p, w, vt); p.fireCd = w.cooldown; } }
      else if (w.kind === 'burst') {
        if (edge && p.fireCd <= 0 && p.burstLeft === 0) { p.burstLeft = w.burst; p.burstT = 0; }
        if (p.burstLeft > 0) { p.burstT -= DT; if (p.burstT <= 0) { this.shoot(p, w, vt); p.burstLeft--; p.burstT = w.gap; if (!p.burstLeft) p.fireCd = w.cooldown; } }
      } else if (w.kind === 'charge') {
        if (fire && p.fireCd <= 0) p.charge = Math.min(1, p.charge + DT / w.charge);
        else if (!fire && p.charge > 0) { if (p.charge >= 0.15) { this.shoot(p, w, vt, w.min + (w.max - w.min) * p.charge); p.fireCd = w.cooldown; } p.charge = 0; }
      } else if (w.kind === 'grenade') {
        if (fire && p.fireCd <= 0) {
          const d = lookDir(p.yaw, p.pitch), o = eyeOf(p);
          this.projectiles.push({ id: this.nextObj++, owner: p.id, x: o[0] + d[0] * 0.6, y: o[1] + d[1] * 0.6 - 0.15, z: o[2] + d[2] * 0.6, vx: d[0] * w.speed + p.vx * 0.3, vy: d[1] * w.speed + 2.5, vz: d[2] * w.speed + p.vz * 0.3, t: 0 });
          p.fireCd = w.cooldown; p.cloakT = 0; this.stats.shots++;
          this.events.push({ k: 'lob', id: p.id });
        }
      }
    }
    shoot(p, w, viewTick, dmgOverride) {
      p.cloakT = 0; this.stats.shots++;
      const o = eyeOf(p), base = lookDir(p.yaw, p.pitch), n = w.kind === 'pellets' ? w.pellets : 1;
      const rewind = clamp(this.tick - Math.floor(viewTick), 0, C.LAGCOMP_MAX_TICKS);
      for (let i = 0; i < n; i++) {
        const d = spreadDir(base, w.spread, this.rand);
        const hit = this.trace(p, o, d, w.range, this.tick - rewind);
        const end = [o[0] + d[0] * hit.t, o[1] + d[1] * hit.t, o[2] + d[2] * hit.t];
        this.events.push({ k: 'shot', id: p.id, x: +end[0].toFixed(2), y: +end[1].toFixed(2), z: +end[2].toFixed(2), w: p.cls, hitP: hit.player ? 1 : 0 });
        if (hit.shield) { hit.shield.hp -= dmgOverride || w.dmg; continue; }
        if (!hit.player) continue;
        let dmg = dmgOverride || w.dmg;
        if (w.falloff) { const [a, b, m] = w.falloff; if (hit.t > a) dmg *= hit.t >= b ? m : 1 - (1 - m) * (hit.t - a) / (b - a); }
        if (hit.head) dmg *= C.HEADSHOT;
        this.damage(hit.player, dmg, p, { weapon: p.cls, head: hit.head, dist: hit.t });
      }
    }
    /** Hitscan with lag compensation: other players are tested where they were at `atTick`. */
    trace(shooter, o, d, range, atTick) {
      let best = rayMap(this.map, o, d, range), player = null, head = false, shield = null;
      for (const s of this.shields) { if (this.teams && s.team === shooter.team) continue; const t = rayShield(o, d, s, best); if (t < best) { best = t; shield = s; player = null; } }
      for (const q of this.players.values()) {
        if (q === shooter || !q.alive || !this.enemies(shooter, q)) continue;
        const at = this.positionAt(q, atTick);
        const top = at.low ? 0.8 : C.BODY_TOP;
        const th = raySphere(o, d, [at.x, at.y + (at.low ? C.LOW_EYE : C.EYE), at.z], C.HEAD_R, best);
        if (th < best) { best = th; player = q; head = true; shield = null; }
        const tb = rayBox(o, d, { min: [at.x - C.RADIUS, at.y, at.z - C.RADIUS], max: [at.x + C.RADIUS, at.y + top, at.z + C.RADIUS] }, best);
        if (tb < best) { best = tb; player = q; head = false; shield = null; }
      }
      return { t: best, player, head, shield };
    }
    positionAt(q, tick) {
      const h = this.history.get(q.id);
      if (!h || !h.length || tick >= this.tick) return q;
      for (let i = h.length - 1; i >= 0; i--) if (h[i].tick <= tick) return h[i].alive ? h[i] : q;
      return h[0];
    }
    stepProjectiles() {
      const w = CLASSES.sparker.weapon;
      for (const g of this.projectiles) {
        g.t += DT; g.vy -= C.GRAVITY * DT;
        const steps = 4;
        for (let i = 0; i < steps && !g.dead; i++) {
          const nx = g.x + g.vx * DT / steps, ny = g.y + g.vy * DT / steps, nz = g.z + g.vz * DT / steps;
          let hit = false;
          for (const b of this.map.boxes) if (nx > b.min[0] - 0.1 && nx < b.max[0] + 0.1 && ny > b.min[1] - 0.1 && ny < b.max[1] + 0.1 && nz > b.min[2] - 0.1 && nz < b.max[2] + 0.1) { hit = true; break; }
          if (!hit) for (const s of this.shields) { const t = rayShield([g.x, g.y, g.z], [nx - g.x, ny - g.y, nz - g.z], s, 1); if (t <= 1) { s.hp -= w.dmg * 0.5; hit = true; break; } }
          if (!hit) for (const q of this.players.values()) {
            if (!q.alive || q.id === g.owner && g.t < 0.25) continue;
            const owner = this.players.get(g.owner);
            if (owner && q !== owner && !this.enemies(owner, q)) continue;
            if (Math.abs(nx - q.x) < 0.55 && Math.abs(nz - q.z) < 0.55 && ny > q.y - 0.1 && ny < q.y + heightOf(q) + 0.1) { hit = true; break; }
          }
          g.x = nx; g.y = ny; g.z = nz;
          if (hit || g.t > 3 || g.y < this.map.killY) { g.dead = true; this.explode(g); }
        }
      }
      this.projectiles = this.projectiles.filter(g => !g.dead);
    }
    explode(g) {
      const w = CLASSES.sparker.weapon, owner = this.players.get(g.owner);
      this.events.push({ k: 'boom', x: +g.x.toFixed(2), y: +g.y.toFixed(2), z: +g.z.toFixed(2), r: w.radius });
      for (const q of this.players.values()) {
        if (!q.alive) continue;
        const self = q.id === g.owner;
        if (!self && owner && !this.enemies(owner, q)) continue;
        const cx = q.x, cy = q.y + 0.9, cz = q.z, d = Math.hypot(cx - g.x, cy - g.y, cz - g.z);
        if (d > w.radius) continue;
        // blocked by a wall in between?
        const dir = [(cx - g.x) / (d || 1), (cy - g.y) / (d || 1), (cz - g.z) / (d || 1)];
        if (d > 0.6 && rayMap(this.map, [g.x, g.y, g.z], dir, d) < d - 0.4) continue;
        const f = 1 - 0.7 * d / w.radius;
        const push = 9 * f;
        q.vx += dir[0] * push; q.vy += Math.max(3, dir[1] * push + 4) * f; q.vz += dir[2] * push; q.onGround = false;
        this.damage(q, w.dmg * f * (self ? w.self : 1), owner || null, { weapon: 'sparker', dist: owner ? Math.hypot(owner.x - q.x, owner.z - q.z) : 0, self });
      }
    }
    damage(v, amount, attacker, info = {}) {
      if (!v.alive || amount <= 0) return;
      if (v.protectT > 0) { this.events.push({ k: 'blocked', a: attacker ? attacker.id : 0, v: v.id }); return; }   // spawn protection
      amount = Math.round(amount);
      v.hp -= amount;
      if (attacker && attacker !== v) { v.lastHit = attacker.id; v.lastHitT = this.tick; }
      this.events.push({ k: 'hit', a: attacker ? attacker.id : 0, v: v.id, d: amount, h: info.head ? 1 : 0 });
      if (v.hp <= 0) this.kill(v, attacker && attacker !== v ? attacker : (v.lastHit && this.tick - v.lastHitT <= C.KILL_CREDIT * TICK_RATE ? this.players.get(v.lastHit) : null), info);
    }
    kill(v, a, info = {}) {
      v.alive = false; v.hp = 0; v.deaths++; v.streak = 0; v.respawnT = C.RESPAWN; v.grappleT = 0; v.cloakT = 0;
      const bonus = [];
      let pts = 0;
      if (a && a.alive !== undefined && a !== v) {
        a.kills++; a.streak++;
        pts = SCORE.kill;
        if (info.head) { pts += SCORE.head; bonus.push('Headshot'); }
        if ((info.dist || 0) >= SCORE.longShotDist) { pts += SCORE.longShot; bonus.push('Long shot'); }
        if (!a.onGround && a.alive) { pts += SCORE.airborne; bonus.push('Airborne'); }
        if (info.fall) bonus.push('Knocked off');
        if (SCORE.streak[a.streak]) { pts += SCORE.streak[a.streak]; bonus.push(STREAK_NAMES[a.streak]); }
        a.score += pts;
        if (this.mode === 'tdm') this.teamScore[a.team]++;
      }
      this.events.push({ k: 'kill', a: a ? a.id : 0, v: v.id, w: info.weapon || '', b: bonus, pts });
    }
    stepCp() {
      const cp = this.cp;
      cp.t -= DT;
      if (cp.t <= 0) { cp.active = (cp.active + 1) % this.map.cps.length; cp.t = 60; this.events.push({ k: 'cpmove', i: cp.active }); }
      const pt = this.map.cps[cp.active], count = [0, 0];
      const inside = [];
      for (const p of this.players.values()) if (p.alive && Math.hypot(p.x - pt.x, p.z - pt.z) < 4 && Math.abs(p.y - pt.y) < 2.5) { count[p.team]++; inside.push(p); }
      cp.holder = count[0] && !count[1] ? 0 : count[1] && !count[0] ? 1 : count[0] && count[1] ? 2 : -1;
      if (cp.holder === 0 || cp.holder === 1) {
        cp.progress[cp.holder] += DT;
        for (const p of inside) p.score += SCORE.cpPerSecond * DT;
        if (cp.progress[cp.holder] >= 100) { cp.progress[cp.holder] = 100; this.endMatch(); }
      }
    }
    endMatch() {
      if (this.phase !== 'play') return;
      this.phase = 'end'; this.timeLeft = 10;
      this.events.push({ k: 'end', result: this.results() });
    }
    results() {
      const players = [...this.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, cls: p.cls, kills: p.kills, deaths: p.deaths, score: Math.round(p.score), bot: p.bot })).sort((a, b) => b.score - a.score);
      let winner;
      if (this.mode === 'tdm') winner = this.teamScore[0] === this.teamScore[1] ? -1 : this.teamScore[0] > this.teamScore[1] ? 0 : 1;
      else if (this.mode === 'cp') winner = this.cp.progress[0] === this.cp.progress[1] ? -1 : this.cp.progress[0] > this.cp.progress[1] ? 0 : 1;
      else winner = players.length ? players[0].id : -1;
      return { mode: this.mode, players, teamScore: this.teamScore.slice(), cp: this.cp.progress.map(Math.floor), winner };
    }
    courseCheck(p) {
      if (!p.course) p.course = { cp: 0, start: null, time: null, steps: 0 };
      const c = p.course, list = this.map.checkpoints;
      c.steps++;      // timed in simulated steps, so the clock matches what the player did, not network timing
      if (c.start === null && p.z > 5) { c.start = c.steps; this.events.push({ k: 'cstart', id: p.id }); }
      const next = list[c.cp + 1];
      if (next && p.x > next.min[0] - 0.5 && p.x < next.max[0] + 0.5 && p.y >= next.min[1] - 0.2 && p.y <= next.max[1] && p.z >= next.min[2] && p.z <= next.max[2]) {
        c.cp++;
        if (c.cp === list.length - 1 && c.start !== null) { c.time = (c.steps - c.start) / TICK_RATE; this.events.push({ k: 'finish', id: p.id, time: +c.time.toFixed(3) }); }
        else this.events.push({ k: 'checkpoint', id: p.id, i: c.cp, name: next.name, time: c.start === null ? 0 : +((c.steps - c.start) / TICK_RATE).toFixed(2) });
      }
    }
    resetCourse(p) { p.course = { cp: 0, start: null, time: null, steps: 0 }; this.spawn(p); }
  }
  function sanitize(inp) {
    const n = v => (Number.isFinite(+v) ? +v : 0);
    return { seq: Math.max(0, Math.floor(n(inp.seq))), mx: clamp(n(inp.mx), -1, 1), mz: clamp(n(inp.mz), -1, 1), yaw: n(inp.yaw) % (Math.PI * 2), pitch: clamp(n(inp.pitch), -1.5, 1.5),
      jump: !!inp.jump, slide: !!inp.slide, fire: !!inp.fire, ability: !!inp.ability, vt: n(inp.vt) };
  }
  function spreadDir(d, s, rand) {
    if (!s) return d;
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * s;
    // two axes perpendicular to d
    const up = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    let u = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]];
    const ul = Math.hypot(...u); u = u.map(v => v / ul);
    const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const out = [d[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r, d[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r, d[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r];
    const l = Math.hypot(...out); return out.map(x => x / l);
  }

  // ---------- bots ----------
  const PREF_RANGE = { runner: 12, lancer: 30, breaker: 6, warden: 18, sparker: 14, ghost: 24 };
  function canSee(g, p, q) {
    const o = eyeOf(p), tx = q.x, ty = q.y + (q.low ? 0.6 : 1.2), tz = q.z;
    const dx = tx - o[0], dy = ty - o[1], dz = tz - o[2], d = Math.hypot(dx, dy, dz);
    if (q.cloakT > 0 && d > 5) return false;
    const dir = [dx / d, dy / d, dz / d];
    if (rayMap(g.map, o, dir, d) < d - 0.3) return false;
    for (const s of g.shields) if (rayShield(o, dir, s, d) < d) return false;
    return true;
  }
  function nearestNode(map, x, y, z) {
    let best = -1, bd = Infinity;
    map.nodes.forEach((n, i) => { const d = Math.hypot(n.x - x, (n.y - y) * 3, n.z - z); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function findPath(map, from, to) {
    const n = map.nodes.length, dist = Array(n).fill(Infinity), prev = Array(n).fill(-1), done = Array(n).fill(false);
    dist[from] = 0;
    for (;;) {
      let u = -1; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || u === to) break;
      done[u] = true;
      for (const [a, b] of map.links) {
        const v = a === u ? b : b === u ? a : -1; if (v < 0) continue;
        const w = Math.hypot(map.nodes[u].x - map.nodes[v].x, map.nodes[u].y - map.nodes[v].y, map.nodes[u].z - map.nodes[v].z);
        if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
      }
    }
    if (dist[to] === Infinity) return [];
    const path = []; for (let v = to; v >= 0; v = prev[v]) path.unshift(v);
    return path;
  }
  const isJumpLink = (map, a, b) => map.links.some(([x, y, j]) => j && ((x === a && y === b) || (x === b && y === a)));
  function groundAhead(map, x, y, z, dx, dz, dist = 1.0) {
    const t = rayMap(map, [x + dx * dist, y + 0.5, z + dz * dist], [0, -1, 0], 6);
    return t < 6;
  }
  /** The launch pitch that lands an arc launcher grenade `h` metres away and `dy` metres up (flattest arc). */
  function lobPitch(h, dy) {
    const v = CLASSES.sparker.weapon.speed;
    let best = Math.atan2(dy, h), err = Infinity;
    for (let a = -0.6; a <= 0.9; a += 0.01) {
      const vx = v * Math.cos(a), vy = v * Math.sin(a) + 2.5, t = h / vx, y = vy * t - 0.5 * C.GRAVITY * t * t, e = Math.abs(y - dy);
      if (e < err) { err = e; best = a; }
    }
    return best;
  }
  function botThink(g, p) {
    const b = p.ai, D = DIFFICULTY[b.diff], r = g.rand;
    b.t += DT;
    const inp = { seq: 0, mx: 0, mz: 0, yaw: p.yaw, pitch: p.pitch, jump: false, slide: false, fire: false, ability: false, vt: g.tick };
    // target
    if (b.t >= b.nextScan) {
      b.nextScan = b.t + 0.25;
      let best = null, bd = Infinity;
      for (const q of g.players.values()) {
        if (q === p || !q.alive || !g.enemies(p, q) || q.protectT > 0) continue;
        const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
        if (d < D.sight && d < bd && canSee(g, p, q)) { bd = d; best = q; }
      }
      if (!best || best.id !== b.target) b.seen = 0;
      b.target = best ? best.id : null;
    }
    const tgt = b.target ? g.players.get(b.target) : null;
    const visible = tgt && tgt.alive && (b.t < b.nextScan - 0.2 || canSee(g, p, tgt));
    if (visible) b.seen += DT; else b.seen = 0;
    // where to go
    let goal = null;
    const dist = tgt ? Math.hypot(tgt.x - p.x, tgt.z - p.z) : 0;
    if (tgt && visible) {
      const pref = PREF_RANGE[p.cls];
      if (dist > pref * 1.3) goal = { x: tgt.x, y: tgt.y, z: tgt.z };
    } else if (g.mode === 'cp' && g.map.cps.length) goal = g.map.cps[g.cp.active];
    if (!goal && !(tgt && visible)) {
      if (!b.goal || Math.hypot(b.goal.x - p.x, b.goal.z - p.z) < 2 || b.t > b.goalT) {
        const nodes = g.map.nodes; b.goal = nodes[Math.floor(r() * nodes.length)]; b.goalT = b.t + 20;
      }
      goal = b.goal;
    }
    let wx = 0, wz = 0;
    b.jumpLink = false;
    if (goal && g.map.nodes.length) {
      const here = nearestNode(g.map, p.x, p.y, p.z), there = nearestNode(g.map, goal.x, goal.y, goal.z);
      const path = findPath(g.map, here, there);
      let tx = goal.x, tz = goal.z;
      if (path.length > 1) {
        // head for the next node once close enough to the current one
        const cur = g.map.nodes[path[0]], nxt = g.map.nodes[path[1]];
        const dCur = Math.hypot(cur.x - p.x, cur.z - p.z);
        const dNxt = Math.hypot(nxt.x - p.x, nxt.z - p.z), seg = Math.hypot(nxt.x - cur.x, nxt.z - cur.z);
        const aim = dCur < 1.5 || dNxt < seg ? nxt : cur;
        tx = aim.x; tz = aim.z;
        b.jumpLink = isJumpLink(g.map, path[0], path[1]);
        if (p.cls === 'lancer' && nxt.y - p.y > 2.5 && p.abilityCd <= 0 && !tgt) { b.grapple = nxt; }
      }
      const dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz);
      if (l > 0.3) { wx = dx / l; wz = dz / l; }
    }
    if (tgt && visible) {
      // strafe while fighting
      b.strafeT -= DT;
      if (b.strafeT <= 0) { b.strafe = r() < 0.5 ? -1 : 1; b.strafeT = 0.6 + r() * 0.9; }
      const dx = tgt.x - p.x, dz = tgt.z - p.z, l = Math.hypot(dx, dz) || 1, pref = PREF_RANGE[p.cls];
      const sx = -dz / l * b.strafe, sz = dx / l * b.strafe;
      let ax = wx * 0.7 + sx, az = wz * 0.7 + sz;
      if (dist < pref * 0.6) { ax -= dx / l; az -= dz / l; }
      const al = Math.hypot(ax, az) || 1; wx = ax / al; wz = az / al;
      if (p.onGround && r() < 0.012) inp.jump = true;
    }
    // never walk off an edge unless the route says to jump it
    if ((wx || wz) && p.onGround && !groundAhead(g.map, p.x, p.y, p.z, wx, wz)) {
      if (b.jumpLink && Math.hypot(p.vx, p.vz) > 4) inp.jump = true;
      else if (!b.jumpLink) { wx = 0; wz = 0; b.goal = null; }
    }
    // stuck: jump, then pick another goal
    b.stuckT += DT;
    if (b.stuckT > 1.2) {
      const moved = Math.hypot(p.x - b.lastPos[0], p.z - b.lastPos[1]);
      if ((wx || wz) && moved < 0.8) { inp.jump = true; if (moved < 0.3) b.goal = null; }
      b.stuckT = 0; b.lastPos = [p.x, p.z];
    }
    // aim
    b.errT -= DT;
    if (b.errT <= 0) { b.errT = 0.35; b.errYaw = (r() + r() - 1) * D.aimErr; b.errPitch = (r() + r() - 1) * D.aimErr * 0.6; }
    let wantYaw = p.yaw, wantPitch = 0;
    if (tgt && visible) {
      if (r() < 0.01) b.aimHead = r() < D.headChance;
      const head = b.aimHead;
      const ty = tgt.y + (head ? (tgt.low ? C.LOW_EYE : C.EYE) : 1.0);
      const o = eyeOf(p);
      let tx = tgt.x, tz = tgt.z;
      if (p.cls === 'sparker') { const tt = dist / 28; tx += tgt.vx * tt; tz += tgt.vz * tt; }
      const dx = tx - o[0], dy = ty - o[1], dz = tz - o[2], h = Math.hypot(dx, dz);
      wantYaw = Math.atan2(-dx, -dz) + b.errYaw;
      wantPitch = (p.cls === 'sparker' ? lobPitch(h, dy - 0.5) : Math.atan2(dy, h)) + b.errPitch;
    } else if (b.grapple) {
      const o = eyeOf(p), n = b.grapple; wantYaw = Math.atan2(-(n.x - o[0]), -(n.z - o[2])); wantPitch = Math.atan2(n.y + 1 - o[1], Math.hypot(n.x - o[0], n.z - o[2]));
    } else if (wx || wz) { wantYaw = Math.atan2(-wx, -wz); wantPitch = 0; }
    const dyaw = angDiff(wantYaw, p.yaw), maxTurn = D.turn * DT;
    inp.yaw = p.yaw + clamp(dyaw, -maxTurn, maxTurn);
    inp.pitch = p.pitch + clamp(wantPitch - p.pitch, -maxTurn, maxTurn);
    // movement relative to where the bot faces
    if (wx || wz) { const [fx, fz] = forward(inp.yaw), rx = Math.cos(inp.yaw), rz = -Math.sin(inp.yaw); inp.mz = wx * fx + wz * fz; inp.mx = wx * rx + wz * rz; }
    // fire
    const w = CLASSES[p.cls].weapon;
    const onTarget = tgt && visible && b.seen >= D.react && Math.abs(angDiff(wantYaw - b.errYaw, inp.yaw)) < D.fireAngle && dist < (w.range || 40);
    if (onTarget) {
      if (w.kind === 'semi' || w.kind === 'burst') { b.fireToggle = !b.fireToggle; inp.fire = b.fireToggle; }
      else if (w.kind === 'charge') { inp.fire = p.charge < b.chargeGoal; if (!inp.fire) b.chargeGoal = 0.5 + r() * 0.5; }
      else inp.fire = true;
    } else if (w.kind === 'charge' && p.charge > 0) inp.fire = p.charge < 0.4 && !!tgt;
    // abilities
    if (p.abilityCd <= 0) {
      if (p.cls === 'runner' && ((tgt && visible && dist > 20 && r() < 0.03) || (!tgt && (wx || wz) && r() < 0.005))) inp.ability = true;
      else if (p.cls === 'lancer' && b.grapple && Math.abs(angDiff(wantYaw, inp.yaw)) < 0.05) { inp.ability = true; b.grapple = null; }
      else if (p.cls === 'breaker' && tgt && visible && !p.onGround && dist < 5 && tgt.y < p.y) inp.ability = true;
      else if (p.cls === 'warden' && tgt && visible && p.hp < 60) inp.ability = true;
      else if (p.cls === 'sparker' && tgt && visible && tgt.y - p.y > 2.5 && dist < 14) inp.ability = true;
      else if (p.cls === 'ghost' && tgt && visible && (dist > 16 || p.hp < 40) && r() < 0.02) inp.ability = true;
    }
    if (p.onGround && (wx || wz) && Math.hypot(p.vx, p.vz) > 6.5 && r() < 0.004 && groundAhead(g.map, p.x, p.y, p.z, wx, wz, 4)) inp.slide = true;
    return inp;
  }

  const api = { TICK_RATE, DT, C, CLASSES, CLASS_IDS, MODES, DIFFICULTY, SCORE, MAPS, ARENA_IDS, Game, move, useAbility, newPlayer, copyMove, MOVE_FIELDS, rayMap, rayBox, raySphere, rayShield, lookDir, forward, eyeOf, heightOf, freeAt, overlaps, findPath, nearestNode, sanitize, rng, clamp, angDiff, botThink, canSee };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VoltSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
