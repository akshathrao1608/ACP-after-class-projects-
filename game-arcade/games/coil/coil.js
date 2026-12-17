// Coil page: loop, drawing, input, menus, saves and the ghost replay. Rules live in logic.js.
(() => {
  'use strict';
  const C = window.CoilLogic, N = C.N;
  const STORE = 'arcadeshelf.coil.v1';
  const $ = id => document.getElementById(id);
  const sfx = n => { try { window.Sfx && Sfx.play(n); } catch (e) { /* optional */ } };
  let store = {};
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }
  store.levels = store.levels || {}; store.ghosts = store.ghosts || {}; store.endlessBest = store.endlessBest || 0;
  if (store.showGhost === undefined) store.showGhost = true;
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* full: drop ghosts and retry */ store.ghosts = {}; try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e2) { /* give up */ } } };

  const cv = $('board'), ctx = cv.getContext('2d');
  let dpr = 1, cell = 24;
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth || 576;
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr);
    cell = cv.width / N;
    drawStatic();
  }

  let s = null, running = false, paused = false, moveAcc = 0, last = 0, ghost = null, floats = [], flash = 0;
  const ghostKey = () => s.mode === 'level' ? 'L' + s.levelIndex : 'E';

  // ---------- menus ----------
  function menu() {
    running = false; s = s || null;
    const ov = $('overlay'); ov.hidden = false;
    const unlocked = i => i === 0 || !!store.levels[i - 1];
    const totalStars = Object.values(store.levels).reduce((a, l) => a + (l.stars || 0), 0);
    ov.innerHTML = `<h2>Coil</h2><p>Campaign: 25 boards. Every fifth is a boss you beat by wrapping your body around it. ${totalStars}/75 stars.</p>
      <div class="coil-levels">${C.LEVELS.map((L, i) => {
        const r = store.levels[i];
        return `<button class="coil-lv ${L.boss ? 'boss' : ''}" data-lv="${i}" ${unlocked(i) ? '' : 'disabled'} title="${L.name}">${i + 1}<small>${r ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : L.boss ? 'boss' : '☆☆☆'}</small></button>`;
      }).join('')}</div>
      <div class="row"><button class="btn primary" id="endlessBtn">Endless mode</button></div>
      <p class="help">Endless: a new hazard every 10 food. Best score ${store.endlessBest}.</p>
      <div class="coil-opts"><label><input type="checkbox" id="ghostOpt" ${store.showGhost ? 'checked' : ''}> Show ghost of my best run</label></div>`;
    for (const b of ov.querySelectorAll('.coil-lv')) b.onclick = () => start('level', +b.dataset.lv);
    $('endlessBtn').onclick = () => start('endless', 0);
    $('ghostOpt').onchange = e => { store.showGhost = e.target.checked; persist(); };
    drawStatic();
  }
  function start(mode, i) {
    s = C.newRun(mode, i, Math.floor(Math.random() * 1e9));
    const g = store.ghosts[ghostKey()];
    ghost = store.showGhost && g ? { path: C.unpack(g.p), lens: C.unpack(g.l) } : null;
    floats = []; moveAcc = 0; paused = false;
    const ov = $('overlay');
    const L = s.L;
    ov.hidden = false;
    ov.innerHTML = `<h2>${mode === 'level' ? `${i + 1}. ${L.name}` : 'Endless'}</h2><p>${mode === 'endless' ? 'Eat to grow. Every 10 food adds a hazard: a pillar, a spark, a gate or a portal.' : L.boss ? `Grow long enough, then close a loop of your body around the core. ${L.boss.hp} hits to win.` : `Eat ${L.goal} food.${L.keys.length ? ' Keys open the red doors.' : ''} Par ${L.par} s.`}</p><p class="help">Press any arrow or tap to start.</p>`;
    running = false;
    const go = () => { ov.hidden = true; running = true; last = performance.now(); sfx('click'); };
    pendingStart = go;
    drawStatic(); draw(0);
  }
  let pendingStart = null;
  function endScreen() {
    running = false;
    const ov = $('overlay'); ov.hidden = false;
    const key = ghostKey(), rec = { p: C.pack(s.path), l: C.pack(s.lens) };
    let extra = '';
    if (s.mode === 'level') {
      const L = s.L;
      if (s.won) {
        const st = C.stars(s), prev = store.levels[s.levelIndex];
        const better = !prev || s.t < prev.time;
        store.levels[s.levelIndex] = { stars: Math.max(st, prev ? prev.stars : 0), time: Math.min(s.t, prev ? prev.time : Infinity), score: Math.max(s.score, prev ? prev.score : 0) };
        if (better) store.ghosts[key] = rec;
        persist();
        const why = [`Cleared`, `Under par (${L.par} s)`, L.keys.length ? 'Every key' : L.boss ? 'Reach a ×3 combo' : 'Reach a ×4 combo'];
        extra = `<div class="coil-stars">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</div><p class="help">${why.map((w, k) => `${k < st ? '★' : '☆'} ${w}`).join(' · ')}</p>`;
        sfx('win');
      } else sfx('lose');
      const next = s.won && s.levelIndex < 24;
      ov.innerHTML = `<h2>${s.won ? 'Board cleared' : causeText(s.cause)}</h2>${extra}<p>Score ${s.score} · ${fmt(s.t)} · best combo ×${s.bestCombo}</p>
        <div class="row">${next ? '<button class="btn primary" id="nextBtn">Next board</button>' : ''}<button class="btn ${next ? '' : 'primary'}" id="retryBtn">Retry</button><button class="btn" id="menuBtn">Levels</button></div>`;
      if (next) $('nextBtn').onclick = () => start('level', s.levelIndex + 1);
    } else {
      const best = s.score > store.endlessBest;
      if (best) { store.endlessBest = s.score; store.ghosts.E = rec; persist(); }
      sfx('lose');
      ov.innerHTML = `<h2>${causeText(s.cause)}</h2><p>Score <b>${s.score}</b>${best ? ' · new best!' : ` · best ${store.endlessBest}`}</p><p class="help">${s.eaten} food · ${s.hazards.length} hazards survived · best combo ×${s.bestCombo}</p>
        <div class="row"><button class="btn primary" id="retryBtn">Again</button><button class="btn" id="menuBtn">Menu</button></div>`;
    }
    $('retryBtn').onclick = () => start(s.mode, s.levelIndex);
    $('menuBtn').onclick = menu;
  }
  const causeText = c => ({ wall: 'Hit a wall', door: 'Hit a locked door', gate: 'Caught by a gate', self: 'Crossed your own trace', boss: 'Ran into the core', spark: 'Zapped by a spark' }[c] || 'Short circuit');

  // ---------- loop ----------
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (running && !paused && s) {
      C.tick(s, dt);
      moveAcc += dt * C.speedOf(s);
      let guard = 0;
      while (moveAcc >= 1 && guard++ < 4) { moveAcc -= 1; C.step(s); handleEvents(); if (s.dead || s.won) break; }
      handleEvents();
      if (s.dead || s.won) { flash = s.dead ? 1 : 0; setTimeout(endScreen, s.dead ? 650 : 350); running = false; }
      hud();
    }
    if (s) draw(dt);
  }
  function handleEvents() {
    for (const e of s.events.splice(0)) {
      if (e.k === 'eat') { sfx(e.kind === 'prism' ? 'power' : 'eat'); floatAt(e.at, `+${e.pts}${e.combo > 1 ? ` ×${e.combo}` : ''}`, e.kind === 'decay' ? '#ffbf47' : e.kind === 'prism' ? '#d59bff' : '#bff'); }
      else if (e.k === 'key') sfx('coin');
      else if (e.k === 'portal') sfx('move');
      else if (e.k === 'dash') sfx('jump');
      else if (e.k === 'phase') sfx('bounce');
      else if (e.k === 'bossHit') { sfx('kill'); flash = .6; floatAt(e.at, e.hp > 0 ? `Core hit! ${e.hp} left` : 'Core down!', '#f8f'); }
      else if (e.k === 'hazard') { sfx('bad'); floatAt(s.snake[s.snake.length - 1], `New hazard: ${e.kind}`, '#ffbf47'); }
      else if (e.k === 'die') sfx('hurt');
    }
  }
  function floatAt(i, text, color) { floats.push({ x: (C.cx(i) + .5) * cell, y: (C.cy(i) + .5) * cell, text, color, t: 0 }); }
  function hud() {
    $('hScore').textContent = s.score;
    $('hCombo').textContent = `×${s.combo}`;
    $('hLen').textContent = s.snake.length;
    if (s.mode === 'endless') { $('hGoalLabel').textContent = 'Hazard in'; $('hGoal').textContent = s.nextHazardAt - s.eaten; }
    else if (s.boss) { $('hGoalLabel').textContent = 'Core'; $('hGoal').textContent = `${s.boss.hp}/${s.boss.max}`; }
    else { $('hGoalLabel').textContent = 'Food'; $('hGoal').textContent = `${s.eaten}/${s.L.goal}`; }
    $('hTime').textContent = fmt(s.t);
    $('hDash').style.setProperty('--p', s.dash > 0 ? `${(s.dash / 1.2) * 100}%` : s.snake.length > 4 ? '100%' : '0%');
  }
  const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  // ---------- drawing ----------
  const stat = document.createElement('canvas');
  function drawStatic() {
    stat.width = cv.width; stat.height = cv.height;
    const c = stat.getContext('2d');
    c.fillStyle = '#06241b'; c.fillRect(0, 0, stat.width, stat.height);
    // faint circuit traces
    c.strokeStyle = '#0d3527'; c.lineWidth = Math.max(1, cell * .06);
    const r = C.rng(77);
    for (let k = 0; k < 34; k++) {
      let x = Math.floor(r() * N), y = Math.floor(r() * N);
      c.beginPath(); c.moveTo((x + .5) * cell, (y + .5) * cell);
      for (let m = 0; m < 4; m++) { if (r() < .5) x = Math.max(0, Math.min(N - 1, x + Math.floor(r() * 9) - 4)); else y = Math.max(0, Math.min(N - 1, y + Math.floor(r() * 9) - 4)); c.lineTo((x + .5) * cell, (y + .5) * cell); }
      c.stroke();
      c.fillStyle = '#0f4232'; c.beginPath(); c.arc((x + .5) * cell, (y + .5) * cell, cell * .14, 0, 7); c.fill();
    }
    c.fillStyle = '#0a2f23';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) c.fillRect((x + .5) * cell - 1, (y + .5) * cell - 1, 2, 2);
    if (!s) return;
    // chips (walls)
    for (let i = 0; i < C.CELLS; i++) if (s.walls[i]) {
      const x = C.cx(i) * cell, y = C.cy(i) * cell;
      c.fillStyle = '#16191d'; c.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      c.fillStyle = '#2a2f36'; c.fillRect(x + cell * .2, y + cell * .2, cell * .6, cell * .6);
      c.fillStyle = '#b08a3e';
      for (let k = 0; k < 3; k++) { c.fillRect(x + cell * (.22 + k * .22), y, cell * .08, cell * .14); c.fillRect(x + cell * (.22 + k * .22), y + cell * .86, cell * .08, cell * .14); }
    }
  }
  function draw(dt) {
    const c = ctx;
    if (stat.width !== cv.width || (s && s.walls.some && s._wallsDrawn !== s.hazards.length)) { drawStatic(); if (s) s._wallsDrawn = s.hazards.length; }
    c.drawImage(stat, 0, 0);
    const t = performance.now() / 1000;
    const center = i => [(C.cx(i) + .5) * cell, (C.cy(i) + .5) * cell];
    // portals
    const pcol = ['#5ff0ff', '#ff8af2', '#b7ff6a', '#ffcf5a', '#9aa8ff'];
    s.portals.forEach((p, k) => p.forEach(i => { const [x, y] = center(i); c.strokeStyle = pcol[k % pcol.length]; c.lineWidth = cell * .12; c.beginPath(); c.arc(x, y, cell * (.3 + .06 * Math.sin(t * 4 + k)), 0, 7); c.stroke(); }));
    // gates
    for (const g of s.gates) {
      const solid = C.gateSolid(g, s.moves), period = g.on + g.off, p = (s.moves + g.phase) % period;
      const warn = !solid && period - p <= 4;   // about to close
      for (const i of g.cells) {
        const x = C.cx(i) * cell, y = C.cy(i) * cell;
        if (solid) { c.fillStyle = '#ffbf47'; c.fillRect(x + 2, y + 2, cell - 4, cell - 4); c.fillStyle = '#7a4e00'; c.fillRect(x + 2, y + cell / 2 - 2, cell - 4, 4); }
        else { c.strokeStyle = warn && Math.floor(t * 8) % 2 ? '#ffbf47' : 'rgba(255,191,71,.3)'; c.lineWidth = 2; c.strokeRect(x + 3, y + 3, cell - 6, cell - 6); }
      }
    }
    // doors and keys
    for (const d of s.doors) if (!d.open) for (const i of d.cells) { const x = C.cx(i) * cell, y = C.cy(i) * cell; c.fillStyle = '#a3262a'; c.fillRect(x + 1, y + 1, cell - 2, cell - 2); c.fillStyle = '#ffd36a'; c.fillRect(x + cell * .4, y + cell * .35, cell * .2, cell * .3); }
    for (const k of s.keys) if (k >= 0) { const [x, y] = center(k); c.fillStyle = '#ffd36a'; c.beginPath(); c.arc(x - cell * .12, y, cell * .18, 0, 7); c.fill(); c.fillRect(x, y - cell * .05, cell * .3, cell * .1); c.fillRect(x + cell * .2, y, cell * .08, cell * .16); }
    // food
    for (const f of s.food) {
      const [x, y] = center(f.at);
      if (f.kind === 'normal') { glow(c, x, y, cell * .22, '#cfffff', '#5ff0ff'); }
      else if (f.kind === 'decay') {
        const left = Math.max(0, 1 - (s.t - f.born) / 6);
        glow(c, x, y, cell * .26, '#fff1c4', '#ffbf47');
        c.strokeStyle = '#ffbf47'; c.lineWidth = cell * .08; c.beginPath(); c.arc(x, y, cell * .42, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2); c.stroke();
      } else {
        c.save(); c.translate(x, y); c.rotate(t * 2); c.fillStyle = '#d59bff'; c.shadowColor = '#d59bff'; c.shadowBlur = cell * .5;
        c.beginPath(); c.moveTo(0, -cell * .32); c.lineTo(cell * .26, 0); c.lineTo(0, cell * .32); c.lineTo(-cell * .26, 0); c.closePath(); c.fill(); c.restore();
      }
    }
    // boss core
    if (s.boss) {
      const cells = C.bossCells(s), x = C.cx(cells[0]) * cell, y = C.cy(cells[0]) * cell, w = s.boss.size * cell;
      c.save(); c.shadowColor = '#ff5ad1'; c.shadowBlur = cell * (.6 + .3 * Math.sin(t * 5));
      c.fillStyle = '#3a0f37'; c.fillRect(x + 2, y + 2, w - 4, w - 4);
      c.strokeStyle = '#ff5ad1'; c.lineWidth = cell * .1; c.strokeRect(x + 3, y + 3, w - 6, w - 6);
      c.restore();
      for (let k = 0; k < s.boss.max; k++) { c.fillStyle = k < s.boss.hp ? '#ff5ad1' : '#4a2346'; c.fillRect(x + k * (w / s.boss.max) + 2, y - cell * .3, w / s.boss.max - 4, cell * .18); }
    }
    // sparks
    for (const sp of s.sparks) { const [x, y] = center(sp.at); glow(c, x, y, cell * .25, '#fff', '#ff4747'); }
    // ghost of the best run
    if (ghost && s.moves > 0) {
      const k = Math.min(s.moves, ghost.path.length) - 1;
      if (k >= 0 && s.moves <= ghost.path.length + 20) {
        const len = ghost.lens[k], from = Math.max(0, k - len + 1);
        c.strokeStyle = 'rgba(200, 220, 255, .22)'; c.lineWidth = cell * .5; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath();
        for (let m = from; m <= k; m++) { const [x, y] = center(ghost.path[m]); if (m === from || adjacentJump(ghost.path[m - 1], ghost.path[m])) c.moveTo(x, y); else c.lineTo(x, y); }
        c.stroke();
      }
    }
    // the serpent
    drawSnake(c, t);
    // floating text
    c.textAlign = 'center'; c.font = `700 ${Math.round(cell * .55)}px system-ui, sans-serif`;
    for (const f of floats) { f.t += dt; c.globalAlpha = Math.max(0, 1 - f.t / 1.1); c.fillStyle = f.color; c.fillText(f.text, f.x, f.y - f.t * cell * 1.6); }
    c.globalAlpha = 1;
    floats = floats.filter(f => f.t < 1.1);
    if (flash > 0) { c.fillStyle = `rgba(255, 80, 120, ${flash * .35})`; c.fillRect(0, 0, cv.width, cv.height); flash = Math.max(0, flash - dt * 2); }
    if (paused && running) { c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#bff'; c.font = `800 ${cell * 1.4}px system-ui`; c.fillText('Paused', cv.width / 2, cv.height / 2); }
  }
  const adjacentJump = (a, b) => Math.abs(C.cx(a) - C.cx(b)) + Math.abs(C.cy(a) - C.cy(b)) > 1;
  function glow(c, x, y, r, inner, outer) {
    c.save(); c.shadowColor = outer; c.shadowBlur = r * 2.5; c.fillStyle = outer; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.fillStyle = inner; c.beginPath(); c.arc(x, y, r * .5, 0, 7); c.fill(); c.restore();
  }
  function drawSnake(c, t) {
    const body = s.snake, n = body.length;
    const frac = running && !paused ? Math.min(1, moveAcc) : 0;
    const pts = body.map(i => [(C.cx(i) + .5) * cell, (C.cy(i) + .5) * cell]);
    // glide the head forward between moves
    const head = pts[n - 1], [dx, dy] = C.DIRS[s.queue[0] || s.dir];
    const hx = head[0] + dx * cell * frac * .35, hy = head[1] + dy * cell * frac * .35;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    const col = s.dash > 0 ? '#ffffff' : '#6ff7ff';
    c.shadowColor = col; c.shadowBlur = cell * .7;
    for (let k = 1; k < n; k++) {
      const a = pts[k - 1], b = k === n - 1 ? [hx, hy] : pts[k];
      if (adjacentJump(body[k - 1], body[k])) continue;   // portal or phase: no line across the board
      c.strokeStyle = col; c.globalAlpha = .35 + .65 * (k / n); c.lineWidth = cell * (.32 + .3 * (k / n));
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    c.globalAlpha = 1; c.fillStyle = '#e8ffff'; c.beginPath(); c.arc(hx, hy, cell * .36, 0, 7); c.fill();
    if (s.phase > 0) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(hx, hy, cell * (.55 + .1 * Math.sin(t * 20)), 0, 7); c.stroke(); }
    c.restore();
  }

  // ---------- input ----------
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
  function turn(d) {
    if (pendingStart && !running) { const go = pendingStart; pendingStart = null; go(); }
    if (!s || !running || paused) return;
    C.queueTurn(s.queue, s.dir, d);
  }
  function doDash() { if (s && running && !paused && C.dash(s)) handleEvents(); }
  document.addEventListener('keydown', e => {
    if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
    const d = KEYS[e.key];
    if (d) { turn(d); e.preventDefault(); }
    else if (e.key === ' ' || e.key === 'Shift') { if (pendingStart && !running) turn(s.dir); else doDash(); e.preventDefault(); }
    else if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && running) { paused = !paused; }
  });
  let touch = null;
  cv.parentElement.addEventListener('pointerdown', e => { if (e.target.closest('button, input, label')) return; touch = { x: e.clientX, y: e.clientY }; if (pendingStart && !running) turn(s.dir); });
  cv.parentElement.addEventListener('pointermove', e => {
    if (!touch) return;
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    if (Math.hypot(dx, dy) < 24) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    touch = { x: e.clientX, y: e.clientY };
  });
  addEventListener('pointerup', () => { touch = null; });
  for (const b of document.querySelectorAll('.coil-pad button')) b.addEventListener('pointerdown', e => { e.preventDefault(); if (b.dataset.d) turn(b.dataset.d); else doDash(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) paused = true; });
  addEventListener('resize', resize);

  resize(); menu();
  requestAnimationFrame(t => { last = t; frame(t); });
  window.__coil = { get s() { return s; }, start, C };
})();
