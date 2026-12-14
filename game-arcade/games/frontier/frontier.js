// Frontier — real-time territory conquest against computer rivals
(() => {
  'use strict';
  const W = 120, H = 75, N = W * H, CELL = 8, TICK = 100;
  const WATER = -2, NEUTRAL = -1;
  const TERRAIN_COST = [1, 1.6, 2.6]; // plains, hills, mountains
  const WIN_SHARE = 0.7;
  const BOT_NAMES = ['Northreach', 'Ashvale', 'Corvan', 'Duskmoor', 'Emberfall', 'Highmark', 'Ironwood', 'Saltmere', 'Thornby', 'Wyndale'];
  const BOT_COLORS = [[242, 102, 95], [242, 193, 78], [65, 201, 160], [166, 108, 255], [255, 140, 200], [255, 160, 70], [130, 220, 90], [90, 200, 230]];
  const HUMAN_COLOR = [78, 161, 255];

  const $ = id => document.getElementById(id);
  const VW = W * CELL, VH = H * CELL; // logical canvas size
  const cv = $('map'), ctx = HiDPI.setup(cv, VW, VH);
  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const offCtx = off.getContext('2d');
  const img = offCtx.createImageData(W, H);
  const terrainCanvas = document.createElement('canvas');
  let seaLevel = 0, hillLevel = 0, mountLevel = 0, maxElev = 1, landCount = 1, dirty = true;
  let boats = [];
  const MAX_BOATS = 3, BOAT_SPEED = 1.6; // tiles per tick

  let owner, terr, mainLand, mainCount, elev;
  let players = [], attacks = [], phase = 'setup', paused = false, tickTimer = null, hoverTile = -1, elapsed = 0;

  // ---------- Map generation ----------
  function makeNoise(seedW, seedH) {
    const g = Array.from({ length: (seedW + 1) * (seedH + 1) }, () => Math.random());
    const smooth = t => t * t * (3 - 2 * t);
    return (x, y) => {
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
      const at = (i, j) => g[Math.min(j, seedH) * (seedW + 1) + Math.min(i, seedW)];
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
      return a + (b - a) * fy;
    };
  }

  function generateMap() {
    const octaves = [[4, 1], [8, 0.5], [16, 0.25], [32, 0.12]].map(([f, amp]) => ({ n: makeNoise(f + 1, Math.ceil(f * H / W) + 1), f, amp }));
    elev = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 0;
      for (const o of octaves) v += o.n(x / W * o.f, y / H * o.f * H / W) * o.amp;
      const dx = (x / W - 0.5) * 2, dy = (y / H - 0.5) * 2;
      v -= Math.pow(Math.max(Math.abs(dx), Math.abs(dy)), 3) * 0.7; // sink the edges into ocean
      elev[y * W + x] = v;
    }
    const sorted = Array.from(elev).sort((a, b) => a - b);
    const sea = sorted[Math.floor(N * 0.42)];
    owner = new Int16Array(N); terr = new Uint8Array(N);
    const landVals = [];
    for (let i = 0; i < N; i++) { owner[i] = elev[i] > sea ? NEUTRAL : WATER; if (owner[i] === NEUTRAL) landVals.push(elev[i]); }
    landVals.sort((a, b) => a - b);
    const hill = landVals[Math.floor(landVals.length * 0.68)], mount = landVals[Math.floor(landVals.length * 0.9)];
    for (let i = 0; i < N; i++) if (owner[i] === NEUTRAL) terr[i] = elev[i] > mount ? 2 : elev[i] > hill ? 1 : 0;

    // Largest connected landmass is the playable continent.
    const comp = new Int32Array(N).fill(-1);
    let best = -1, bestSize = 0, id = 0;
    for (let i = 0; i < N; i++) {
      if (owner[i] !== NEUTRAL || comp[i] >= 0) continue;
      let size = 0; const stack = [i]; comp[i] = id;
      while (stack.length) {
        const c = stack.pop(); size++;
        for (const nb of neighbors(c)) if (owner[nb] === NEUTRAL && comp[nb] < 0) { comp[nb] = id; stack.push(nb); }
      }
      if (size > bestSize) { bestSize = size; best = id; }
      id++;
    }
    mainLand = new Uint8Array(N);
    for (let i = 0; i < N; i++) mainLand[i] = comp[i] === best ? 1 : 0;
    mainCount = bestSize;
    if (mainCount < N * 0.3) return generateMap(); // too fragmented, try again
    seaLevel = sea; hillLevel = hill; mountLevel = mount; maxElev = sorted[N - 1];
    landCount = 0; for (let i = 0; i < N; i++) if (owner[i] === NEUTRAL) landCount++;
    buildTerrain(); dirty = true; boats = [];
  }

  function neighbors(i) {
    const x = i % W, out = [];
    if (x > 0) out.push(i - 1);
    if (x < W - 1) out.push(i + 1);
    if (i >= W) out.push(i - W);
    if (i < N - W) out.push(i + W);
    return out;
  }

  // ---------- Players ----------
  function claim(pi, center, radius) {
    const cx = center % W, cy = (center / W) | 0;
    for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H || (x - cx) ** 2 + (y - cy) ** 2 > radius * radius + 1) continue;
      const i = y * W + x;
      if (owner[i] === NEUTRAL && mainLand[i]) { owner[i] = pi; players[pi].tiles++; }
    }
  }

  function setupPlayers() {
    players = [{ name: 'You', color: HUMAN_COLOR, troops: 600, tiles: 0, alive: true, human: true }];
    const count = +$('botCount').value, skill = +$('botSkill').value;
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    for (let b = 0; b < count; b++) {
      players.push({ name: names[b], color: BOT_COLORS[b % BOT_COLORS.length], troops: 600, tiles: 0, alive: true, human: false,
        skill: skill * (0.85 + Math.random() * 0.3), nextAI: 1500 + Math.random() * 2000, greed: 0.6 + Math.random() * 0.3 });
    }
  }

  function spawnBots() {
    const taken = [];
    for (let i = 0; i < N; i++) if (owner[i] === 0) { taken.push(i); break; }
    for (let b = 1; b < players.length; b++) {
      let bestTile = -1, bestDist = -1;
      for (let tries = 0; tries < 400; tries++) {
        const t = Math.floor(Math.random() * N);
        if (!mainLand[t] || owner[t] !== NEUTRAL) continue;
        const d = Math.min(...taken.map(o => Math.hypot(o % W - t % W, ((o / W) | 0) - ((t / W) | 0))));
        if (d > bestDist) { bestDist = d; bestTile = t; }
      }
      if (bestTile >= 0) { claim(b, bestTile, 3); taken.push(bestTile); }
    }
  }

  // ---------- Simulation ----------
  const maxTroops = p => 1500 + p.tiles * 70;
  function tick() {
    if (paused || phase !== 'play') return;
    elapsed += TICK;
    for (const p of players) {
      if (!p.alive) continue;
      const max = maxTroops(p);
      const rate = (1.5 + Math.pow(p.tiles, 0.85) * 0.12) * (p.human ? 1 : p.skill);
      p.troops = Math.min(max, p.troops + rate * Math.max(0.05, 1 - p.troops / max) * 1.4);
    }
    attacks = attacks.filter(stepAttack);
    boats = boats.filter(stepBoat);
    dirty = true;
    for (let b = 1; b < players.length; b++) {
      const p = players[b];
      if (!p.alive) continue;
      p.nextAI -= TICK;
      if (p.nextAI <= 0) { botThink(b); p.nextAI = (700 + Math.random() * 1300) / p.skill; }
    }
    checkEnd();
    renderSide();
  }

  function stepAttack(atk) {
    const A = players[atk.a];
    if (!A.alive) return false;
    const T = atk.t >= 0 ? players[atk.t] : null;
    if (T && !T.alive) { A.troops += atk.troops; return false; }
    const cands = [];
    for (let i = 0; i < N; i++) {
      if (owner[i] !== atk.t) continue;
      let n = 0;
      for (const nb of neighbors(i)) if (owner[nb] === atk.a) n++;
      if (n) cands.push({ i, s: n + Math.random() * 1.5 });
    }
    if (!cands.length) { A.troops += atk.troops; return false; }
    cands.sort((x, y) => y.s - x.s);
    const take = Math.min(14, Math.ceil(cands.length * 0.05) + 1);
    for (let k = 0; k < take && k < cands.length; k++) {
      const i = cands[k].i;
      const density = T ? T.troops / Math.max(1, T.tiles) : 0;
      const cost = (4 + density * 0.75) * TERRAIN_COST[terr[i]];
      if (atk.troops < cost) { A.troops += atk.troops; return false; }
      atk.troops -= cost;
      owner[i] = atk.a; A.tiles++;
      if (T) {
        T.troops = Math.max(0, T.troops - density * 0.6);
        T.tiles--;
        if (T.tiles <= 0) { T.alive = false; T.troops = 0; log(`${A.name} eliminated ${T.name}!`); attacks.forEach(a => { if (a.a === atk.t) a.troops = 0; }); A.troops += atk.troops; return false; }
      }
    }
    return true;
  }

  function borderInfo(pi) {
    const set = new Map(); // ownerId -> count of contact tiles
    for (let i = 0; i < N; i++) {
      if (owner[i] !== pi) continue;
      for (const nb of neighbors(i)) {
        const o = owner[nb];
        if (o === pi || o === WATER) continue;
        set.set(o, (set.get(o) || 0) + 1);
      }
    }
    return set;
  }

  function launch(a, t, troops) {
    troops = Math.floor(troops);
    if (troops < 1) return false;
    players[a].troops -= troops;
    const existing = attacks.find(x => x.a === a && x.t === t);
    if (existing) existing.troops += troops; else attacks.push({ a, t, troops });
    return true;
  }

  function botThink(b) {
    const p = players[b];
    const max = maxTroops(p);
    if (p.troops < 120 || p.troops < max * 0.12) return;
    const border = borderInfo(b);
    if (!border.size || (!border.has(NEUTRAL) && Math.random() < 0.12)) { botBoat(b); if (!border.size) return; }
    const hasNeutral = border.has(NEUTRAL);
    const rivals = [...border.keys()].filter(k => k >= 0);
    if (hasNeutral && (Math.random() < p.greed || !rivals.length)) {
      launch(b, NEUTRAL, p.troops * (0.4 + Math.random() * 0.3));
      return;
    }
    // Pick the weakest-looking neighbour by troop density; only attack if clearly stronger.
    let target = -1, bestScore = Infinity;
    for (const r of rivals) {
      const R = players[r];
      const score = R.troops / Math.max(1, R.tiles) * (R.human ? 0.9 : 1) + Math.random() * 3;
      if (score < bestScore) { bestScore = score; target = r; }
    }
    if (target < 0) return;
    const T = players[target];
    const send = p.troops * (0.45 + Math.random() * 0.25);
    if (send > T.troops * 0.55 / p.skill || p.troops > max * 0.9) launch(b, target, send);
    else if (hasNeutral) launch(b, NEUTRAL, p.troops * 0.3);
  }

  function checkEnd() {
    const me = players[0];
    if (!me.alive || me.tiles <= 0) return finish(false, 'Your last territory has fallen.');
    const botsAlive = players.slice(1).some(p => p.alive);
    if (!botsAlive) return finish(true, 'Every rival has been eliminated.');
    if (me.tiles >= landCount * WIN_SHARE) return finish(true, `You control ${Math.round(me.tiles / landCount * 100)}% of the land.`);
  }
  function finish(won, why) {
    phase = 'over';
    const mins = Math.floor(elapsed / 60000), secs = Math.floor(elapsed / 1000) % 60;
    showOverlay(won ? 'Victory!' : 'Defeated', `${why} Time: ${mins}m ${secs}s.`, 'New map');
  }

  // ---------- Boats ----------
  // Finds a water route from the attacker's coast to a water tile touching `target`. Returns a list of tiles or null.
  function seaRoute(a, target) {
    const prev = new Int32Array(N).fill(-2);
    const queue = [];
    for (const nb of neighbors(target)) if (owner[nb] === WATER) { prev[nb] = -1; queue.push(nb); }
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      // Reached water that touches the attacker's land: walk back to the target.
      if (neighbors(c).some(nb => owner[nb] === a)) {
        const path = [];
        for (let k = c; k !== -1; k = prev[k]) path.push(k);
        return path;
      }
      for (const nb of neighbors(c)) if (owner[nb] === WATER && prev[nb] === -2) { prev[nb] = c; queue.push(nb); }
    }
    return null;
  }
  function sendBoat(a, target, troops) {
    troops = Math.floor(troops);
    if (troops < 20 || boats.filter(b => b.a === a).length >= MAX_BOATS) return false;
    const path = seaRoute(a, target);
    if (!path) return false;
    players[a].troops -= troops;
    boats.push({ a, target, troops, path, pos: 0 });
    if (a === 0) Sfx.play('attack');
    return true;
  }
  function stepBoat(b) {
    const A = players[b.a];
    if (!A.alive) return false;
    b.pos += BOAT_SPEED;
    if (b.pos < b.path.length - 1) return true;
    // Landing: take the beach tile, then push inland with the rest.
    const t = b.target, o = owner[t];
    if (o === b.a) { A.troops += b.troops; return false; }
    const T = o >= 0 ? players[o] : null;
    const density = T ? T.troops / Math.max(1, T.tiles) : 0;
    const cost = (4 + density * 0.75) * TERRAIN_COST[terr[t]] * 1.5;
    if (b.troops < cost) { if (b.a === 0) log('Your landing party was driven back.'); return false; }
    b.troops -= cost;
    owner[t] = b.a; A.tiles++;
    if (T) { T.tiles--; if (T.tiles <= 0) { T.alive = false; T.troops = 0; log(`${A.name} eliminated ${T.name}!`); } }
    if (b.a === 0) log(`Your boat landed with ${fmt(b.troops)} troops.`);
    A.troops += b.troops; launch(b.a, o, b.troops);
    return false;
  }
  function botBoat(b) {
    const p = players[b];
    if (p.troops < 300) return;
    for (let tries = 0; tries < 60; tries++) {
      const t = Math.floor(Math.random() * N);
      const o = owner[t];
      if (o === WATER || o === b || (o >= 0 && players[o].troops > p.troops * 0.5)) continue;
      if (!neighbors(t).some(nb => owner[nb] === WATER)) continue;
      if (sendBoat(b, t, p.troops * 0.35)) return;
    }
  }

  // ---------- Camera ----------
  const cam = { z: 1, x: 0, y: 0 };
  function clampCam() {
    cam.z = Math.max(1, Math.min(6, cam.z));
    cam.x = Math.max(0, Math.min(VW - VW / cam.z, cam.x));
    cam.y = Math.max(0, Math.min(VH - VH / cam.z, cam.y));
  }
  function toLogical(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * VW, (e.clientY - r.top) / r.height * VH]; }
  function tileAt(e) {
    const [lx, ly] = toLogical(e);
    const mx = cam.x + lx / cam.z, my = cam.y + ly / cam.z;
    const x = Math.floor(mx / CELL), y = Math.floor(my / CELL);
    return x >= 0 && y >= 0 && x < W && y < H ? y * W + x : -1;
  }

  // ---------- Input ----------
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const [lx, ly] = toLogical(e);
    const mx = cam.x + lx / cam.z, my = cam.y + ly / cam.z;
    cam.z *= Math.exp(-e.deltaY * 0.0015);
    clampCam();
    cam.x = mx - lx / cam.z; cam.y = my - ly / cam.z;
    clampCam();
  }, { passive: false });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  let press = null;
  cv.addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, panning: e.button !== 0 }; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or finished pointer */ } });
  cv.addEventListener('pointermove', e => {
    hoverTile = tileAt(e); renderHover();
    if (!press) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.panning && Math.hypot(dx, dy) > 6) press.panning = true;
    if (press.panning) {
      const r = cv.getBoundingClientRect(), k = VW / r.width / cam.z;
      cam.x = press.cx - dx * k; cam.y = press.cy - dy * k; clampCam();
      cv.style.cursor = 'grabbing';
    }
  });
  cv.addEventListener('pointerup', e => {
    const p = press; press = null; cv.style.cursor = '';
    if (p && !p.panning && e.button === 0) handleClick(e);
  });
  cv.addEventListener('mouseleave', () => { hoverTile = -1; renderHover(); });

  function handleClick(e) {
    const t = tileAt(e);
    if (t < 0) return;
    if (phase === 'pick') {
      if (owner[t] !== NEUTRAL || !mainLand[t]) { log('Pick a spot on the main continent.'); return; }
      claim(0, t, 3);
      spawnBots();
      phase = 'play';
      Sfx.play('power');
      log('The race for land begins!');
      dirty = true; renderSide();
      return;
    }
    if (phase !== 'play' || paused) return;
    const o = owner[t];
    if (o === WATER) { log('Click land on the far shore to send a boat across the water.'); return; }
    if (o === 0) return;
    const ratio = +$('ratio').value / 100;
    const border = borderInfo(0);
    const adjMine = neighbors(t).some(nb => owner[nb] === 0);
    const byLand = border.has(o) && (o >= 0 || mainLand[t] || adjMine);
    if (byLand) {
      if (launch(0, o, players[0].troops * ratio)) { Sfx.play('attack'); log(`Attacking ${o === NEUTRAL ? 'wild land' : players[o].name}...`); }
      return;
    }
    if (!neighbors(t).some(nb => owner[nb] === WATER)) { log('That land is not next to your border or a coast.'); return; }
    if (boats.filter(b => b.a === 0).length >= MAX_BOATS) { log(`You already have ${MAX_BOATS} boats at sea.`); return; }
    if (sendBoat(0, t, players[0].troops * ratio)) log(`A boat sets sail for ${o === NEUTRAL ? 'the far shore' : players[o].name}.`);
    else log('No sea route from your coast, or not enough troops (20+).');
  }
  $('ratio').addEventListener('input', e => { $('ratioLabel').textContent = e.target.value + '%'; });
  $('pauseBtn').addEventListener('click', () => { paused = !paused; $('pauseBtn').textContent = paused ? 'Resume' : 'Pause'; });
  $('restartBtn').addEventListener('click', () => { phase = 'setup'; showOverlay('Frontier', 'Set up a match, then click the map to choose where you start.', 'New map'); });
  $('startBtn').addEventListener('click', () => {
    generateMap(); setupPlayers(); attacks = []; elapsed = 0; paused = false; $('pauseBtn').textContent = 'Pause';
    cam.z = 1; cam.x = cam.y = 0;
    $('log').innerHTML = '';
    phase = 'pick';
    $('overlay').classList.add('hidden');
    log('Click anywhere on the main continent to place your capital.');
    renderSide();
  });
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const r = $('ratio');
    if (e.key === '[' || e.key === '-') { r.value = Math.max(5, +r.value - 5); r.dispatchEvent(new Event('input')); }
    if (e.key === ']' || e.key === '=') { r.value = Math.min(100, +r.value + 5); r.dispatchEvent(new Event('input')); }
    const step = 40 / cam.z;
    if (e.key === 'ArrowLeft' || e.key === 'a') cam.x -= step;
    if (e.key === 'ArrowRight' || e.key === 'd') cam.x += step;
    if (e.key === 'ArrowUp' || e.key === 'w') cam.y -= step;
    if (e.key === 'ArrowDown' || e.key === 's') cam.y += step;
    if (e.key.startsWith('Arrow')) e.preventDefault();
    if (e.key === ' ' && phase === 'play') { e.preventDefault(); $('pauseBtn').click(); }
    clampCam();
  });

  function showOverlay(title, text, btn) {
    $('ovTitle').textContent = title; $('ovText').textContent = text; $('startBtn').textContent = btn;
    $('overlay').classList.remove('hidden');
  }
  function log(msg) {
    const d = document.createElement('div'); d.textContent = msg;
    const l = $('log'); l.prepend(d);
    while (l.children.length > 30) l.lastChild.remove();
  }

  // ---------- Rendering ----------
  const fmt = n => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : Math.floor(n) + '');
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

  // Paints the terrain once per map at high resolution, interpolating elevation so coasts and hills look smooth.
  function buildTerrain() {
    const RES = 4; // pixels per tile in the terrain image (scaled up smoothly when drawn)
    const tw = W * RES, th = H * RES;
    terrainCanvas.width = tw; terrainCanvas.height = th;
    const tctx = terrainCanvas.getContext('2d');
    const im = tctx.createImageData(tw, th), d = im.data;
    const e = (u, v) => {
      u = Math.max(0, Math.min(W - 1.001, u)); v = Math.max(0, Math.min(H - 1.001, v));
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = y0 * W + x0;
      return lerp(lerp(elev[i], elev[i + 1], fx), lerp(elev[i + W], elev[i + W + 1], fx), fy);
    };
    const span = Math.max(1e-6, maxElev - seaLevel);
    for (let py = 0; py < th; py++) for (let px = 0; px < tw; px++) {
      const u = (px + 0.5) / RES - 0.5, v = (py + 0.5) / RES - 0.5;
      const h = e(u, v);
      let c;
      if (h <= seaLevel) {
        const depth = Math.min(1, (seaLevel - h) / 0.25);
        c = mix([74, 150, 190], [16, 42, 84], Math.sqrt(depth));
        if (seaLevel - h < 0.006) c = mix(c, [190, 225, 235], 0.5);
      } else {
        const t = (h - seaLevel) / span;
        if (h < seaLevel + 0.012) c = [214, 201, 152];
        else if (h < hillLevel) c = mix([112, 162, 86], [128, 158, 92], (h - seaLevel) / (hillLevel - seaLevel));
        else if (h < mountLevel) c = mix([140, 150, 98], [138, 124, 100], (h - hillLevel) / (mountLevel - hillLevel));
        else c = mix([150, 138, 128], [236, 236, 240], Math.min(1, (h - mountLevel) / ((maxElev - mountLevel) || 1) * 1.4));
        // Hill shading from the light in the top-left.
        const gx = e(u + 0.5, v) - e(u - 0.5, v), gy = e(u, v + 0.5) - e(u, v - 0.5);
        const shade = Math.max(0.6, Math.min(1.35, 1 - (gx + gy) * 9 * (0.4 + t)));
        c = [c[0] * shade, c[1] * shade, c[2] * shade];
      }
      const k = (py * tw + px) * 4;
      d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
    }
    tctx.putImageData(im, 0, 0);
  }

  let centroids = [];
  function rebuildTerritory() {
    const d = img.data;
    const sx = new Float64Array(players.length), sy = new Float64Array(players.length);
    for (let i = 0; i < N; i++) {
      const o = owner[i], k = i * 4;
      if (o >= 0) {
        const c = players[o].color;
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 150;
        sx[o] += i % W; sy[o] += (i / W) | 0;
      } else if (o === NEUTRAL && !mainLand[i] && phase === 'pick') { d[k] = 0; d[k + 1] = 0; d[k + 2] = 0; d[k + 3] = 70; }
      else d[k + 3] = 0;
    }
    offCtx.putImageData(img, 0, 0);
    centroids = players.map((p, i) => (p.tiles ? [sx[i] / p.tiles, sy[i] / p.tiles] : null));
    dirty = false;
  }

  function render() {
    if (!owner) return;
    if (dirty) rebuildTerritory();
    ctx.setTransform(HiDPI.ratio(), 0, 0, HiDPI.ratio(), 0, 0);
    ctx.clearRect(0, 0, VW, VH);
    ctx.save();
    ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(terrainCanvas, 0, 0, VW, VH);
    ctx.drawImage(off, 0, 0, VW, VH);

    // Crisp borders along tile edges where ownership changes.
    const paths = players.map(() => new Path2D());
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, o = owner[i];
      if (x < W - 1) { const r = owner[i + 1]; if (r !== o) { if (o >= 0) { paths[o].moveTo((x + 1) * CELL, y * CELL); paths[o].lineTo((x + 1) * CELL, (y + 1) * CELL); } if (r >= 0) { paths[r].moveTo((x + 1) * CELL, y * CELL); paths[r].lineTo((x + 1) * CELL, (y + 1) * CELL); } } }
      if (y < H - 1) { const b = owner[i + W]; if (b !== o) { if (o >= 0) { paths[o].moveTo(x * CELL, (y + 1) * CELL); paths[o].lineTo((x + 1) * CELL, (y + 1) * CELL); } if (b >= 0) { paths[b].moveTo(x * CELL, (y + 1) * CELL); paths[b].lineTo((x + 1) * CELL, (y + 1) * CELL); } } }
    }
    ctx.lineCap = 'round';
    players.forEach((p, i) => {
      if (!p.tiles) return;
      ctx.strokeStyle = `rgb(${p.color.map(v => v * 0.55 | 0)})`; ctx.lineWidth = 2.2 / Math.sqrt(cam.z);
      ctx.stroke(paths[i]);
    });

    // Boats
    for (const b of boats) {
      const f = Math.min(b.pos, b.path.length - 1), k = Math.floor(f), t = f - k;
      const p0 = b.path[k], p1 = b.path[Math.min(k + 1, b.path.length - 1)];
      const x = (lerp(p0 % W, p1 % W, t) + 0.5) * CELL, y = (lerp((p0 / W) | 0, (p1 / W) | 0, t) + 0.5) * CELL;
      const ang = Math.atan2(((p1 / W) | 0) - ((p0 / W) | 0), (p1 % W) - (p0 % W));
      // Dotted wake to the destination
      ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1;
      const end = b.path[b.path.length - 1];
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo((end % W + 0.5) * CELL, (((end / W) | 0) + 0.5) * CELL); ctx.stroke(); ctx.setLineDash([]);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = `rgb(${players[b.a].color})`; ctx.strokeStyle = '#111'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -4); ctx.lineTo(-3, 0); ctx.lineTo(-5, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.font = 'bold 8px system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.fillText(fmt(b.troops), x, y - 7);
    }

    // Spawn preview
    if (phase === 'pick' && hoverTile >= 0) {
      const ok = owner[hoverTile] === NEUTRAL && mainLand[hoverTile];
      ctx.strokeStyle = ok ? '#fff' : '#f87171'; ctx.lineWidth = 2 / cam.z;
      ctx.beginPath(); ctx.arc((hoverTile % W + 0.5) * CELL, (((hoverTile / W) | 0) + 0.5) * CELL, 3.5 * CELL, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    // Labels drawn in screen space so text stays sharp at every zoom.
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    players.forEach((p, i) => {
      if (!p.alive || !p.tiles || !centroids[i]) return;
      const x = ((centroids[i][0] + 0.5) * CELL - cam.x) * cam.z, y = ((centroids[i][1] + 0.5) * CELL - cam.y) * cam.z;
      if (x < -50 || y < -50 || x > VW + 50 || y > VH + 50) return;
      const size = Math.max(10, Math.min(30, Math.sqrt(p.tiles) * 1.1 * Math.sqrt(cam.z)));
      ctx.font = `800 ${size}px system-ui, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.fillStyle = '#fff';
      ctx.strokeText(p.name, x, y - size * 0.55); ctx.fillText(p.name, x, y - size * 0.55);
      ctx.font = `600 ${size * 0.8}px system-ui, sans-serif`;
      ctx.strokeText(fmt(p.troops), x, y + size * 0.45); ctx.fillText(fmt(p.troops), x, y + size * 0.45);
    });
    if (cam.z > 1.01) {
      ctx.font = '600 12px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.7)';
      ctx.fillText(`Zoom ${cam.z.toFixed(1)}×`, 10, VH - 12);
    }
    if (paused) { ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, 0, VW, VH); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 40px system-ui'; ctx.fillText('PAUSED', VW / 2, VH / 2); }
  }

  function renderSide() {
    if (!players.length) return;
    const me = players[0];
    const outgoing = attacks.filter(a => a.a === 0).reduce((s, a) => s + a.troops, 0) + boats.filter(b => b.a === 0).reduce((s, b) => s + b.troops, 0);
    $('you').innerHTML = `Troops: <b>${fmt(me.troops)}</b> / ${fmt(maxTroops(me))}<br>Territory: <b>${me.tiles}</b> tiles (${(me.tiles / landCount * 100).toFixed(1)}%)<br>Troops attacking: ${fmt(outgoing)} · boats at sea: ${boats.filter(b => b.a === 0).length}/${MAX_BOATS}<br>Goal: ${Math.round(WIN_SHARE * 100)}% of all land`;
    const order = players.map((p, i) => ({ p, i })).sort((a, b) => b.p.tiles - a.p.tiles);
    $('board').innerHTML = order.map(({ p, i }) => `<li class="${p.alive ? '' : 'dead'} ${i === 0 ? 'me' : ''}"><span class="sw" style="background:rgb(${p.color})"></span>${p.name}: ${(p.tiles / landCount * 100).toFixed(1)}% · ${fmt(p.troops)}</li>`).join('');
  }

  function renderHover() {
    const el = $('hover');
    if (hoverTile < 0 || !owner) { el.textContent = ''; return; }
    const o = owner[hoverTile];
    if (o === WATER) { el.textContent = 'Water: cross it by clicking land on the far shore'; return; }
    const tname = ['Plains (cost ×1)', 'Hills (cost ×1.6)', 'Mountains (cost ×2.6)'][terr[hoverTile]];
    if (o === NEUTRAL) el.textContent = `Wild land · ${tname}${mainLand[hoverTile] ? '' : ' · island (reach it by boat)'}`;
    else { const p = players[o]; el.textContent = `${p.name} · ${tname} · ${fmt(p.troops)} troops over ${p.tiles} tiles`; }
  }

  // Read-only hooks for automated checks.
  window.__frontier = { get players() { return players; }, get boats() { return boats; }, get phase() { return phase; }, cam, sendBoat, get owner() { return owner; }, W, H };

  // Show a map behind the setup dialog.
  generateMap();
  tickTimer = setInterval(tick, TICK);
  (function frame() { render(); requestAnimationFrame(frame); })();
})();
