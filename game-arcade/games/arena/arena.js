// Arena Rush — WebGL first-person arena shooter (no libraries)
(() => {
  'use strict';

  // ---------- Config ----------
  const KILL_TARGET = 8, ROUND_TIME = 120, ROUNDS_TO_WIN = 2, MAX_ENEMIES = 4;
  const FFA_TARGET = 20, FFA_TIME = 300, FFA_BOTS = 5;
  const EYE = 0.62, PR = 0.22, GRAVITY = 18, JUMP_V = 5.2;
  const AIR_CAP = 0.85, AIR_ACCEL = 90, MAX_AIR_SPEED = 12;
  const WEAPONS = [
    { name: 'Assault Rifle', short: 'AR', model: 'rifle', mag: 30, interval: 0.095, dmg: 20, headMul: 2, reload: 1.6, auto: true,
      hip: 0.012, move: 0.035, air: 0.06, adsMul: 0.25, adsFov: 55, kick: 0.012, scope: false },
    { name: 'Sniper Rifle', short: 'SR', model: 'sniper', mag: 5, interval: 0.9, dmg: 100, headMul: 1.5, reload: 2.1, auto: false,
      hip: 0.07, move: 0.12, air: 0.16, adsMul: 0, adsFov: 22, kick: 0.06, scope: true },
    { name: 'SMG', short: 'SMG', model: 'smg', mag: 35, interval: 0.062, dmg: 14, headMul: 1.6, reload: 1.4, auto: true,
      hip: 0.02, move: 0.03, air: 0.045, adsMul: 0.45, adsFov: 62, kick: 0.007, scope: false },
    { name: 'Shotgun', short: 'SG', model: 'shotgun', mag: 6, interval: 0.75, dmg: 13, pellets: 9, falloff: true, headMul: 1.3, reload: 2.2, auto: false,
      hip: 0.075, move: 0.085, air: 0.09, adsMul: 0.7, adsFov: 66, kick: 0.05, scope: false },
    { name: 'Pistol', short: 'P', model: 'pistol', mag: 12, interval: 0.16, dmg: 26, headMul: 2, reload: 1.2, auto: false,
      hip: 0.015, move: 0.03, air: 0.05, adsMul: 0.35, adsFov: 60, kick: 0.02, scope: false },
  ];
  const CLASSES = [
    { name: 'Rifleman', primary: 0, speed: 1, hp: 100, desc: 'Assault rifle + pistol. Good at every range.' },
    { name: 'Marksman', primary: 1, speed: 1, hp: 100, desc: 'Sniper + pistol. Headshots and body shots kill in one hit.' },
    { name: 'Runner', primary: 2, speed: 1.15, hp: 90, desc: 'SMG + pistol. 15% faster, 90 health.' },
    { name: 'Breacher', primary: 3, speed: 0.95, hp: 125, desc: 'Shotgun + pistol. 125 health, brutal up close.' },
  ];
  const BASE_FOV = 78;
  // Bot difficulty, chosen with the slider on the start screen.
  const DIFFICULTY = [
    { name: 'Recruit',   react: 0.85, fire: 1.0,  acc: 0.7,  dmg: 5,  speed: 2.1, hp: 85,  track: 0.5,  strafe: 1.6, focus: 1.0,  bots: 3 },
    { name: 'Regular',   react: 0.6,  fire: 0.72, acc: 1.0,  dmg: 7,  speed: 2.5, hp: 100, track: 0.6,  strafe: 1.2, focus: 0.9,  bots: 4 },
    { name: 'Veteran',   react: 0.34, fire: 0.44, acc: 1.35, dmg: 10, speed: 2.9, hp: 105, track: 0.75, strafe: 0.9, focus: 0.68, bots: 4 },
    { name: 'Elite',     react: 0.22, fire: 0.34, acc: 1.6,  dmg: 13, speed: 3.3, hp: 120, track: 0.85, strafe: 0.7, focus: 0.55, bots: 5 },
    { name: 'Nightmare', react: 0.16, fire: 0.28, acc: 1.8,  dmg: 15, speed: 3.7, hp: 130, track: 0.9,  strafe: 0.5, focus: 0.45, bots: 5 },
  ];
  let diff = DIFFICULTY[2];

  // Maps: '1' wall (tall), '3' cover block, '2' crate (jumpable), '.' floor
  const MAPS = [
    { name: 'Foundry', fog: [0.70, 0.79, 0.92], floor: [[0.33, 0.36, 0.46], [0.36, 0.39, 0.50], [0.42, 0.46, 0.60]],
      color: { 1: [0.80, 0.83, 0.92], 2: [0.88, 0.60, 0.30], 3: [0.58, 0.46, 0.90] }, rows: [
      '111111111111111111111111', '1......1........1......1', '1......1........1......1', '1..22.....3..3.....22..1',
      '1..22..............22..1', '1.......333..333.......1', '111..1............1..111', '1....1....2..2....1....1',
      '1.........2..2.........1', '1..3................3..1', '1..3....22....22....3..1', '1..........22..........1',
      '1..........22..........1', '1..3....22....22....3..1', '1..3................3..1', '1.........2..2.........1',
      '1....1....2..2....1....1', '111..1............1..111', '1.......333..333.......1', '1..22..............22..1',
      '1..22.....3..3.....22..1', '1......1........1......1', '1......1........1......1', '111111111111111111111111'] },
    { name: 'Depot', fog: [0.78, 0.74, 0.68], floor: [[0.40, 0.38, 0.34], [0.43, 0.41, 0.37], [0.50, 0.47, 0.40]],
      color: { 1: [0.66, 0.60, 0.52], 2: [0.80, 0.55, 0.28], 3: [0.40, 0.56, 0.64] }, rows: [
      '111111111111111111111111', '1......................1', '1..22....3....3....22..1', '1..22..............22..1',
      '1......................1', '1..111111....111111....1', '1......................1', '1....2.....3.....2.....1',
      '1......................1', '1....111111..111111....1', '1......................1', '1..3.....22..22.....3..1',
      '1..3.....22..22.....3..1', '1......................1', '1....111111..111111....1', '1......................1',
      '1.....2.....3.....2....1', '1......................1', '1....111111....111111..1', '1......................1',
      '1..22....3....3....22..1', '1..22..............22..1', '1......................1', '111111111111111111111111'] },
    { name: 'Courtyard', fog: [0.86, 0.82, 0.74], floor: [[0.60, 0.54, 0.44], [0.63, 0.57, 0.47], [0.70, 0.63, 0.50]],
      color: { 1: [0.90, 0.82, 0.66], 2: [0.72, 0.50, 0.30], 3: [0.52, 0.64, 0.42] }, rows: [
      '111111111111111111111111', '1......................1', '1......................1', '1..1....3......3....1..1',
      '1......................1', '1......2........2......1', '1......................1', '1..3.....1....1.....3..1',
      '1......................1', '1....2.....33.....2....1', '1......................1', '1..1.......22.......1..1',
      '1..1.......22.......1..1', '1......................1', '1....2.....33.....2....1', '1......................1',
      '1..3.....1....1.....3..1', '1......................1', '1......2........2......1', '1......................1',
      '1..1....3......3....1..1', '1......................1', '1......................1', '111111111111111111111111'] },
  ];
  let mapIdx = 0, MAP = MAPS[0].rows, COLOR = MAPS[0].color;
  const MW = 24, MH = 24;
  const HEIGHT = { 1: 1.8, 2: 0.5, 3: 1.05 };
  const BOT_NAMES = ['Vex', 'Juno', 'Rook', 'Nyx', 'Bolt', 'Kite', 'Onyx', 'Fizz', 'Echo', 'Moss', 'Pike', 'Wren'];
  const BOT_COLORS = [[0.92, 0.30, 0.30], [0.95, 0.62, 0.18], [0.30, 0.80, 0.48], [0.35, 0.62, 1.0], [0.88, 0.36, 0.88]];

  const tile = (x, y) => (x < 0 || y < 0 || x >= MW || y >= MH ? '1' : MAP[y | 0][x | 0]);
  const heightAt = (x, y) => { const t = tile(x, y); return t === '.' ? 0 : HEIGHT[t]; };
  let OPEN = [];
  function computeOpen() { OPEN = []; for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (tile(x, y) === '.') OPEN.push([x + 0.5, y + 0.5]); }
  computeOpen();

  // ---------- Math ----------
  const M4 = {
    ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    persp(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    },
    trans(x, y, z) { const m = M4.ident(); m[12] = x; m[13] = y; m[14] = z; return m; },
    scale(x, y, z) { const m = M4.ident(); m[0] = x; m[5] = y; m[10] = z; return m; },
    rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
    rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
    rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    lookAt(e, t, u) {
      let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
      let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
      l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
    },
  };
  // Compose a chain of matrices left to right.
  const chain = (...ms) => ms.reduce((a, b) => M4.mul(a, b));

  // ---------- DOM / GL ----------
  const $ = id => document.getElementById(id);
  const glc = $('gl'), hudc = $('hud'), wrap = $('wrap'), overlay = $('overlay');
  const gl = glc.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false });
  let hud = hudc.getContext('2d');
  let VW = 960, VH = 540;

  if (!gl) {
    $('ovTitle').textContent = 'WebGL not available';
    $('ovText').textContent = 'Arena Rush needs WebGL. Try an up-to-date Chrome, Edge, Firefox or Safari with hardware acceleration on.';
    $('startBtn').style.display = 'none';
    return;
  }

  const VS = `
    attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;
    uniform mat4 uProj, uView, uModel; uniform vec3 uTint;
    varying vec3 vCol; varying vec3 vNor; varying vec3 vWorld; varying float vDist;
    void main() {
      vec4 w = uModel * vec4(aPos, 1.0);
      vWorld = w.xyz;
      vNor = (uModel * vec4(aNor, 0.0)).xyz;
      vCol = aCol * uTint;
      vec4 v = uView * w;
      vDist = length(v.xyz);
      gl_Position = uProj * v;
    }`;
  const FS = `
    precision mediump float;
    uniform vec3 uFogCol; uniform float uFogNear, uFogFar; uniform vec3 uSun;
    uniform float uEmissive, uGrid;
    varying vec3 vCol; varying vec3 vNor; varying vec3 vWorld; varying float vDist;
    void main() {
      vec3 n = normalize(vNor);
      float diff = max(dot(n, uSun), 0.0);
      float hemi = 0.5 + 0.5 * n.y;
      vec3 c = vCol * (0.42 + 0.25 * hemi + 0.5 * diff);
      vec3 a = abs(n);
      vec2 uv = a.y > 0.5 ? vWorld.xz : (a.x > 0.5 ? vWorld.zy : vWorld.xy);
      vec2 g = abs(fract(uv * 2.0) - 0.5);
      float line = smoothstep(0.46, 0.5, max(g.x, g.y));
      c *= 1.0 - 0.13 * line * uGrid;
      // Soft contact darkening near the floor.
      c *= mix(0.78, 1.0, clamp(vWorld.y * 3.0, 0.0, 1.0)) * (uGrid > 0.5 ? 1.0 : 1.0);
      c = mix(c, vCol, uEmissive);
      float f = clamp((vDist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
      gl_FragColor = vec4(mix(c, uFogCol, f * f), 1.0);
    }`;

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const A = { pos: gl.getAttribLocation(prog, 'aPos'), nor: gl.getAttribLocation(prog, 'aNor'), col: gl.getAttribLocation(prog, 'aCol') };
  const U = {};
  ['uProj', 'uView', 'uModel', 'uTint', 'uFogCol', 'uFogNear', 'uFogFar', 'uSun', 'uEmissive', 'uGrid'].forEach(n => (U[n] = gl.getUniformLocation(prog, n)));
  let FOG = MAPS[0].fog;
  const sun = [0.45, 0.8, 0.35]; { const l = Math.hypot(...sun); sun.forEach((v, i) => (sun[i] = v / l)); }
  gl.uniform3fv(U.uFogCol, FOG);
  gl.uniform3fv(U.uSun, sun);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);

  // ---------- Geometry ----------
  function boxVerts(v, x0, y0, z0, x1, y1, z1, c) {
    const sh = (k) => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
    const face = (p, n, col) => { for (const i of [0, 1, 2, 0, 2, 3]) v.push(p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], col[0], col[1], col[2]); };
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], sh(1.06));
    face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], sh(0.7));
    face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], sh(1));
    face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0], sh(0.96));
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], sh(0.98));
    face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], sh(0.94));
  }
  function makeMesh(data) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { buf, count: data.length / 9 };
  }
  function buildWorld() {
    const v = [];
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const t = tile(x, y);
      if (t === '.') {
        const centre = Math.abs(x - 11.5) < 3 && Math.abs(y - 11.5) < 3, fl = MAPS[mapIdx].floor;
        const c = centre ? fl[2] : ((x + y) % 2 ? fl[0] : fl[1]);
        v.push(...[x, 0, y, 0, 1, 0, ...c, x + 1, 0, y, 0, 1, 0, ...c, x + 1, 0, y + 1, 0, 1, 0, ...c,
          x, 0, y, 0, 1, 0, ...c, x + 1, 0, y + 1, 0, 1, 0, ...c, x, 0, y + 1, 0, 1, 0, ...c]);
      } else {
        const jitter = 0.94 + ((x * 7 + y * 13) % 5) * 0.025;
        const base = COLOR[t].map(k => k * jitter);
        const inset = t === '2' ? 0.04 : 0;
        boxVerts(v, x + inset, 0, y + inset, x + 1 - inset, HEIGHT[t], y + 1 - inset, base);
        if (t === '2') boxVerts(v, x + 0.02, HEIGHT[t] - 0.06, y + 0.02, x + 0.98, HEIGHT[t], y + 0.98, base.map(k => k * 0.8)); // crate lid trim
      }
    }
    return makeMesh(v);
  }
  let world = buildWorld();
  function setMap(i) {
    mapIdx = i; MAP = MAPS[i].rows; COLOR = MAPS[i].color; FOG = MAPS[i].fog;
    computeOpen();
    gl.deleteBuffer(world.buf); world = buildWorld();
    gl.uniform3fv(U.uFogCol, FOG);
  }
  const cubeData = []; boxVerts(cubeData, -0.5, -0.5, -0.5, 0.5, 0.5, 0.5, [1, 1, 1]);
  // Undo the per-face shading baked into the unit cube so tints stay exact on top faces.
  const cube = makeMesh(cubeData);

  function bindMesh(m) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.enableVertexAttribArray(A.pos); gl.vertexAttribPointer(A.pos, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(A.nor); gl.vertexAttribPointer(A.nor, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(A.col); gl.vertexAttribPointer(A.col, 3, gl.FLOAT, false, 36, 24);
  }
  function draw(mesh, model, tint, emissive = 0, grid = 0) {
    gl.uniformMatrix4fv(U.uModel, false, model);
    gl.uniform3fv(U.uTint, tint);
    gl.uniform1f(U.uEmissive, emissive);
    gl.uniform1f(U.uGrid, grid);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
  // Draw a cube part: parent matrix * translate(center) * scale(size)
  const part = (parent, cx, cy, cz, sx, sy, sz, tint, em = 0) => draw(cube, chain(parent, M4.trans(cx, cy, cz), M4.scale(sx, sy, sz)), tint, em);

  // ---------- Game state ----------
  let mode = 'menu'; // menu | playing | paused | roundEnd | matchEnd
  let matchType = 'ffa', classIdx = 0, matchClock = 0, showBoard = false;
  let P, enemies, pickups, particles, round, roundWins, botWins, roundClock, feed, flow, flowTimer, spawnTimer;
  let hitMarker = 0, headMarker = 0, damageFlash = 0, muzzle = 0, recoil = 0, dmgDirs = [];
  const keys = {};
  let mouseDown = false, sens = 1.2, firedThisPress = false;

  function newMatch() {
    matchType = $('matchType').value; classIdx = +$('classSel').value;
    const mi = +$('mapSel').value; if (mi !== mapIdx) setMap(mi);
    round = 1; roundWins = 0; botWins = 0; startRound();
  }
  function startRound() {
    const sp = farthestOpen([[12, 12]], 1)[0];
    const cls = CLASSES[classIdx];
    P = {
      x: sp[0], y: sp[1], z: 0, vx: 0, vy: 0, vz: 0, a: Math.atan2(12 - sp[1], 12 - sp[0]), pitch: 0,
      hp: cls.hp, maxHp: cls.hp, speed: cls.speed, loadout: [cls.primary, 4], slot: 0, weapon: cls.primary,
      ammo: WEAPONS.map(w => w.mag), reload: 0, fireCd: 0, kills: 0, deaths: 0, lastHurt: -99,
      bob: 0, ads: 0, slide: 0, slideLower: 0, swap: 0, landed: 0, dead: 0, killer: '', name: 'You',
    };
    enemies = []; feed = []; particles = []; dmgDirs = [];
    hitMarker = headMarker = damageFlash = muzzle = recoil = 0;
    pickups = [[2, 12], [22, 12], [12, 2], [12, 22]].map(([x, y]) => { const c = OPEN.slice().sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))[0]; return { x: c[0], y: c[1], respawn: 0 }; });
    roundClock = matchType === 'ffa' ? FFA_TIME : ROUND_TIME; spawnTimer = 0.5;
    if (matchType === 'ffa') {
      const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
      for (let i = 0; i < FFA_BOTS; i++) { spawnEnemy(); Object.assign(enemies[i], { name: names[i], color: BOT_COLORS[i % BOT_COLORS.length] }); }
    } else for (let i = 0; i < 3; i++) spawnEnemy();
    computeFlow();
  }
  function farthestOpen(points, n) {
    const scored = OPEN.map(c => ({ c, d: Math.min(...points.map(p => Math.hypot(c[0] - p[0], c[1] - p[1]))) + Math.random() * 3 }));
    scored.sort((a, b) => b.d - a.d);
    return scored.slice(0, n).map(s => s.c);
  }
  function spawnEnemy() {
    const cands = OPEN.filter(c => Math.hypot(c[0] - P.x, c[1] - P.y) > 9 && !los(c[0], 0.85, c[1], P.x, P.z + EYE, P.y) && !enemies.some(e => Math.hypot(e.x - c[0], e.y - c[1]) < 3));
    const pool = cands.length ? cands : OPEN;
    const [x, y] = pool[Math.floor(Math.random() * pool.length)];
    enemies.push({
      x, y, hp: diff.hp, maxHp: diff.hp, seen: 0, cd: 1 + Math.random(), strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0, face: 0,
      name: 'Bot ' + BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
      color: BOT_COLORS[Math.floor(Math.random() * BOT_COLORS.length)], flash: 0, hurt: 0, walk: Math.random() * 6, moving: false,
      kills: 0, deaths: 0, dead: 0, target: null,
    });
  }

  // Line of sight in 3D (map x, height, map y).
  function los(x0, h0, y0, x1, h1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0, h1 - h0), steps = Math.ceil(d / 0.08);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, h = h0 + (h1 - h0) * t;
      if (h < heightAt(x, y)) return false;
    }
    return true;
  }
  // March a ray through the world; returns distance to the first wall/floor hit.
  function rayWorld(o, d, max = 45) {
    for (let t = 0.05; t < max; t += 0.04) {
      const x = o[0] + d[0] * t, h = o[1] + d[1] * t, y = o[2] + d[2] * t;
      if (h <= 0 || h < heightAt(x, y)) return t;
    }
    return max;
  }
  function rayBox(o, d, min, max) {
    let t0 = -Infinity, t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < min[i] || o[i] > max[i]) return null; continue; }
      let a = (min[i] - o[i]) / d[i], b = (max[i] - o[i]) / d[i];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return null;
    }
    return t0 > 0 ? t0 : null;
  }

  function computeFlow() {
    flow = new Int16Array(MW * MH).fill(-1);
    const sx = P.x | 0, sy = P.y | 0;
    const q = [[sx, sy]]; flow[sy * MW + sx] = 0;
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (tile(nx, ny) !== '.' || flow[ny * MW + nx] >= 0) continue;
        flow[ny * MW + nx] = flow[y * MW + x] + 1; q.push([nx, ny]);
      }
    }
    flowTimer = 0.3;
  }

  // Ground height under a circle of radius r.
  function groundAt(x, y, r) {
    return Math.max(heightAt(x - r, y - r), heightAt(x + r, y - r), heightAt(x - r, y + r), heightAt(x + r, y + r));
  }
  function blocked(x, y, r, z) { return groundAt(x, y, r) > z + 0.05; }
  function tryMove(o, dx, dy, r, z) {
    let moved = false;
    if (!blocked(o.x + dx, o.y, r, z)) { o.x += dx; moved = true; }
    if (!blocked(o.x, o.y + dy, r, z)) { o.y += dy; moved = true; }
    return moved;
  }
  function addFeed(text, color) { feed.unshift({ text, color, t: 4 }); feed.length = Math.min(feed.length, 5); }
  function burst(x, h, y, color, n, speed = 3) {
    for (let i = 0; i < n; i++) particles.push({ x, h, y, vx: (Math.random() - 0.5) * speed, vh: Math.random() * speed * 0.8, vy: (Math.random() - 0.5) * speed, t: 0.4 + Math.random() * 0.4, c: color, s: 0.03 + Math.random() * 0.04 });
  }

  // ---------- Update ----------
  function camDir(pitchExtra = 0, spread = 0) {
    const p = P.pitch + pitchExtra;
    let d = [Math.cos(p) * Math.cos(P.a), Math.sin(p), Math.cos(p) * Math.sin(P.a)];
    if (spread > 0) {
      const right = [-Math.sin(P.a), 0, Math.cos(P.a)];
      const up = [right[1] * d[2] - right[2] * d[1], right[2] * d[0] - right[0] * d[2], right[0] * d[1] - right[1] * d[0]];
      const r1 = (Math.random() * 2 - 1) * spread, r2 = (Math.random() * 2 - 1) * spread;
      d = [d[0] + right[0] * r1 + up[0] * r2, d[1] + right[1] * r1 + up[1] * r2, d[2] + right[2] * r1 + up[2] * r2];
      const l = Math.hypot(...d); d = d.map(k => k / l);
    }
    return d;
  }

  function update(dt) {
    if (mode !== 'playing') return;
    roundClock -= dt;
    if (roundClock <= 0) return matchType === 'ffa' ? endFFA("Time's up!") : endRound(false, "Time's up!");
    const W = WEAPONS[P.weapon];
    if (P.dead > 0) {
      P.dead -= dt;
      if (P.dead <= 0) respawnPlayer();
      updateEnemies(dt); tickEffects(dt);
      return;
    }

    if (keys.ArrowLeft) P.a -= 2.4 * dt;
    if (keys.ArrowRight) P.a += 2.4 * dt;
    if (keys.ArrowUp) P.pitch = Math.min(1.45, P.pitch + 1.6 * dt);
    if (keys.ArrowDown) P.pitch = Math.max(-1.45, P.pitch - 1.6 * dt);

    // Movement
    const fx0 = Math.cos(P.a), fy0 = Math.sin(P.a);
    let fx = 0, fy = 0;
    if (keys.KeyW) { fx += fx0; fy += fy0; }
    if (keys.KeyS) { fx -= fx0; fy -= fy0; }
    if (keys.KeyA) { fx += fy0; fy -= fx0; }
    if (keys.KeyD) { fx -= fy0; fy += fx0; }
    const len = Math.hypot(fx, fy);
    const ground = groundAt(P.x, P.y, PR);
    const grounded = P.z <= ground + 0.001;
    const sprint = (keys.ShiftLeft || keys.ShiftRight) && keys.KeyW && P.ads < 0.5;
    let maxSpeed = (sprint ? 6.4 : 4.5) * (P.ads > 0.5 ? 0.6 : 1) * P.speed;
    if (P.slide > 0) maxSpeed = 9.5;
    // Holding jump as you land keeps your momentum (bunny hop).
    const hopping = grounded && keys.Space;
    if (grounded) {
      const accel = P.slide > 0 ? 4 : 40;
      if (len > 0) { P.vx += fx / len * accel * dt; P.vy += fy / len * accel * dt; }
      const sp = Math.hypot(P.vx, P.vy);
      if (sp > maxSpeed && !hopping) { const k = Math.max(maxSpeed / sp, 1 - 6 * dt); P.vx *= k; P.vy *= k; }
      if ((len === 0 || P.slide > 0) && !hopping) { const f = Math.max(0, 1 - (P.slide > 0 ? 1.6 : 12) * dt); P.vx *= f; P.vy *= f; }
    } else if (len > 0) {
      // Air strafing: you can only add speed sideways to your current motion, so turning while strafing builds speed.
      const wx = fx / len, wy = fy / len, cur = P.vx * wx + P.vy * wy, add = AIR_CAP - cur;
      if (add > 0) { const k = Math.min(AIR_ACCEL * dt, add); P.vx += wx * k; P.vy += wy * k; }
    }
    const spd = Math.hypot(P.vx, P.vy);
    if (spd > MAX_AIR_SPEED) { P.vx *= MAX_AIR_SPEED / spd; P.vy *= MAX_AIR_SPEED / spd; }
    tryMove(P, P.vx * dt, P.vy * dt, PR, P.z);
    const horiz = Math.hypot(P.vx, P.vy);
    const moving = horiz > 0.6;
    if (moving && grounded) P.bob += dt * horiz * 2.3;

    // Slide: a speed burst while sprinting, then friction takes over.
    P.slide = Math.max(0, P.slide - dt);
    if ((keys.KeyC || keys.ControlLeft) && grounded && sprint && P.slide <= 0 && horiz > 4) {
      P.slide = 0.75; const boost = 1.45; P.vx *= boost; P.vy *= boost; keys.KeyC = keys.ControlLeft = false;
    }
    P.slideLower += ((P.slide > 0 ? 0.25 : 0) - P.slideLower) * Math.min(1, dt * 12);

    // Vertical
    if (keys.Space && grounded) { P.vz = JUMP_V; Sfx.play('jump'); }
    P.vz -= GRAVITY * dt;
    P.z += P.vz * dt;
    const g2 = groundAt(P.x, P.y, PR);
    if (P.z <= g2) { if (P.vz < -4) P.landed = 0.12; P.z = g2; P.vz = 0; }
    P.landed = Math.max(0, P.landed - dt);

    // Aim down sights
    const wantAds = mouseRight && P.reload <= 0 && P.swap <= 0;
    P.ads += ((wantAds ? 1 : 0) - P.ads) * Math.min(1, dt * 14);

    // Weapon timers
    P.fireCd -= dt; P.swap = Math.max(0, P.swap - dt);
    recoil = Math.max(0, recoil - dt * 7); muzzle = Math.max(0, muzzle - dt);
    if (P.pitchKick) { const r = Math.min(P.pitchKick, dt * 0.25); P.pitch -= r * 0.6; P.pitchKick -= r; }
    if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) P.ammo[P.weapon] = W.mag; }
    else if (keys.KeyR && P.ammo[P.weapon] < W.mag) startReload();
    const trigger = mouseDown && (W.auto || !firedThisPress);
    if (trigger && P.fireCd <= 0 && P.reload <= 0 && P.swap <= 0) {
      if (P.ammo[P.weapon] > 0) { shoot(moving, grounded); firedThisPress = true; } else startReload();
    }

    if (performance.now() / 1000 - P.lastHurt > 4 && P.hp < P.maxHp) P.hp = Math.min(P.maxHp, P.hp + 12 * dt);

    for (const pk of pickups) {
      if (pk.respawn > 0) { pk.respawn -= dt; continue; }
      if (Math.hypot(pk.x - P.x, pk.y - P.y) < 0.6 && P.z < 0.3 && P.hp < P.maxHp) {
        P.hp = Math.min(P.maxHp, P.hp + 40); pk.respawn = 15; addFeed('+40 health', '#4ade80'); Sfx.play('power');
      }
    }

    flowTimer -= dt; if (flowTimer <= 0) computeFlow();
    updateEnemies(dt);
    if (mode !== 'playing') return;
    if (matchType === 'rounds' && enemies.length < diff.bots) { spawnTimer -= dt; if (spawnTimer <= 0) { spawnEnemy(); spawnTimer = 1.6; } }
    tickEffects(dt);
  }
  function tickEffects(dt) {
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vh -= 9 * dt; p.h += p.vh * dt; if (p.h < 0) { p.h = 0; p.vh *= -0.3; } p.t -= dt; }
    particles = particles.filter(p => p.t > 0);
    feed.forEach(f => (f.t -= dt)); feed = feed.filter(f => f.t > 0);
    dmgDirs.forEach(d => (d.t -= dt)); dmgDirs = dmgDirs.filter(d => d.t > 0);
    hitMarker = Math.max(0, hitMarker - dt); headMarker = Math.max(0, headMarker - dt); damageFlash = Math.max(0, damageFlash - dt * 1.5);
  }

  function startReload() {
    if (P.reload > 0) return;
    P.reload = WEAPONS[P.weapon].reload; Sfx.play('reload');
  }
  function switchWeapon(slot) {
    if (mode !== 'playing' || P.dead > 0 || slot === P.slot) return;
    P.slot = slot; P.weapon = P.loadout[slot]; P.reload = 0; P.swap = 0.35; P.fireCd = 0; firedThisPress = true;
    Sfx.play('click');
  }

  function shoot(moving, grounded) {
    const W = WEAPONS[P.weapon];
    P.ammo[P.weapon]--; P.fireCd = W.interval; muzzle = 0.05; recoil = 1;
    let spread = W.hip;
    if (moving) spread = Math.max(spread, W.move);
    if (!grounded) spread = Math.max(spread, W.air);
    spread *= 1 - P.ads * (1 - W.adsMul);
    if (P.ads > 0.9 && W.scope) spread = 0;
    const o = [P.x, P.z + EYE - P.slideLower, P.y];
    Sfx.play('shoot');
    P.pitch += W.kick; P.pitchKick = (P.pitchKick || 0) + W.kick;
    const pellets = W.pellets || 1, hits = new Map();
    for (let k = 0; k < pellets; k++) {
      const d = camDir(0, spread);
      const wallT = rayWorld(o, d);
      let best = null, bestT = wallT, head = false;
      for (const e of enemies) {
        if (e.dead) continue;
        const th = rayBox(o, d, [e.x - 0.14, 0.76, e.y - 0.14], [e.x + 0.14, 1.02, e.y + 0.14]);
        const tb = rayBox(o, d, [e.x - 0.22, 0, e.y - 0.22], [e.x + 0.22, 0.78, e.y + 0.22]);
        if (th !== null && th < bestT) { bestT = th; best = e; head = true; }
        if (tb !== null && tb < bestT) { bestT = tb; best = e; head = false; }
      }
      const hx = o[0] + d[0] * bestT, hh = o[1] + d[1] * bestT, hy = o[2] + d[2] * bestT;
      if (!best) { if (k < 3) burst(hx, hh, hy, [1, 0.9, 0.6], pellets > 1 ? 2 : 5, 2); continue; }
      const fall = W.falloff ? Math.max(0.25, Math.min(1, 1 - (bestT - 3) / 9)) : 1;
      const h = hits.get(best) || { dmg: 0, head: false };
      h.dmg += W.dmg * (head ? W.headMul : 1) * fall; h.head = h.head || head;
      hits.set(best, h);
      burst(hx, hh, hy, best.color, pellets > 1 ? 2 : 6, 2.5);
    }
    for (const [e, h] of hits) {
      hitMarker = 0.15; if (h.head) headMarker = 0.25;
      Sfx.play('hit');
      damageBot(e, h.dmg, P, h.head, W.name);
    }
  }
  // Applies damage to a bot from the player or another bot; handles kills, the feed and respawns.
  function damageBot(e, dmg, by, head, weapon) {
    if (e.dead) return;
    e.hp -= dmg; e.hurt = 0.12;
    if (by !== P && !e.target) e.target = by;
    if (e.hp > 0) return;
    by.kills++; e.deaths++;
    burst(e.x, 0.5, e.y, e.color, 26, 4);
    if (by === P) {
      hitMarker = 0.3; Sfx.play('kill');
      addFeed(`You ${head ? 'headshot' : 'eliminated'} ${e.name} [${weapon}]`, '#ffb547');
    } else addFeed(`${by.name} eliminated ${e.name}`, '#aab3d6');
    if (matchType === 'ffa') {
      e.dead = 2.5; e.target = null;
      if (by.kills >= FFA_TARGET) return endFFA(`${by === P ? 'You' : by.name} reached ${FFA_TARGET} kills.`);
    } else {
      enemies.splice(enemies.indexOf(e), 1);
      if (by === P && P.kills >= KILL_TARGET) endRound(true, `${KILL_TARGET} kills reached!`);
    }
  }
  function respawnPlayer() {
    const sp = farthestOpen(enemies.filter(e => !e.dead).map(e => [e.x, e.y]).concat([[12, 12]]), 1)[0];
    Object.assign(P, { x: sp[0], y: sp[1], z: 0, vx: 0, vy: 0, vz: 0, hp: P.maxHp, dead: 0, reload: 0, ammo: WEAPONS.map(w => w.mag), slot: 0, weapon: P.loadout[0], a: Math.atan2(12 - sp[1], 12 - sp[0]), pitch: 0 });
    computeFlow();
  }
  function respawnBot(e) {
    const others = [[P.x, P.y], ...enemies.filter(o => o !== e && !o.dead).map(o => [o.x, o.y])];
    const sp = farthestOpen(others, 4)[Math.floor(Math.random() * 4)];
    Object.assign(e, { x: sp[0], y: sp[1], hp: diff.hp, dead: 0, seen: 0, cd: 1 + Math.random(), target: null });
  }
  function endFFA(reason) {
    if (mode !== 'playing') return;
    mouseDown = false; mouseRight = false;
    mode = 'matchEnd';
    if (document.pointerLockElement) document.exitPointerLock();
    const table = [P, ...enemies].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const place = table.indexOf(P) + 1;
    Sfx.play(place === 1 ? 'win' : 'lose');
    const ord = ['', '1st', '2nd', '3rd'][place] || place + 'th';
    showOverlay(place === 1 ? 'Victory!' : `You placed ${ord}`, `${reason} Your score: ${P.kills} kills, ${P.deaths} deaths (K/D ${(P.kills / Math.max(1, P.deaths)).toFixed(2)}). Leader: ${table[0].name} with ${table[0].kills}.`, 'Play again');
  }

  function updateEnemies(dt) {
    const pMoving = Math.hypot(P.vx, P.vy) > 1;
    const peye = P.z + EYE - P.slideLower;
    for (const e of enemies) {
      if (e.dead) { e.dead -= dt; if (e.dead <= 0) respawnBot(e); continue; }
      e.flash = Math.max(0, e.flash - dt); e.hurt = Math.max(0, e.hurt - dt);
      // Pick a target: the player, or in free-for-all the closest visible combatant.
      let tgt = null, tdist = Infinity, teye = 0;
      const consider = (o, ox, oy, oeye) => {
        const d = Math.hypot(ox - e.x, oy - e.y);
        // Keep fighting whoever shot us; harder bots also go for the player first.
        const bias = (o === e.target ? 0.6 : 1) * (o === P ? diff.focus : 1);
        if (d * bias < tdist && d < 16 && los(e.x, 0.85, e.y, ox, oeye, oy)) { tgt = o; tdist = d * bias; teye = oeye; }
      };
      if (P.dead <= 0) consider(P, P.x, P.y, peye);
      if (matchType === 'ffa') for (const o of enemies) if (o !== e && !o.dead) consider(o, o.x, o.y, 0.85);
      if (e.target && e.target.dead) e.target = null;
      // Reaction time: a bot must see the same target for a moment before it can shoot.
      if (tgt !== e.lastTgt) { e.lastTgt = tgt; e.seen = 0; }
      if (tgt) e.seen += dt;
      let mx = 0, my = 0;
      if (tgt) {
        const tx = tgt === P ? P.x : tgt.x, ty = tgt === P ? P.y : tgt.y;
        const dx = tx - e.x, dy = ty - e.y, dist = Math.hypot(dx, dy);
        e.face = Math.atan2(dx, dy);
        e.strafeT -= dt;
        if (e.strafeT <= 0) { e.strafe *= -1; e.strafeT = diff.strafe * (0.4 + Math.random() * 0.9); }
        const nx = dx / dist, ny = dy / dist;
        const approach = dist > 5 ? 0.7 : dist < 2.5 ? -0.5 : 0;
        mx = -ny * e.strafe * 0.8 + nx * approach; my = nx * e.strafe * 0.8 + ny * approach;
        e.cd -= dt;
        if (e.cd <= 0 && e.seen >= diff.react) {
          e.cd = diff.fire * (0.8 + Math.random() * 0.5); e.flash = 0.07;
          const near = Math.hypot(P.x - e.x, P.y - e.y);
          if (near < 9) Sfx.play('enemyShot');
          if (tgt === P) {
            const evade = (pMoving ? diff.track : 1) * (P.z > 0.05 ? 0.55 + diff.track * 0.35 : 1) * (P.slide > 0 ? 0.5 : 1) * (Math.hypot(P.vx, P.vy) > 7 ? 0.55 + diff.track * 0.3 : 1);
            const chance = Math.min(0.95, Math.max(0.08, 0.62 - dist * 0.035) * diff.acc * evade);
            if (Math.random() < chance) {
              const dmg = diff.dmg + Math.floor(Math.random() * 4) + (Math.random() < 0.08 * diff.acc ? diff.dmg : 0); // occasional headshot
              P.hp -= dmg; P.lastHurt = performance.now() / 1000; damageFlash = 0.6;
              dmgDirs.push({ ang: Math.atan2(e.y - P.y, e.x - P.x), t: 1.2 });
              Sfx.play('hurt');
              if (P.hp <= 0) {
                P.hp = 0; e.kills++; P.deaths++;
                addFeed(`${e.name} eliminated you`, '#f87171');
                if (matchType === 'ffa') {
                  P.dead = 3; P.killer = e.name; mouseDown = false; Sfx.play('lose');
                  if (e.kills >= FFA_TARGET) return endFFA(`${e.name} reached ${FFA_TARGET} kills.`);
                } else { endRound(false, `Eliminated by ${e.name}.`); return; }
              }
            }
          } else if (Math.random() < Math.max(0.15, 0.65 - dist * 0.04)) {
            damageBot(tgt, diff.dmg + Math.floor(Math.random() * 5), e, false, 'rifle');
            if (mode !== 'playing') return;
          }
        }
      } else {
        const cx = e.x | 0, cy = e.y | 0;
        let best = flow[cy * MW + cx], tx = e.x, ty = e.y;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const v = flow[(cy + oy) * MW + cx + ox];
          if (v >= 0 && (best < 0 || v < best)) { best = v; tx = cx + ox + 0.5; ty = cy + oy + 0.5; }
        }
        const l = Math.hypot(tx - e.x, ty - e.y) || 1;
        mx = (tx - e.x) / l; my = (ty - e.y) / l;
        if (mx || my) e.face = Math.atan2(mx, my);
        e.cd = Math.max(e.cd, 0.45);
      }
      for (const o of enemies) if (o !== e && !o.dead) { const d = Math.hypot(e.x - o.x, e.y - o.y); if (d < 0.7 && d > 0) { mx += (e.x - o.x) / d; my += (e.y - o.y) / d; } }
      e.moving = tryMove(e, mx * diff.speed * dt, my * diff.speed * dt, 0.25, 0) && (mx || my);
      if (e.moving) e.walk += dt * 10;
    }
  }

  function endRound(won, reason) {
    if (won) roundWins++; else botWins++;
    mouseDown = false; mouseRight = false;
    const over = roundWins >= ROUNDS_TO_WIN || botWins >= ROUNDS_TO_WIN;
    mode = over ? 'matchEnd' : 'roundEnd';
    if (document.pointerLockElement) document.exitPointerLock();
    Sfx.play(won ? 'win' : 'lose');
    showOverlay(
      over ? (roundWins > botWins ? 'Victory!' : 'Defeat') : (won ? `Round ${round} won` : `Round ${round} lost`),
      `${reason} Kills this round: ${P.kills}/${KILL_TARGET}. Match score: You ${roundWins} – ${botWins} Bots.`,
      over ? 'Play again' : `Start round ${round + 1}`);
  }
  function showOverlay(t, txt, btn) { const su = document.querySelector('.setup'); if (su) su.style.display = mode === 'matchEnd' || mode === 'menu' ? '' : 'none'; $('ovTitle').textContent = t; $('ovText').textContent = txt; $('startBtn').textContent = btn; overlay.classList.remove('hidden'); }

  // ---------- Rendering ----------
  function resize() {
    const r = Math.min(window.devicePixelRatio || 1, 2);
    VW = wrap.clientWidth; VH = wrap.clientHeight;
    glc.width = Math.round(VW * r); glc.height = Math.round(VH * r);
    hud = HiDPI.setup(hudc, VW, VH);
    hudc.style.width = '100%'; hudc.style.height = '100%';
  }
  window.addEventListener('resize', resize);

  function render() {
    gl.viewport(0, 0, glc.width, glc.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const W = WEAPONS[P.weapon];
    const fov = (BASE_FOV + (W.adsFov - BASE_FOV) * P.ads + (P.slide > 0 ? 6 : 0)) * Math.PI / 180;
    const aspect = glc.width / glc.height;
    const eyeH = P.z + EYE - P.slideLower - P.landed * 0.4 + Math.sin(P.bob * 2) * 0.012 * (1 - P.ads);
    const eye = [P.x, eyeH, P.y];
    const d = camDir();
    gl.uniformMatrix4fv(U.uProj, false, M4.persp(fov, aspect, 0.03, 80));
    gl.uniformMatrix4fv(U.uView, false, M4.lookAt(eye, [eye[0] + d[0], eye[1] + d[1], eye[2] + d[2]], [0, 1, 0]));
    gl.uniform1f(U.uFogNear, 9); gl.uniform1f(U.uFogFar, 34);

    bindMesh(world);
    draw(world, M4.ident(), [1, 1, 1], 0, 1);

    bindMesh(cube);
    const t = performance.now() / 1000;
    for (const pk of pickups) {
      if (pk.respawn > 0) continue;
      const base = chain(M4.trans(pk.x, 0.3 + Math.sin(t * 3) * 0.05, pk.y), M4.rotY(t * 1.5));
      part(base, 0, 0, 0, 0.3, 0.3, 0.3, [0.92, 0.97, 0.94]);
      part(base, 0, 0, 0.151, 0.08, 0.22, 0.01, [0.13, 0.77, 0.37], 0.6);
      part(base, 0, 0, 0.151, 0.22, 0.08, 0.01, [0.13, 0.77, 0.37], 0.6);
      part(base, 0, 0, -0.151, 0.08, 0.22, 0.01, [0.13, 0.77, 0.37], 0.6);
      part(base, 0, 0, -0.151, 0.22, 0.08, 0.01, [0.13, 0.77, 0.37], 0.6);
    }
    for (const e of enemies) if (!e.dead) drawBot(e);
    for (const p of particles) part(M4.ident(), p.x, p.h, p.y, p.s, p.s, p.s, p.c, 0.8);

    // First-person weapon, drawn in view space on top of the world.
    if (!(W.scope && P.ads > 0.85) && P.dead <= 0) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(U.uProj, false, M4.persp(60 * Math.PI / 180, aspect, 0.01, 10));
      gl.uniformMatrix4fv(U.uView, false, M4.ident());
      gl.uniform1f(U.uFogNear, 100); gl.uniform1f(U.uFogFar, 200);
      drawViewModel(W);
    }
    drawHUD(W);
  }

  function drawBot(e) {
    const tint = c => (e.hurt > 0 ? [1, 1, 1] : c);
    const dark = e.color.map(k => k * 0.45), body = e.color;
    const base = chain(M4.trans(e.x, 0, e.y), M4.rotY(e.face));
    // Blob shadow
    part(base, 0, 0.005, 0, 0.5, 0.01, 0.5, [0.15, 0.16, 0.22]);
    const swing = e.moving ? Math.sin(e.walk) * 0.55 : 0;
    for (const [side, s] of [[-1, swing], [1, -swing]]) {
      const hip = chain(base, M4.trans(side * 0.09, 0.42, 0), M4.rotX(s));
      part(hip, 0, -0.21, 0, 0.13, 0.42, 0.14, tint(dark));
    }
    part(base, 0, 0.6, 0, 0.36, 0.38, 0.22, tint(body));
    part(base, 0, 0.6, 0.111, 0.2, 0.1, 0.01, tint(body.map(k => Math.min(1, k * 1.25))));
    part(base, 0, 0.89, 0, 0.24, 0.24, 0.24, tint([0.93, 0.80, 0.68]));
    part(base, 0, 0.9, 0.121, 0.2, 0.06, 0.01, tint([0.1, 0.12, 0.18]), 0.2);
    // Arms and gun pointing forward
    part(base, -0.2, 0.66, 0.1, 0.1, 0.1, 0.3, tint(body));
    part(base, 0.2, 0.66, 0.1, 0.1, 0.1, 0.3, tint(body));
    part(base, 0.08, 0.68, 0.32, 0.07, 0.09, 0.42, tint([0.18, 0.19, 0.23]));
    if (e.flash > 0) part(base, 0.08, 0.68, 0.58, 0.12, 0.12, 0.12, [1, 0.9, 0.45], 1);
    if (e.hp < 100) {
      // Health bar facing the camera.
      const hb = chain(M4.trans(e.x, 1.18, e.y), M4.rotY(Math.atan2(P.x - e.x, P.y - e.y)));
      part(hb, 0, 0, 0, 0.5, 0.05, 0.01, [0.1, 0.1, 0.12], 1);
      const w = 0.5 * Math.max(0, e.hp) / 100;
      part(hb, -0.25 + w / 2, 0, 0.006, w, 0.05, 0.01, [0.97, 0.35, 0.35], 1);
    }
  }

  function drawViewModel(W) {
    const ads = P.ads, sprintTilt = (keys.ShiftLeft || keys.ShiftRight) && keys.KeyW && ads < 0.5 ? 1 : 0;
    const bx = Math.sin(P.bob) * 0.012 * (1 - ads), by = -Math.abs(Math.cos(P.bob)) * 0.01 * (1 - ads);
    const reloadDip = P.reload > 0 ? Math.sin(Math.min(1, (W.reload - P.reload) / W.reload) * Math.PI) : 0;
    const swapDip = P.swap / 0.35;
    const hipPos = [0.2, -0.2, -0.42], adsPos = [0, -0.082, -0.46];
    const pos = hipPos.map((h, i) => h + (adsPos[i] - h) * ads);
    const m = chain(
      M4.trans(pos[0] + bx, pos[1] + by - reloadDip * 0.12 - swapDip * 0.2 - sprintTilt * 0.03, pos[2] + recoil * 0.05),
      M4.rotY(sprintTilt * 0.5), M4.rotX(recoil * 0.08 - reloadDip * 0.6), M4.rotZ(reloadDip * 0.3));
    const metal = [0.24, 0.26, 0.31], dark = [0.12, 0.13, 0.16], accent = W.scope ? [0.33, 0.45, 0.3] : [1.0, 0.71, 0.28];
    if (W.model === 'smg') {
      part(m, 0, 0, -0.02, 0.07, 0.09, 0.3, metal);
      part(m, 0, 0.012, -0.22, 0.03, 0.03, 0.12, dark);
      part(m, 0, -0.12, -0.06, 0.045, 0.18, 0.05, dark);     // long mag
      part(m, 0, -0.06, 0.08, 0.05, 0.1, 0.06, dark);
      part(m, 0, 0.0, 0.18, 0.03, 0.05, 0.12, dark);         // wire stock
      part(m, 0, 0.06, -0.04, 0.02, 0.03, 0.08, dark);
      part(m, 0.036, 0, -0.06, 0.006, 0.04, 0.12, [0.35, 0.82, 1.0], 0.4);
      if (muzzle > 0) part(m, 0, 0.012, -0.3, 0.08, 0.08, 0.08, [1, 0.88, 0.45], 1);
    } else if (W.model === 'shotgun') {
      part(m, 0, 0, 0, 0.08, 0.09, 0.4, [0.42, 0.28, 0.18]);  // wood body
      part(m, 0, 0.02, -0.32, 0.05, 0.05, 0.36, dark);        // barrel
      part(m, 0, -0.035, -0.26, 0.065, 0.05, 0.16, [0.36, 0.24, 0.15]); // pump
      part(m, 0, -0.05, 0.12, 0.055, 0.11, 0.07, dark);
      part(m, 0, 0.0, 0.27, 0.07, 0.1, 0.16, [0.42, 0.28, 0.18]);
      part(m, 0, 0.055, -0.46, 0.01, 0.02, 0.01, [1, 0.3, 0.3], 1);
      if (muzzle > 0) part(m, 0, 0.02, -0.54, 0.14, 0.14, 0.12, [1, 0.85, 0.4], 1);
    } else if (W.model === 'pistol') {
      part(m, 0, 0.02, -0.08, 0.05, 0.06, 0.2, metal);
      part(m, 0, -0.06, 0.0, 0.045, 0.12, 0.06, dark);
      part(m, 0, 0.056, -0.16, 0.01, 0.015, 0.01, [1, 0.6, 0.2], 1);
      part(m, 0, 0.056, 0.0, 0.03, 0.015, 0.01, dark);
      if (muzzle > 0) part(m, 0, 0.02, -0.22, 0.07, 0.07, 0.07, [1, 0.88, 0.45], 1);
    } else if (!W.scope) {
      part(m, 0, 0, 0, 0.07, 0.09, 0.42, metal);
      part(m, 0, 0.012, -0.3, 0.028, 0.028, 0.2, dark);
      part(m, 0, -0.09, -0.04, 0.05, 0.13, 0.07, dark);       // magazine
      part(m, 0, -0.06, 0.12, 0.05, 0.1, 0.06, dark);         // grip
      part(m, 0, 0.0, 0.25, 0.06, 0.08, 0.14, metal);         // stock
      part(m, 0, 0.06, -0.02, 0.025, 0.035, 0.12, dark);      // sight rail
      part(m, 0, 0.082, -0.02, 0.012, 0.012, 0.012, [1, 0.3, 0.3], 1); // red dot
      part(m, 0.036, 0, -0.08, 0.006, 0.04, 0.16, accent, 0.3);
      if (muzzle > 0) part(m, 0, 0.012, -0.44, 0.09, 0.09, 0.09, [1, 0.88, 0.45], 1);
    } else {
      part(m, 0, 0, 0, 0.06, 0.08, 0.5, accent);
      part(m, 0, 0.012, -0.4, 0.026, 0.026, 0.35, dark);
      part(m, 0, 0.08, -0.02, 0.05, 0.05, 0.22, dark);        // scope
      part(m, 0, 0.08, -0.135, 0.06, 0.06, 0.02, metal);
      part(m, 0, -0.07, 0.1, 0.045, 0.1, 0.06, dark);
      part(m, 0, -0.01, 0.3, 0.06, 0.1, 0.16, accent);
      if (muzzle > 0) part(m, 0, 0.012, -0.6, 0.1, 0.1, 0.1, [1, 0.88, 0.45], 1);
    }
    // Hands
    part(m, 0.0, -0.07, 0.1, 0.07, 0.07, 0.08, [0.93, 0.80, 0.68]);
    part(m, -0.02, -0.04, -0.16, 0.07, 0.06, 0.08, [0.93, 0.80, 0.68]);
  }

  function drawHUD(W) {
    const ctx = hud, w = VW, h = VH, cx = w / 2, cy = h / 2;
    ctx.clearRect(0, 0, w, h);

    // Sniper scope overlay
    if (W.scope && P.ads > 0.85) {
      const r = Math.min(w, h) * 0.42;
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(cx, cy, r, 0, Math.PI * 2, true); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
      ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(cx, cy, 2, 0, Math.PI * 2); ctx.fill();
    }

    if (damageFlash > 0) {
      const g = ctx.createRadialGradient(cx, cy, h * 0.3, cx, cy, h * 0.9);
      g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(255,0,0,${0.4 * damageFlash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    if (P.hp < 30) { ctx.fillStyle = `rgba(200,0,0,${0.1 + 0.06 * Math.sin(performance.now() / 150)})`; ctx.fillRect(0, 0, w, h); }

    // Damage direction arcs
    for (const d of dmgDirs) {
      const rel = d.ang - P.a - Math.PI / 2;
      ctx.strokeStyle = `rgba(255,60,60,${Math.min(1, d.t)})`; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(cx, cy, 90, rel - 0.35, rel + 0.35); ctx.stroke();
    }

    // Crosshair: gap shows current spread
    if (!(W.scope && P.ads > 0.85) && P.ads < 0.6) {
      const moving = Math.hypot(P.vx, P.vy) > 0.6, air = P.z > groundAt(P.x, P.y, PR) + 0.01;
      let spread = W.hip; if (moving) spread = Math.max(spread, W.move); if (air) spread = Math.max(spread, W.air);
      const gap = 5 + spread * 300 + recoil * 6;
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,.5)';
      const lines = () => { ctx.beginPath(); ctx.moveTo(cx - gap - 9, cy); ctx.lineTo(cx - gap, cy); ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + 9, cy); ctx.moveTo(cx, cy - gap - 9); ctx.lineTo(cx, cy - gap); ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + 9); ctx.stroke(); };
      ctx.lineWidth = 4; lines(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; lines();
      ctx.fillStyle = '#fff'; ctx.fillRect(cx - 1, cy - 1, 2, 2);
    }
    if (hitMarker > 0) {
      ctx.strokeStyle = headMarker > 0 ? '#ffcc33' : (hitMarker > 0.15 ? '#ff4d4d' : '#fff'); ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.moveTo(cx + sx * 6, cy + sy * 6); ctx.lineTo(cx + sx * 14, cy + sy * 14); }
      ctx.stroke();
    }

    // Health
    const panel = (x, y, ww, hh) => { ctx.fillStyle = 'rgba(10,12,24,.55)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, ww, hh, 8) : ctx.rect(x, y, ww, hh); ctx.fill(); };
    panel(18, h - 58, 230, 40);
    ctx.fillStyle = '#2a2f45'; ctx.fillRect(66, h - 44, 168, 12);
    ctx.fillStyle = P.hp > 50 ? '#4ade80' : P.hp > 25 ? '#facc15' : '#f87171';
    ctx.fillRect(66, h - 44, 168 * P.hp / P.maxHp, 12);
    ctx.fillStyle = '#fff'; ctx.font = '700 18px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(Math.ceil(P.hp), 28, h - 38);

    // Ammo + weapon
    panel(w - 230, h - 70, 212, 52);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(P.reload > 0 ? '…' : P.ammo[P.weapon], w - 92, h - 44);
    ctx.font = '600 15px system-ui, sans-serif'; ctx.fillStyle = '#aab3d6';
    ctx.fillText(`/ ${W.mag}`, w - 34, h - 42);
    ctx.font = '600 12px system-ui, sans-serif'; ctx.fillStyle = '#ffb547';
    ctx.fillText(P.reload > 0 ? 'RELOADING' : W.name.toUpperCase(), w - 34, h - 24);
    // Weapon slots
    P.loadout.forEach((wi, i) => {
      ctx.fillStyle = i === P.slot ? 'rgba(255,181,71,.9)' : 'rgba(10,12,24,.55)';
      ctx.fillRect(w - 230 + i * 50, h - 100, 44, 24);
      ctx.fillStyle = i === P.slot ? '#1a1200' : '#ccd';
      ctx.textAlign = 'center'; ctx.font = '700 12px system-ui';
      ctx.fillText(`${i + 1} ${WEAPONS[wi].short}`, w - 208 + i * 50, h - 88);
    });
    // Speedometer helps when learning to air-strafe.
    const spd = Math.hypot(P.vx, P.vy);
    ctx.textAlign = 'left'; ctx.font = '600 12px system-ui'; ctx.fillStyle = spd > 7 ? '#5ad1ff' : '#9aa3c7';
    ctx.fillText(`${(spd * 3.6).toFixed(0)} km/h`, 28, h - 70);

    // Top bar
    ctx.textAlign = 'center';
    panel(cx - 150, 12, 300, 50);
    ctx.fillStyle = '#ffb547'; ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(`${P.kills} / ${matchType === 'ffa' ? FFA_TARGET : KILL_TARGET}`, cx - 70, 32);
    const tl = Math.max(0, Math.ceil(roundClock));
    ctx.fillStyle = tl <= 15 ? '#f87171' : '#fff';
    ctx.fillText(`${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`, cx + 70, 32);
    ctx.fillStyle = '#9aa3c7'; ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText('KILLS', cx - 70, 51); ctx.fillText('TIME', cx + 70, 51);
    if (matchType === 'ffa') {
      const table = [P, ...enemies].sort((a, b) => b.kills - a.kills);
      const place = table.indexOf(P) + 1;
      ctx.fillText('PLACE', cx, 26); ctx.fillStyle = place === 1 ? '#ffd166' : '#fff'; ctx.font = '800 15px system-ui';
      ctx.fillText(`#${place}`, cx, 45);
    } else {
      ctx.fillText(`ROUND ${round}`, cx, 26); ctx.fillStyle = '#fff'; ctx.font = '700 13px system-ui';
      ctx.fillText(`${roundWins} – ${botWins}`, cx, 46);
    }
    const boardRows = matchType === 'ffa' ? enemies.length + 1 : 1, boardH = 60 + boardRows * 30;
    const boardY = Math.max(70, Math.min(cy + 50, h - boardH - 110));
    // Death screen
    if (P.dead > 0) {
      ctx.fillStyle = 'rgba(40,0,0,.45)'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff'; ctx.font = '800 30px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(`Eliminated by ${P.killer}`, cx, boardY - 42);
      ctx.font = '600 16px system-ui'; ctx.fillStyle = '#ccd';
      ctx.fillText(`Respawning in ${P.dead.toFixed(1)}s`, cx, boardY - 14);
    }
    // Scoreboard (hold Tab, or automatically while dead)
    if (showBoard || P.dead > 0) {
      const table = matchType === 'ffa' ? [P, ...enemies].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths) : [P];
      const bw = 380, bh = boardH, bx = cx - bw / 2, by = boardY;
      panel(bx, by, bw, bh);
      ctx.textAlign = 'left'; ctx.font = '700 12px system-ui'; ctx.fillStyle = '#9aa3c7';
      ctx.fillText('PLAYER', bx + 20, by + 22); ctx.textAlign = 'right';
      ctx.fillText('KILLS', bx + bw - 130, by + 22); ctx.fillText('DEATHS', bx + bw - 70, by + 22); ctx.fillText('K/D', bx + bw - 16, by + 22);
      table.forEach((r, k) => {
        const y = by + 52 + k * 30;
        if (r === P) { ctx.fillStyle = 'rgba(255,181,71,.18)'; ctx.fillRect(bx + 8, y - 15, bw - 16, 26); }
        ctx.textAlign = 'left'; ctx.font = '700 15px system-ui'; ctx.fillStyle = r === P ? '#ffb547' : '#fff';
        ctx.fillText(`${k + 1}. ${r.name}${r.dead > 0 && r !== P ? ' ☠' : ''}`, bx + 20, y);
        ctx.textAlign = 'right';
        ctx.fillText(r.kills, bx + bw - 130, y); ctx.fillText(r.deaths, bx + bw - 70, y);
        ctx.fillText((r.kills / Math.max(1, r.deaths)).toFixed(2), bx + bw - 16, y);
      });
    }

    // Kill feed
    ctx.textAlign = 'right'; ctx.font = '700 13px system-ui, sans-serif';
    feed.forEach((f, i) => { ctx.globalAlpha = Math.min(1, f.t); panel(w - 20 - ctx.measureText(f.text).width - 16, 14 + i * 26, ctx.measureText(f.text).width + 16, 22); ctx.fillStyle = f.color; ctx.fillText(f.text, w - 28, 25 + i * 26); });
    ctx.globalAlpha = 1;

    // Minimap
    const s = 5, ox = 16, oy = 16;
    panel(ox - 4, oy - 4, MW * s + 8, MH * s + 8);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const t = tile(x, y); if (t === '.') continue;
      ctx.fillStyle = t === '1' ? '#8c93b0' : t === '2' ? '#b07a3e' : '#7a63c4';
      ctx.fillRect(ox + x * s, oy + y * s, s, s);
    }
    ctx.fillStyle = '#4ade80';
    pickups.forEach(p => { if (p.respawn <= 0) ctx.fillRect(ox + p.x * s - 2, oy + p.y * s - 2, 4, 4); });
    enemies.forEach(e => {
      if (e.dead) return;
      if (!los(P.x, P.z + EYE, P.y, e.x, 0.85, e.y)) return;
      ctx.fillStyle = '#f87171'; ctx.beginPath(); ctx.arc(ox + e.x * s, oy + e.y * s, 2.5, 0, Math.PI * 2); ctx.fill();
    });
    ctx.save(); ctx.translate(ox + P.x * s, oy + P.y * s); ctx.rotate(P.a);
    ctx.fillStyle = '#5ad1ff'; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-2, 0); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'left';
  }

  // ---------- Input ----------
  let mouseRight = false;
  document.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (mode !== 'playing') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'Digit1') switchWeapon(0);
    if (e.code === 'Digit2') switchWeapon(1);
    if (e.code === 'KeyQ') switchWeapon(1 - P.slot);
    if (e.code === 'Tab') { e.preventDefault(); showBoard = true; }
    if (e.code === 'Escape' && !document.pointerLockElement) pause();
  });
  document.addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Tab') showBoard = false; });
  glc.addEventListener('contextmenu', e => e.preventDefault());
  glc.addEventListener('mousedown', e => {
    if (mode !== 'playing') return;
    if (!document.pointerLockElement) lockPointer();
    if (e.button === 0) { mouseDown = true; firedThisPress = false; }
    if (e.button === 2) mouseRight = true;
  });
  document.addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; if (e.button === 2) mouseRight = false; });
  glc.addEventListener('wheel', e => { if (mode === 'playing') { e.preventDefault(); switchWeapon(1 - P.slot); } }, { passive: false });
  document.addEventListener('mousemove', e => {
    if (mode !== 'playing' || document.pointerLockElement !== glc) return;
    const k = 0.0021 * sens * (1 - P.ads * (1 - WEAPONS[P.weapon].adsFov / BASE_FOV));
    P.a += e.movementX * k;
    P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch - e.movementY * k));
  });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && mode === 'playing') pause(); });
  window.addEventListener('blur', () => { if (mode === 'playing') pause(); });
  const diffEl = $('diff');
  try { const d = localStorage.getItem('arcadeshelf.arena.diff'); if (d) diffEl.value = d; } catch (e) { /* ignore */ }
  const showDiff = () => { diff = DIFFICULTY[Math.round(+diffEl.value) - 1] || DIFFICULTY[2]; $('diffVal').textContent = diff.name; };
  showDiff();
  diffEl.addEventListener('input', () => { showDiff(); try { localStorage.setItem('arcadeshelf.arena.diff', diffEl.value); } catch (e) { /* ignore */ } });
  $('sens').addEventListener('input', e => { sens = +e.target.value; $('sensVal').textContent = sens.toFixed(1); });
  function lockPointer() { try { const r = glc.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* keyboard look still works */ } }
  function pause() {
    mode = 'paused'; mouseDown = false; mouseRight = false;
    for (const k in keys) keys[k] = false;
    showOverlay('Paused', 'Click to resume.', 'Resume');
  }
  $('startBtn').addEventListener('click', () => {
    if (mode === 'menu' || mode === 'matchEnd') newMatch();
    else if (mode === 'roundEnd') { round++; startRound(); }
    mode = 'playing';
    overlay.classList.add('hidden');
    lockPointer();
  });

  // Read-only hooks for automated checks.
  window.__arena = { get P() { return P; }, get enemies() { return enemies; }, get mode() { return mode; }, get matchType() { return matchType; }, shootAt: null };

  let last = performance.now();
  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    update(dt);
    if (P) render();
    requestAnimationFrame(loop);
  }
  resize();
  newMatch();
  requestAnimationFrame(loop);
})();
