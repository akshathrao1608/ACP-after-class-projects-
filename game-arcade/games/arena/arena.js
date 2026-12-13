// Arena Rush — raycast first-person arena shooter (no libraries)
(() => {
  'use strict';
  const W = 640, H = 400, COL = 2;
  const KILL_TARGET = 8, ROUND_TIME = 120, ROUNDS_TO_WIN = 2, MAX_ENEMIES = 4;
  const MAG = 25, FIRE_INTERVAL = 0.11, RELOAD_TIME = 1.5, DMG = 22;

  // '1','2','3' are wall types; '.' is open floor.
  const MAP = [
    '111111111111111111111111',
    '1......1........1......1',
    '1......1........1......1',
    '1..22.....3..3.....22..1',
    '1..22..............22..1',
    '1.......333..333.......1',
    '111..1............1..111',
    '1....1....2..2....1....1',
    '1.........2..2.........1',
    '1..3................3..1',
    '1..3....22....22....3..1',
    '1......................1',
    '1......................1',
    '1..3....22....22....3..1',
    '1..3................3..1',
    '1.........2..2.........1',
    '1....1....2..2....1....1',
    '111..1............1..111',
    '1.......333..333.......1',
    '1..22..............22..1',
    '1..22.....3..3.....22..1',
    '1......1........1......1',
    '1......1........1......1',
    '111111111111111111111111',
  ];
  const MW = 24, MH = 24;
  const WALL_RGB = { 1: [118, 128, 160], 2: [150, 100, 220], 3: [226, 136, 72] };
  const BOT_NAMES = ['Vex', 'Juno', 'Rook', 'Nyx', 'Bolt', 'Kite', 'Onyx', 'Fizz', 'Echo', 'Moss'];
  const BOT_COLORS = [[230, 70, 70], [240, 160, 40], [70, 200, 120], [90, 160, 255], [220, 90, 220]];

  const tile = (x, y) => (x < 0 || y < 0 || x >= MW || y >= MH ? '1' : MAP[y | 0][x | 0]);
  const solid = (x, y) => tile(x, y) !== '.';
  const OPEN = [];
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (!solid(x, y)) OPEN.push([x + 0.5, y + 0.5]);

  const $ = id => document.getElementById(id);
  const cv = $('view'), ctx = cv.getContext('2d');
  const overlay = $('overlay');
  const zbuf = new Float32Array(W);

  let mode = 'menu'; // menu | playing | paused | roundEnd | matchEnd
  let P, enemies, pickups, round, roundWins, botWins, roundClock, feed, flow, flowTimer, spawnTimer, hitMarker, damageFlash, muzzle, recoil, shotSpread;
  const keys = {};
  let mouseDown = false, sens = 1.4;

  function newMatch() {
    round = 1; roundWins = 0; botWins = 0;
    startRound();
  }
  function startRound() {
    const sp = farthestOpen([[12, 12]], 1)[0] || [3.5, 1.5];
    P = { x: sp[0], y: sp[1], a: Math.atan2(12 - sp[1], 12 - sp[0]), vx: 0, vy: 0, z: 0, vz: 0, hp: 100, ammo: MAG, reload: 0, fireCd: 0, kills: 0, lastHurt: -99, bob: 0 };
    enemies = []; feed = []; hitMarker = 0; damageFlash = 0; muzzle = 0; recoil = 0; shotSpread = 0;
    pickups = [[11.5, 11.5], [1.5, 11.5], [22.5, 11.5], [12, 3.5]].map(([x, y]) => ({ x, y, respawn: 0 }));
    roundClock = ROUND_TIME; spawnTimer = 0.5;
    for (let i = 0; i < 3; i++) spawnEnemy();
    computeFlow();
  }

  // Pick open cells far from the given points (used for spawns).
  function farthestOpen(points, n) {
    const scored = OPEN.map(c => ({ c, d: Math.min(...points.map(p => Math.hypot(c[0] - p[0], c[1] - p[1]))) + Math.random() * 3 }));
    scored.sort((a, b) => b.d - a.d);
    return scored.slice(0, n).map(s => s.c);
  }

  function spawnEnemy() {
    const candidates = OPEN.filter(c => Math.hypot(c[0] - P.x, c[1] - P.y) > 9 && !lineOfSight(c[0], c[1], P.x, P.y) && !enemies.some(e => Math.hypot(e.x - c[0], e.y - c[1]) < 3));
    const pool = candidates.length ? candidates : OPEN;
    const [x, y] = pool[Math.floor(Math.random() * pool.length)];
    enemies.push({
      x, y, hp: 100, cd: 1 + Math.random(), strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0,
      name: 'Bot ' + BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
      color: BOT_COLORS[Math.floor(Math.random() * BOT_COLORS.length)], flash: 0, hurt: 0, walk: Math.random() * 6,
    });
  }

  function lineOfSight(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), steps = Math.ceil(d / 0.1);
    for (let i = 1; i < steps; i++) { const t = i / steps; if (solid(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false; }
    return true;
  }

  // Breadth-first distance field from the player, used by bots to path around walls.
  function computeFlow() {
    flow = new Int16Array(MW * MH).fill(-1);
    const q = [[P.x | 0, P.y | 0]];
    flow[(P.y | 0) * MW + (P.x | 0)] = 0;
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (solid(nx, ny) || flow[ny * MW + nx] >= 0) continue;
        flow[ny * MW + nx] = flow[y * MW + x] + 1;
        q.push([nx, ny]);
      }
    }
    flowTimer = 0.3;
  }

  function hitsWall(x, y, r) { return solid(x - r, y - r) || solid(x + r, y - r) || solid(x - r, y + r) || solid(x + r, y + r); }
  function tryMove(o, dx, dy, r) {
    if (!hitsWall(o.x + dx, o.y, r)) o.x += dx;
    if (!hitsWall(o.x, o.y + dy, r)) o.y += dy;
  }

  function addFeed(text, color) { feed.unshift({ text, color, t: 3.5 }); feed.length = Math.min(feed.length, 5); }

  // ---------- Update ----------
  function update(dt) {
    if (mode !== 'playing') return;
    roundClock -= dt;
    if (roundClock <= 0) return endRound(false, "Time's up!");

    // Turning (keyboard fallback)
    if (keys.ArrowLeft) P.a -= 2.6 * dt;
    if (keys.ArrowRight) P.a += 2.6 * dt;

    // Movement with acceleration, friction and air control
    const dirX = Math.cos(P.a), dirY = Math.sin(P.a);
    let fx = 0, fy = 0;
    if (keys.KeyW || keys.ArrowUp) { fx += dirX; fy += dirY; }
    if (keys.KeyS || keys.ArrowDown) { fx -= dirX; fy -= dirY; }
    if (keys.KeyA) { fx += dirY; fy -= dirX; }
    if (keys.KeyD) { fx -= dirY; fy += dirX; }
    const len = Math.hypot(fx, fy);
    const sprint = keys.ShiftLeft || keys.ShiftRight;
    const maxSpeed = sprint ? 6.2 : 4.4;
    const grounded = P.z <= 0;
    const accel = grounded ? 38 : 12;
    if (len > 0) { P.vx += fx / len * accel * dt; P.vy += fy / len * accel * dt; }
    const sp = Math.hypot(P.vx, P.vy);
    if (sp > maxSpeed) { P.vx *= maxSpeed / sp; P.vy *= maxSpeed / sp; }
    if (grounded && len === 0) { const f = Math.max(0, 1 - 12 * dt); P.vx *= f; P.vy *= f; }
    tryMove(P, P.vx * dt, P.vy * dt, 0.22);
    const moving = Math.hypot(P.vx, P.vy) > 0.5;
    if (moving && grounded) P.bob += dt * (sprint ? 13 : 10);

    // Jump
    if (keys.Space && grounded) P.vz = 3.1;
    P.vz -= 16 * dt; P.z = Math.max(0, P.z + P.vz * dt);
    if (P.z === 0 && P.vz < 0) P.vz = 0;

    // Weapon
    P.fireCd -= dt; recoil = Math.max(0, recoil - dt * 6); muzzle = Math.max(0, muzzle - dt);
    shotSpread = moving ? (sprint ? 22 : 10) : 2;
    if (!grounded) shotSpread += 14;
    if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) P.ammo = MAG; }
    else if (keys.KeyR && P.ammo < MAG) P.reload = RELOAD_TIME;
    if (mouseDown && P.fireCd <= 0 && P.reload <= 0) {
      if (P.ammo > 0) shoot(); else P.reload = RELOAD_TIME;
    }

    // Health regeneration after a short break from damage
    if (performance.now() / 1000 - P.lastHurt > 4 && P.hp < 100) P.hp = Math.min(100, P.hp + 12 * dt);

    // Pickups
    for (const pk of pickups) {
      if (pk.respawn > 0) { pk.respawn -= dt; continue; }
      if (Math.hypot(pk.x - P.x, pk.y - P.y) < 0.6 && P.hp < 100) {
        P.hp = Math.min(100, P.hp + 40); pk.respawn = 15; addFeed('+40 health', '#4ade80');
      }
    }

    flowTimer -= dt; if (flowTimer <= 0) computeFlow();
    updateEnemies(dt);

    // Respawns
    if (enemies.length < MAX_ENEMIES) { spawnTimer -= dt; if (spawnTimer <= 0) { spawnEnemy(); spawnTimer = 1.6; } }

    feed.forEach(f => (f.t -= dt)); feed = feed.filter(f => f.t > 0);
    hitMarker = Math.max(0, hitMarker - dt); damageFlash = Math.max(0, damageFlash - dt * 1.5);
  }

  function updateEnemies(dt) {
    const pMoving = Math.hypot(P.vx, P.vy) > 1;
    for (const e of enemies) {
      e.flash = Math.max(0, e.flash - dt); e.hurt = Math.max(0, e.hurt - dt);
      const dx = P.x - e.x, dy = P.y - e.y, dist = Math.hypot(dx, dy);
      const los = dist < 14 && lineOfSight(e.x, e.y, P.x, P.y);
      const speed = 2.3;
      let mx = 0, my = 0;
      if (los) {
        // Strafe sideways while closing distance, then shoot.
        e.strafeT -= dt;
        if (e.strafeT <= 0) { e.strafe *= -1; e.strafeT = 0.6 + Math.random() * 1.2; }
        const nx = dx / dist, ny = dy / dist;
        mx = -ny * e.strafe * 0.8 + (dist > 4 ? nx * 0.7 : dist < 2.5 ? -nx * 0.5 : 0);
        my = nx * e.strafe * 0.8 + (dist > 4 ? ny * 0.7 : dist < 2.5 ? -ny * 0.5 : 0);
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = 0.75 + Math.random() * 0.6; e.flash = 0.08;
          let chance = Math.max(0.12, 0.72 - dist * 0.045) * (pMoving ? 0.65 : 1) * (P.z > 0 ? 0.7 : 1);
          if (Math.random() < chance) {
            const dmg = 7 + Math.floor(Math.random() * 5);
            P.hp -= dmg; P.lastHurt = performance.now() / 1000; damageFlash = 0.6;
            if (P.hp <= 0) { P.hp = 0; addFeed(`${e.name} eliminated you`, '#f87171'); return endRound(false, `Eliminated by ${e.name}`); }
          }
        }
      } else {
        // Follow the distance field toward the player.
        const cx = e.x | 0, cy = e.y | 0;
        let best = flow[cy * MW + cx], tx = e.x, ty = e.y;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const v = flow[(cy + oy) * MW + cx + ox];
          if (v >= 0 && (best < 0 || v < best)) { best = v; tx = cx + ox + 0.5; ty = cy + oy + 0.5; }
        }
        const l = Math.hypot(tx - e.x, ty - e.y) || 1;
        mx = (tx - e.x) / l; my = (ty - e.y) / l;
        e.cd = Math.max(e.cd, 0.4);
      }
      // Keep bots from stacking on each other.
      for (const o of enemies) if (o !== e) { const d = Math.hypot(e.x - o.x, e.y - o.y); if (d < 0.7 && d > 0) { mx += (e.x - o.x) / d; my += (e.y - o.y) / d; } }
      tryMove(e, mx * speed * dt, my * speed * dt, 0.25);
      if (mx || my) e.walk += dt * 9;
    }
  }

  function shoot() {
    P.ammo--; P.fireCd = FIRE_INTERVAL; muzzle = 0.05; recoil = 1;
    const aimX = W / 2 + (Math.random() * 2 - 1) * shotSpread;
    const aimY = H / 2 + (Math.random() * 2 - 1) * shotSpread * 0.5;
    let target = null, best = Infinity, head = false;
    for (const e of enemies) {
      const s = project(e.x, e.y);
      if (!s || s.depth >= zbuf[Math.max(0, Math.min(W - 1, aimX | 0))]) continue;
      const halfW = s.size * 0.2;
      if (Math.abs(aimX - s.sx) > halfW) continue;
      const frac = (aimY - s.top) / (s.size * 0.8);
      if (frac < 0 || frac > 1) continue;
      if (s.depth < best) { best = s.depth; target = e; head = frac < 0.22 && Math.abs(aimX - s.sx) < s.size * 0.09; }
    }
    if (!target) return;
    target.hp -= head ? DMG * 2 : DMG; target.hurt = 0.12;
    hitMarker = 0.15;
    if (target.hp <= 0) {
      enemies.splice(enemies.indexOf(target), 1);
      P.kills++; hitMarker = 0.3;
      addFeed(`You ${head ? '🎯 headshot' : 'eliminated'} ${target.name}`, '#ffb547');
      if (P.kills >= KILL_TARGET) endRound(true, `${KILL_TARGET} kills reached!`);
    }
  }

  function endRound(won, reason) {
    if (won) roundWins++; else botWins++;
    mouseDown = false;
    const matchOver = roundWins >= ROUNDS_TO_WIN || botWins >= ROUNDS_TO_WIN;
    mode = matchOver ? 'matchEnd' : 'roundEnd';
    if (document.pointerLockElement) document.exitPointerLock();
    showOverlay(
      matchOver ? (roundWins > botWins ? 'Victory!' : 'Defeat') : (won ? `Round ${round} won` : `Round ${round} lost`),
      `${reason} Kills this round: ${P.kills}/${KILL_TARGET}. Match score: You ${roundWins} – ${botWins} Bots.`,
      matchOver ? 'Play again' : `Start round ${round + 1}`
    );
  }

  function showOverlay(title, text, btn) {
    $('ovTitle').textContent = title; $('ovText').textContent = text; $('startBtn').textContent = btn;
    overlay.classList.remove('hidden');
  }

  // ---------- Rendering ----------
  function project(x, y) {
    const dirX = Math.cos(P.a), dirY = Math.sin(P.a), plX = -dirY * 0.66, plY = dirX * 0.66;
    const sx = x - P.x, sy = y - P.y;
    const inv = 1 / (plX * dirY - dirX * plY);
    const tx = inv * (dirY * sx - dirX * sy);
    const ty = inv * (-plY * sx + plX * sy);
    if (ty <= 0.15) return null;
    const size = H / ty;
    const floorY = H / 2 + (0.5 + P.z) * size;
    return { sx: (W / 2) * (1 + tx / ty), depth: ty, size, floorY, top: floorY - size * 0.8 };
  }

  function render() {
    const dirX = Math.cos(P.a), dirY = Math.sin(P.a), plX = -dirY * 0.66, plY = dirX * 0.66;
    // Sky and floor
    let g = ctx.createLinearGradient(0, 0, 0, H / 2);
    g.addColorStop(0, '#1d2752'); g.addColorStop(1, '#4b5d9a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H / 2);
    g = ctx.createLinearGradient(0, H / 2, 0, H);
    g.addColorStop(0, '#2b2a33'); g.addColorStop(1, '#5a4c3c');
    ctx.fillStyle = g; ctx.fillRect(0, H / 2, W, H / 2);

    // Walls (DDA raycasting)
    for (let x = 0; x < W; x += COL) {
      const camX = 2 * x / W - 1, rdx = dirX + plX * camX, rdy = dirY + plY * camX;
      let mapX = P.x | 0, mapY = P.y | 0;
      const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
      const stepX = rdx < 0 ? -1 : 1, stepY = rdy < 0 ? -1 : 1;
      let sdx = rdx < 0 ? (P.x - mapX) * ddx : (mapX + 1 - P.x) * ddx;
      let sdy = rdy < 0 ? (P.y - mapY) * ddy : (mapY + 1 - P.y) * ddy;
      let side = 0, t = '1';
      for (let i = 0; i < 64; i++) {
        if (sdx < sdy) { sdx += ddx; mapX += stepX; side = 0; } else { sdy += ddy; mapY += stepY; side = 1; }
        t = tile(mapX, mapY);
        if (t !== '.') break;
      }
      const dist = side === 0 ? sdx - ddx : sdy - ddy;
      const lineH = H / dist;
      const top = H / 2 - lineH / 2 + P.z * lineH;
      let wallX = side === 0 ? P.y + dist * rdy : P.x + dist * rdx;
      wallX -= Math.floor(wallX);
      const [r0, g0, b0] = WALL_RGB[t] || WALL_RGB[1];
      let shade = (side ? 0.72 : 1) * Math.max(0.25, 1 - dist / 18);
      if (wallX < 0.04 || wallX > 0.96) shade *= 0.7;
      ctx.fillStyle = `rgb(${r0 * shade | 0},${g0 * shade | 0},${b0 * shade | 0})`;
      ctx.fillRect(x, top, COL, lineH);
      // Horizontal panel line for a bit of texture.
      ctx.fillStyle = `rgba(0,0,0,${0.25 * shade})`;
      ctx.fillRect(x, top + lineH * 0.5, COL, Math.max(1, lineH * 0.02));
      for (let k = 0; k < COL; k++) zbuf[x + k] = dist;
    }

    // Sprites, far to near
    const sprites = enemies.map(e => ({ kind: 'bot', o: e, s: project(e.x, e.y) }))
      .concat(pickups.filter(p => p.respawn <= 0).map(p => ({ kind: 'med', o: p, s: project(p.x, p.y) })))
      .filter(s => s.s).sort((a, b) => b.s.depth - a.s.depth);
    for (const sp of sprites) sp.kind === 'bot' ? drawBot(sp.o, sp.s) : drawMed(sp.s);

    drawWeapon();
    drawHUD();
  }

  function drawBot(e, s) {
    const w = s.size * 0.45, left = s.sx - w / 2, h = s.size * 0.8;
    const shade = Math.max(0.3, 1 - s.depth / 18);
    const [r, gg, b] = e.hurt > 0 ? [255, 255, 255] : e.color;
    const body = `rgb(${r * shade | 0},${gg * shade | 0},${b * shade | 0})`;
    const dark = `rgb(${r * shade * 0.55 | 0},${gg * shade * 0.55 | 0},${b * shade * 0.55 | 0})`;
    const skin = `rgb(${235 * shade | 0},${200 * shade | 0},${170 * shade | 0})`;
    const legSwing = Math.sin(e.walk) * 0.06;
    for (let x = Math.max(0, left | 0); x < Math.min(W, left + w); x++) {
      if (s.depth >= zbuf[x]) continue;
      const u = (x - left) / w, du = Math.abs(u - 0.5);
      if (du < 0.16) { ctx.fillStyle = skin; ctx.fillRect(x, s.top, 1, h * 0.2); }         // head
      if (du < 0.17 && du > 0.02) { ctx.fillStyle = '#222'; ctx.fillRect(x, s.top + h * 0.07, 1, h * 0.04); } // visor
      if (du < 0.32) { ctx.fillStyle = body; ctx.fillRect(x, s.top + h * 0.21, 1, h * 0.4); } // torso
      const legL = Math.abs(u - (0.38 + legSwing)) < 0.09, legR = Math.abs(u - (0.62 - legSwing)) < 0.09;
      if (legL || legR) { ctx.fillStyle = dark; ctx.fillRect(x, s.top + h * 0.61, 1, h * 0.39); } // legs
      if (u > 0.6 && u < 0.98) { ctx.fillStyle = '#333'; ctx.fillRect(x, s.top + h * 0.33, 1, h * 0.07); } // gun
    }
    if (e.flash > 0 && s.depth < zbuf[Math.max(0, Math.min(W - 1, (left + w * 0.95) | 0))]) {
      ctx.fillStyle = '#ffe680';
      ctx.beginPath(); ctx.arc(left + w * 0.98, s.top + h * 0.36, w * 0.12, 0, Math.PI * 2); ctx.fill();
    }
    // Health bar above damaged bots
    if (e.hp < 100 && s.depth < zbuf[Math.max(0, Math.min(W - 1, s.sx | 0))]) {
      ctx.fillStyle = '#000a'; ctx.fillRect(s.sx - w * 0.4, s.top - 8, w * 0.8, 4);
      ctx.fillStyle = '#f87171'; ctx.fillRect(s.sx - w * 0.4, s.top - 8, w * 0.8 * e.hp / 100, 4);
    }
  }

  function drawMed(s) {
    const size = s.size * 0.25, left = s.sx - size / 2, top = s.floorY - size;
    for (let x = Math.max(0, left | 0); x < Math.min(W, left + size); x++) {
      if (s.depth >= zbuf[x]) continue;
      const u = (x - left) / size;
      ctx.fillStyle = '#e8f5ec'; ctx.fillRect(x, top, 1, size);
      if (Math.abs(u - 0.5) < 0.12) { ctx.fillStyle = '#22c55e'; ctx.fillRect(x, top + size * 0.15, 1, size * 0.7); }
      else if (u > 0.18 && u < 0.82) { ctx.fillStyle = '#22c55e'; ctx.fillRect(x, top + size * 0.38, 1, size * 0.24); }
    }
  }

  function drawWeapon() {
    const bobX = Math.sin(P.bob) * 8, bobY = Math.abs(Math.cos(P.bob)) * 6 + recoil * 10 + (P.reload > 0 ? 50 : 0);
    const gx = W * 0.62 + bobX, gy = H - 110 + bobY;
    if (muzzle > 0) {
      ctx.fillStyle = '#fff3a0';
      ctx.beginPath(); ctx.moveTo(gx + 10, gy - 6); ctx.lineTo(gx + 40, gy - 34); ctx.lineTo(gx + 20, gy - 2); ctx.lineTo(gx - 10, gy - 24); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#2f3442';
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + 26, gy + 6); ctx.lineTo(gx + 90, gy + 120); ctx.lineTo(gx + 30, gy + 120); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4b5366';
    ctx.beginPath(); ctx.moveTo(gx + 4, gy + 2); ctx.lineTo(gx + 16, gy + 4); ctx.lineTo(gx + 60, gy + 90); ctx.lineTo(gx + 40, gy + 92); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffb547'; ctx.fillRect(gx + 34, gy + 50, 10, 6);
  }

  function drawHUD() {
    // Damage vignette
    if (damageFlash > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.8);
      g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(255,0,0,${0.45 * damageFlash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (P.hp < 30) { ctx.fillStyle = `rgba(255,0,0,${0.12 + 0.06 * Math.sin(performance.now() / 150)})`; ctx.fillRect(0, 0, W, H); }

    // Crosshair (gap widens with spread)
    const gap = 4 + shotSpread * 0.5;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - gap - 7, H / 2); ctx.lineTo(W / 2 - gap, H / 2);
    ctx.moveTo(W / 2 + gap, H / 2); ctx.lineTo(W / 2 + gap + 7, H / 2);
    ctx.moveTo(W / 2, H / 2 - gap - 7); ctx.lineTo(W / 2, H / 2 - gap);
    ctx.moveTo(W / 2, H / 2 + gap); ctx.lineTo(W / 2, H / 2 + gap + 7);
    ctx.stroke();
    if (hitMarker > 0) {
      ctx.strokeStyle = hitMarker > 0.15 ? '#ff4d4d' : '#fff';
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.moveTo(W / 2 + sx * 5, H / 2 + sy * 5); ctx.lineTo(W / 2 + sx * 11, H / 2 + sy * 11); }
      ctx.stroke();
    }
    ctx.lineWidth = 1;

    // Health
    ctx.fillStyle = '#000a'; ctx.fillRect(16, H - 34, 164, 20);
    ctx.fillStyle = P.hp > 50 ? '#4ade80' : P.hp > 25 ? '#facc15' : '#f87171';
    ctx.fillRect(18, H - 32, 160 * P.hp / 100, 16);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`♥ ${Math.ceil(P.hp)}`, 24, H - 19);

    // Ammo
    ctx.textAlign = 'right'; ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(P.reload > 0 ? 'RELOADING' : `${P.ammo}`, W - 60, H - 16);
    ctx.font = '14px system-ui, sans-serif'; ctx.fillStyle = '#ccc';
    if (P.reload <= 0) ctx.fillText(`/ ${MAG}`, W - 18, H - 16);

    // Top bar: kills, timer, round
    ctx.textAlign = 'center'; ctx.fillStyle = '#000a'; ctx.fillRect(W / 2 - 130, 8, 260, 40);
    ctx.fillStyle = '#ffb547'; ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(`Kills ${P.kills} / ${KILL_TARGET}`, W / 2 - 60, 27);
    const t = Math.max(0, Math.ceil(roundClock));
    ctx.fillStyle = t <= 15 ? '#f87171' : '#fff';
    ctx.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, W / 2 + 70, 27);
    ctx.fillStyle = '#9aa3c7'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`Round ${round} · You ${roundWins} – ${botWins} Bots`, W / 2, 43);

    // Kill feed
    ctx.textAlign = 'right'; ctx.font = 'bold 12px system-ui, sans-serif';
    feed.forEach((f, i) => { ctx.globalAlpha = Math.min(1, f.t); ctx.fillStyle = f.color; ctx.fillText(f.text, W - 12, 20 + i * 16); });
    ctx.globalAlpha = 1;

    // Minimap
    const s = 4, ox = 10, oy = 10;
    ctx.fillStyle = '#000a'; ctx.fillRect(ox - 2, oy - 2, MW * s + 4, MH * s + 4);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (solid(x, y)) { ctx.fillStyle = '#556'; ctx.fillRect(ox + x * s, oy + y * s, s, s); }
    ctx.fillStyle = '#4ade80';
    pickups.forEach(p => { if (p.respawn <= 0) ctx.fillRect(ox + p.x * s - 1.5, oy + p.y * s - 1.5, 3, 3); });
    ctx.fillStyle = '#f87171';
    enemies.forEach(e => { if (lineOfSight(P.x, P.y, e.x, e.y)) ctx.fillRect(ox + e.x * s - 2, oy + e.y * s - 2, 4, 4); });
    ctx.fillStyle = '#5ad1ff';
    ctx.beginPath(); ctx.arc(ox + P.x * s, oy + P.y * s, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5ad1ff'; ctx.beginPath(); ctx.moveTo(ox + P.x * s, oy + P.y * s);
    ctx.lineTo(ox + (P.x + Math.cos(P.a) * 2) * s, oy + (P.y + Math.sin(P.a) * 2) * s); ctx.stroke();
    ctx.textAlign = 'left';
  }

  // ---------- Input & flow control ----------
  document.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (mode === 'playing' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'Escape' && mode === 'playing' && !document.pointerLockElement) pause();
  });
  document.addEventListener('keyup', e => { keys[e.code] = false; });
  cv.addEventListener('mousedown', e => {
    if (mode !== 'playing') return;
    if (!document.pointerLockElement) lockPointer();
    if (e.button === 0) mouseDown = true;
  });
  document.addEventListener('mouseup', () => { mouseDown = false; });
  document.addEventListener('mousemove', e => {
    if (mode === 'playing' && document.pointerLockElement === cv) P.a += e.movementX * 0.0022 * sens;
  });
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && mode === 'playing') pause();
  });
  window.addEventListener('blur', () => { if (mode === 'playing') pause(); });
  $('sens').addEventListener('input', e => { sens = +e.target.value; });

  function lockPointer() {
    try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* keyboard turning still works */ }
  }
  function pause() {
    mode = 'paused'; mouseDown = false;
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

  // ---------- Loop ----------
  let last = performance.now();
  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    update(dt);
    if (P) render();
    requestAnimationFrame(loop);
  }
  // Read-only hooks for automated checks.
  window.__arena = { get P() { return P; }, get enemies() { return enemies; }, get mode() { return mode; } };
  newMatch(); // builds a scene for the background of the start screen
  requestAnimationFrame(loop);
})();
