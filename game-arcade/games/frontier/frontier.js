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
  const cv = $('map'), ctx = cv.getContext('2d');
  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const offCtx = off.getContext('2d');
  const img = offCtx.createImageData(W, H);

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
    for (let b = 1; b < players.length; b++) {
      const p = players[b];
      if (!p.alive) continue;
      p.nextAI -= TICK;
      if (p.nextAI <= 0) { botThink(b); p.nextAI = (1200 + Math.random() * 2200) / p.skill; }
    }
    checkEnd();
    render();
    renderSide();
  }

  function stepAttack(atk) {
    const A = players[atk.a];
    if (!A.alive) return false;
    const T = atk.t >= 0 ? players[atk.t] : null;
    if (T && !T.alive) { A.troops += atk.troops; return false; }
    const cands = [];
    for (let i = 0; i < N; i++) {
      if (owner[i] !== atk.t || (atk.t === NEUTRAL && !mainLand[i])) continue;
      let n = 0;
      for (const nb of neighbors(i)) if (owner[nb] === atk.a) n++;
      if (n) cands.push({ i, s: n + Math.random() * 1.5 });
    }
    if (!cands.length) { A.troops += atk.troops; return false; }
    cands.sort((x, y) => y.s - x.s);
    const take = Math.min(40, Math.ceil(cands.length * 0.1) + 1);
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
    if (p.troops < 150 || p.troops < max * 0.2) return;
    const border = borderInfo(b);
    if (!border.size) return;
    const hasNeutral = border.has(NEUTRAL);
    const rivals = [...border.keys()].filter(k => k >= 0);
    if (hasNeutral && (Math.random() < p.greed || !rivals.length)) {
      launch(b, NEUTRAL, p.troops * (0.3 + Math.random() * 0.25));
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
    if (me.tiles >= mainCount * WIN_SHARE) return finish(true, `You control ${Math.round(me.tiles / mainCount * 100)}% of the continent.`);
  }
  function finish(won, why) {
    phase = 'over';
    const mins = Math.floor(elapsed / 60000), secs = Math.floor(elapsed / 1000) % 60;
    showOverlay(won ? 'Victory!' : 'Defeated', `${why} Time: ${mins}m ${secs}s.`, 'New map');
  }

  // ---------- Input ----------
  function tileAt(e) {
    const r = cv.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * W), y = Math.floor((e.clientY - r.top) / r.height * H);
    return x >= 0 && y >= 0 && x < W && y < H ? y * W + x : -1;
  }
  cv.addEventListener('mousemove', e => { hoverTile = tileAt(e); renderHover(); if (phase === 'pick') render(); });
  cv.addEventListener('mouseleave', () => { hoverTile = -1; renderHover(); });
  cv.addEventListener('click', e => {
    const t = tileAt(e);
    if (t < 0) return;
    if (phase === 'pick') {
      if (owner[t] !== NEUTRAL || !mainLand[t]) { log('Pick a spot on the main continent.'); return; }
      claim(0, t, 3);
      spawnBots();
      phase = 'play';
      log('The race for land begins!');
      render(); renderSide();
      return;
    }
    if (phase !== 'play' || paused) return;
    const o = owner[t];
    if (o === WATER) { log("You can't cross water: there are no boats in Frontier."); return; }
    if (o === 0) return;
    if (o === NEUTRAL && !mainLand[t]) { log('That island is out of reach.'); return; }
    const border = borderInfo(0);
    if (!border.has(o)) { log(o === NEUTRAL ? 'That land is not next to your border.' : `You don't share a border with ${players[o].name}.`); return; }
    const ratio = +$('ratio').value / 100;
    if (launch(0, o, players[0].troops * ratio)) log(`Attacking ${o === NEUTRAL ? 'wild land' : players[o].name}...`);
  });
  $('ratio').addEventListener('input', e => { $('ratioLabel').textContent = e.target.value + '%'; });
  $('pauseBtn').addEventListener('click', () => { paused = !paused; $('pauseBtn').textContent = paused ? 'Resume' : 'Pause'; });
  $('restartBtn').addEventListener('click', () => { phase = 'setup'; showOverlay('Frontier', 'Set up a match, then click the map to choose where you start.', 'New map'); });
  $('startBtn').addEventListener('click', () => {
    generateMap(); setupPlayers(); attacks = []; elapsed = 0; paused = false; $('pauseBtn').textContent = 'Pause';
    $('log').innerHTML = '';
    phase = 'pick';
    $('overlay').classList.add('hidden');
    log('Click anywhere on the main continent to place your capital.');
    render(); renderSide();
  });
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    const r = $('ratio');
    if (e.key === '[' || e.key === '-') { r.value = Math.max(5, +r.value - 5); r.dispatchEvent(new Event('input')); }
    if (e.key === ']' || e.key === '=') { r.value = Math.min(100, +r.value + 5); r.dispatchEvent(new Event('input')); }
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
  const TERRAIN_RGB = [[150, 170, 120], [135, 140, 104], [160, 152, 140]];

  function render() {
    if (!owner) return;
    const d = img.data;
    const sx = new Float64Array(players.length), sy = new Float64Array(players.length);
    for (let i = 0; i < N; i++) {
      const o = owner[i], k = i * 4;
      let r, g, b;
      if (o === WATER) {
        const depth = Math.min(1, Math.max(0, -elev[i] * 1.5));
        r = 28 - depth * 10; g = 70 - depth * 25; b = 120 - depth * 30;
      } else {
        const t = TERRAIN_RGB[terr[i]];
        if (o === NEUTRAL) { [r, g, b] = mainLand[i] ? t : [t[0] * 0.8, t[1] * 0.8, t[2] * 0.8]; }
        else {
          const c = players[o].color, tint = 0.72;
          r = c[0] * tint + t[0] * (1 - tint); g = c[1] * tint + t[1] * (1 - tint); b = c[2] * tint + t[2] * (1 - tint);
          let edge = false;
          for (const nb of neighbors(i)) if (owner[nb] !== o) { edge = true; break; }
          if (edge) { r = c[0] * 0.55; g = c[1] * 0.55; b = c[2] * 0.55; }
          sx[o] += i % W; sy[o] += (i / W) | 0;
        }
        if (terr[i] === 2) { r *= 0.92; g *= 0.92; b *= 0.92; }
      }
      d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 255;
    }
    offCtx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, W * CELL, H * CELL);

    // Spawn preview
    if (phase === 'pick' && hoverTile >= 0) {
      const ok = owner[hoverTile] === NEUTRAL && mainLand[hoverTile];
      ctx.strokeStyle = ok ? '#fff' : '#f87171'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc((hoverTile % W + 0.5) * CELL, (((hoverTile / W) | 0) + 0.5) * CELL, 3.5 * CELL, 0, Math.PI * 2); ctx.stroke();
    }
    // Labels
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    players.forEach((p, i) => {
      if (!p.alive || !p.tiles) return;
      const x = sx[i] / p.tiles * CELL + CELL / 2, y = sy[i] / p.tiles * CELL + CELL / 2;
      const size = Math.max(10, Math.min(26, Math.sqrt(p.tiles) * 1.1));
      ctx.font = `bold ${size}px system-ui, sans-serif`;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.fillStyle = '#fff';
      ctx.strokeText(p.name, x, y - size * 0.55); ctx.fillText(p.name, x, y - size * 0.55);
      ctx.font = `${size * 0.8}px system-ui, sans-serif`;
      ctx.strokeText(fmt(p.troops), x, y + size * 0.45); ctx.fillText(fmt(p.troops), x, y + size * 0.45);
    });
    if (paused) { ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#fff'; ctx.font = 'bold 40px system-ui'; ctx.fillText('PAUSED', cv.width / 2, cv.height / 2); }
  }

  function renderSide() {
    if (!players.length) return;
    const me = players[0];
    const outgoing = attacks.filter(a => a.a === 0).reduce((s, a) => s + a.troops, 0);
    $('you').innerHTML = `Troops: <b>${fmt(me.troops)}</b> / ${fmt(maxTroops(me))}<br>Territory: <b>${me.tiles}</b> tiles (${(me.tiles / mainCount * 100).toFixed(1)}%)<br>Troops attacking: ${fmt(outgoing)}<br>Goal: ${Math.round(WIN_SHARE * 100)}% of the continent`;
    const order = players.map((p, i) => ({ p, i })).sort((a, b) => b.p.tiles - a.p.tiles);
    $('board').innerHTML = order.map(({ p, i }) => `<li class="${p.alive ? '' : 'dead'} ${i === 0 ? 'me' : ''}"><span class="sw" style="background:rgb(${p.color})"></span>${p.name}: ${(p.tiles / mainCount * 100).toFixed(1)}% · ${fmt(p.troops)}</li>`).join('');
  }

  function renderHover() {
    const el = $('hover');
    if (hoverTile < 0 || !owner) { el.textContent = ''; return; }
    const o = owner[hoverTile];
    if (o === WATER) { el.textContent = 'Water: impassable'; return; }
    const tname = ['Plains (cost ×1)', 'Hills (cost ×1.6)', 'Mountains (cost ×2.6)'][terr[hoverTile]];
    if (o === NEUTRAL) el.textContent = `Wild land · ${tname}${mainLand[hoverTile] ? '' : ' · unreachable island'}`;
    else { const p = players[o]; el.textContent = `${p.name} · ${tname} · ${fmt(p.troops)} troops over ${p.tiles} tiles`; }
  }

  // Show a map behind the setup dialog.
  generateMap(); render();
  tickTimer = setInterval(tick, TICK);
})();
