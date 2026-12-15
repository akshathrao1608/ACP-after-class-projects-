// Serpent — grid snake with modes, power-ups and combos
(() => {
  'use strict';
  const N = 24, S = 20, STORE = 'arcadeshelf.serpent.v2';
  const $ = id => document.getElementById(id);
  const ctx = HiDPI.setup($('game'), N * S, N * S), overlay = $('overlay');

  // Modes: walls kill (classic), edges wrap, a maze of blocks, or two linked portal pairs.
  const MODES = {
    classic: { name: 'Classic', blurb: 'Solid walls. The original.' },
    wrap:    { name: 'Wrap', blurb: 'Leave one edge, come back on the other.' },
    maze:    { name: 'Maze', blurb: 'Blocks on the board. A new layout every 10 apples.' },
    portals: { name: 'Portals', blurb: 'Two linked gateways. Walls wrap.' },
  };
  const SPEEDS = { relaxed: { name: 'Relaxed', base: 170, min: 85 }, normal: { name: 'Normal', base: 140, min: 55 }, fast: { name: 'Fast', base: 105, min: 42 } };
  // Power-ups appear now and then and last a few seconds on the board.
  const POWERS = {
    slow:   { name: 'Slow-mo', color: '#6fc8ff', glyph: '⏱', time: 6000 },
    shrink: { name: 'Shrink', color: '#c792ff', glyph: '✂', time: 0 },
    ghost:  { name: 'Ghost', color: '#e8f0ff', glyph: '👻', time: 5000 },
    golden: { name: 'Golden apple', color: '#ffd166', glyph: '★', time: 0 },
  };
  const MAZES = [
    // Each is a list of [x, y, w, h] blocks.
    [[5, 5, 4, 1], [15, 5, 4, 1], [5, 18, 4, 1], [15, 18, 4, 1], [11, 9, 2, 6]],
    [[4, 4, 1, 7], [19, 13, 1, 7], [8, 11, 8, 1], [4, 19, 6, 1], [14, 4, 6, 1]],
    [[6, 6, 12, 1], [6, 17, 12, 1], [6, 7, 1, 3], [17, 14, 1, 3]],
    [[3, 11, 6, 1], [15, 12, 6, 1], [11, 3, 1, 6], [12, 15, 1, 6]],
    [[7, 7, 2, 2], [15, 7, 2, 2], [7, 15, 2, 2], [15, 15, 2, 2], [11, 11, 2, 2]],
  ];

  let save = { best: {}, games: 0, apples: 0, mode: 'classic', speed: 'normal' };
  try { Object.assign(save, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { /* ignore */ }
  try { const old = +localStorage.getItem('arcadeshelf.serpent.best'); if (old && !save.best.classic) save.best.classic = old; } catch (e) { /* ignore */ }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { /* ignore */ } };

  let prev = null, particles = [], floaters = [], shake = 0;
  let snake, dir, queue, apple, power, score, alive = false, paused = false, acc = 0, eaten = 0;
  let blocks = new Set(), portals = [], mazeIx = 0;
  let combo = 1, comboUntil = 0, slowUntil = 0, ghostUntil = 0, clock = 0;
  const key = (x, y) => y * N + x;

  function buildMaze() {
    blocks = new Set();
    if (save.mode !== 'maze') return;
    for (const [bx, by, w, h] of MAZES[mazeIx % MAZES.length]) for (let y = by; y < by + h; y++) for (let x = bx; x < bx + w; x++) blocks.add(key(x, y));
    if (!alive || !snake || snake.length <= 3) for (let x = 0; x < N; x++) blocks.delete(key(x, 12)); // keep the starting lane open
  }
  function placePortals() {
    portals = [];
    if (save.mode !== 'portals') return;
    const a = freeCell(), b = freeCell([a]);
    portals = [a, b];
  }
  function start() {
    save.mode = $('mode').value; save.speed = $('speed').value; persist();
    snake = [{ x: 8, y: 12 }, { x: 7, y: 12 }, { x: 6, y: 12 }];
    dir = { x: 1, y: 0 }; queue = []; score = 0; eaten = 0; power = null; acc = 0; alive = true; paused = false;
    alive = false; combo = 1; comboUntil = 0; slowUntil = 0; ghostUntil = 0; clock = 0; mazeIx = Math.floor(Math.random() * MAZES.length);
    apple = null; buildMaze(); alive = true; placePortals(); apple = freeCell();
    prev = snake.map(p => ({ ...p })); particles = []; floaters = [];
    overlay.classList.add('hidden');
    hud();
  }
  // A random free cell, kept away from the snake's head so nothing spawns right in front of it.
  function freeCell(extra = []) {
    for (let tries = 0; tries < 2000; tries++) {
      const c = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) };
      if (snake.some(s => s.x === c.x && s.y === c.y)) continue;
      if (blocks.has(key(c.x, c.y))) continue;
      if (apple && apple.x === c.x && apple.y === c.y) continue;
      if (power && power.x === c.x && power.y === c.y) continue;
      if (portals.concat(extra).some(p => p.x === c.x && p.y === c.y)) continue;
      if (Math.abs(c.x - snake[0].x) + Math.abs(c.y - snake[0].y) < 3) continue;
      return c;
    }
    return { x: 0, y: 0 };
  }
  const stepMs = () => {
    const sp = SPEEDS[save.speed] || SPEEDS.normal;
    const ms = Math.max(sp.min, sp.base - snake.length * 2.2);
    return clock < slowUntil ? ms * 1.7 : ms;
  };

  function turn(x, y) {
    const lastDir = queue.length ? queue[queue.length - 1] : dir;
    if (lastDir.x === -x && lastDir.y === -y) return; // no instant reversal
    if (lastDir.x === x && lastDir.y === y) return;
    if (queue.length < 3) queue.push({ x, y });
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 120; particles.push({ x: (x + 0.5) * S, y: (y + 0.5) * S, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.5 + Math.random() * 0.3, color }); }
  }
  const floatText = (x, y, text, color) => floaters.push({ x: (x + 0.5) * S, y: (y + 0.5) * S, text, color, t: 1 });

  function step() {
    prev = snake.map(p => ({ ...p }));
    if (queue.length) { dir = queue.shift(); Sfx.play('tick'); }
    let head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    const wraps = save.mode !== 'classic' && save.mode !== 'maze';
    if (wraps) { head.x = (head.x + N) % N; head.y = (head.y + N) % N; }
    else if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N) return die('You hit the wall.');
    // Stepping into a portal carries you out of its twin, still heading the same way.
    const pi = portals.findIndex(p => p.x === head.x && p.y === head.y);
    if (pi >= 0) { const o = portals[1 - pi]; head = { x: (o.x + dir.x + N) % N, y: (o.y + dir.y + N) % N }; Sfx.play('flip'); burst(o.x, o.y, '#7cc4d4', 10); }
    if (blocks.has(key(head.x, head.y))) return die('You crashed into a block.');
    // The tail moves away this step, so touching the current tail tip is allowed. Ghosts pass through themselves.
    if (clock >= ghostUntil && snake.slice(0, -1).some(s => s.x === head.x && s.y === head.y)) return die('You bit your own tail.');
    snake.unshift(head);
    let grew = false;
    if (head.x === apple.x && head.y === apple.y) {
      // Combo: apples eaten in quick succession are worth more, up to ×5.
      combo = clock < comboUntil ? Math.min(5, combo + 1) : 1;
      comboUntil = clock + 3200;
      score += combo; eaten++; save.apples++; grew = true; Sfx.play('eat');
      burst(apple.x, apple.y, '#f87171', 14);
      floatText(apple.x, apple.y, combo > 1 ? `+${combo} ×${combo}` : '+1', combo > 1 ? '#ffd166' : '#fff');
      if (save.mode === 'maze' && eaten % 10 === 0) { mazeIx++; buildMaze(); clearBlocksNearSnake(); floatText(head.x, head.y, 'New maze!', '#7cc4d4'); }
      apple = freeCell();
      if (!power && Math.random() < 0.3) {
        const kinds = ['golden', 'golden', 'slow', 'shrink', 'ghost'];
        power = Object.assign(freeCell(), { kind: kinds[Math.floor(Math.random() * kinds.length)], t: 6000 });
      }
    }
    if (power && head.x === power.x && head.y === power.y) {
      const P = POWERS[power.kind];
      burst(power.x, power.y, P.color, 24);
      if (power.kind === 'golden') { score += 5 * combo; grew = true; Sfx.play('coin'); floatText(power.x, power.y, `+${5 * combo}`, P.color); }
      if (power.kind === 'slow') { slowUntil = clock + P.time; Sfx.play('good'); floatText(power.x, power.y, 'Slow-mo', P.color); }
      if (power.kind === 'ghost') { ghostUntil = clock + P.time; Sfx.play('good'); floatText(power.x, power.y, 'Ghost', P.color); }
      if (power.kind === 'shrink') { const cut = Math.min(4, snake.length - 3); for (let k = 0; k < cut; k++) snake.pop(); score += 2; Sfx.play('good'); floatText(power.x, power.y, `−${cut} length`, P.color); }
      power = null;
    }
    if (!grew) snake.pop();
    hud();
  }
  function clearBlocksNearSnake() { for (const s of snake) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) blocks.delete(key(s.x + dx, s.y + dy)); }

  function die(why) {
    alive = false; shake = 10; Sfx.play('lose');
    save.games++;
    const isBest = score > (save.best[save.mode] || 0);
    if (isBest) save.best[save.mode] = score;
    persist();
    $('ovTitle').textContent = 'Game over';
    $('ovText').textContent = `${why} Score ${score}, length ${snake.length}, ${eaten} apples.${isBest ? ' New best for ' + MODES[save.mode].name + '!' : ''}`;
    $('startBtn').textContent = 'Play again';
    overlay.classList.remove('hidden');
    hud(); stats();
  }
  function hud() {
    $('score').textContent = `Score ${score || 0}`;
    $('best').textContent = `Best ${save.best[save.mode] || 0} (${MODES[save.mode].name})`;
    const fx = [];
    if (alive && clock < comboUntil && combo > 1) fx.push(`<span class="fx combo">Combo ×${combo}</span>`);
    if (alive && clock < slowUntil) fx.push(`<span class="fx slow">Slow-mo ${Math.ceil((slowUntil - clock) / 1000)}s</span>`);
    if (alive && clock < ghostUntil) fx.push(`<span class="fx ghost">Ghost ${Math.ceil((ghostUntil - clock) / 1000)}s</span>`);
    $('effects').innerHTML = fx.join('');
  }
  function stats() {
    $('stats').innerHTML = `Games played: ${save.games} · Apples eaten: ${save.apples}<br>Best: ${Object.entries(MODES).map(([id, m]) => `${m.name} ${save.best[id] || 0}`).join(' · ')}`;
  }

  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function render(dt) {
    const W = N * S, now = performance.now();
    ctx.save();
    if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake = Math.max(0, shake - dt * 0.03); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { ctx.fillStyle = (x + y) % 2 ? '#14281d' : '#183224'; ctx.fillRect(x * S, y * S, S, S); }
    if (save.mode === 'wrap' || save.mode === 'portals') { ctx.strokeStyle = 'rgba(124,196,212,.35)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2; ctx.strokeRect(1, 1, W - 2, W - 2); ctx.setLineDash([]); }
    if (!snake) { ctx.restore(); return; }
    // Maze blocks
    for (const b of blocks) {
      const x = (b % N) * S, y = Math.floor(b / N) * S;
      ctx.fillStyle = '#3c4a3f'; roundRect(x + 1, y + 1, S - 2, S - 2, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x + 3, y + 3, S - 6, 3);
    }
    // Portals: two spinning rings
    portals.forEach((p, i) => {
      const cx = (p.x + 0.5) * S, cy = (p.y + 0.5) * S;
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = i ? `rgba(255,140,90,${0.9 - k * 0.25})` : `rgba(110,200,255,${0.9 - k * 0.25})`;
        ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, S * (0.2 + k * 0.12), now / 300 + k, now / 300 + k + Math.PI * 1.3); ctx.stroke();
      }
    });
    const pulse = 1 + Math.sin(now / 180) * 0.06;
    // Apple with highlight and leaf
    const ax = apple.x * S + S / 2, ay = apple.y * S + S / 2 + 1;
    const g = ctx.createRadialGradient(ax - 3, ay - 3, 1, ax, ay, S * 0.45);
    g.addColorStop(0, '#ffb3b3'); g.addColorStop(0.35, '#f25555'); g.addColorStop(1, '#a81e2c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ax, ay, S * 0.4 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6b3d1f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ax, ay - S * 0.3); ctx.lineTo(ax + 1, ay - S * 0.48); ctx.stroke();
    ctx.fillStyle = '#5cc26a'; ctx.beginPath(); ctx.ellipse(ax + 4, ay - S * 0.42, 4, 2, -0.5, 0, Math.PI * 2); ctx.fill();
    if (power) {
      const P = POWERS[power.kind];
      ctx.globalAlpha = power.t < 1500 ? 0.4 + 0.6 * Math.abs(Math.sin(power.t / 100)) : 1;
      const gx = power.x * S + S / 2, gy = power.y * S + S / 2;
      ctx.shadowColor = P.color; ctx.shadowBlur = 14;
      ctx.fillStyle = P.color; ctx.beginPath(); ctx.arc(gx, gy, S * 0.45 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#1b1d26'; ctx.font = `bold ${S * 0.55}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(power.kind === 'ghost' ? '◌' : P.glyph, gx, gy + 1);
      ctx.globalAlpha = 1;
    }
    // Smoothly interpolated body: slide each segment from its previous cell toward its current one.
    const t = alive && !paused ? Math.min(1, acc / stepMs()) : 1;
    const pts = snake.map((c, i) => {
      const p = prev && prev[i] ? prev[i] : (prev ? prev[prev.length - 1] : c);
      if (Math.abs(p.x - c.x) > 1 || Math.abs(p.y - c.y) > 1) return { x: c.x, y: c.y, jump: true };
      return { x: p.x + (c.x - p.x) * t, y: p.y + (c.y - p.y) * t };
    });
    const ghost = alive && clock < ghostUntil;
    ctx.globalAlpha = ghost ? 0.55 : 1;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      for (let i = pts.length - 1; i > 0; i--) {
        const a = pts[i], b = pts[i - 1];
        if (Math.abs(a.x - b.x) > 1.5 || Math.abs(a.y - b.y) > 1.5) continue; // wrap or portal seam
        const f = i / pts.length;
        const body = clock < slowUntil && alive ? `rgb(${Math.round(80 - f * 25)},${Math.round(180 - f * 60)},${Math.round(230 - f * 40)})` : `rgb(${Math.round(70 - f * 25)},${Math.round(215 - f * 70)},${Math.round(125 - f * 40)})`;
        ctx.strokeStyle = pass === 0 ? '#0d3b22' : body;
        ctx.lineWidth = (pass === 0 ? S * 0.86 : S * 0.7) * (1 - f * 0.3);
        ctx.beginPath(); ctx.moveTo((a.x + 0.5) * S, (a.y + 0.5) * S); ctx.lineTo((b.x + 0.5) * S, (b.y + 0.5) * S); ctx.stroke();
      }
    }
    const h = pts[0], hx = (h.x + 0.5) * S, hy = (h.y + 0.5) * S;
    ctx.fillStyle = alive ? '#8af0a8' : '#9aa3a0';
    ctx.beginPath(); ctx.arc(hx, hy, S * 0.46, 0, Math.PI * 2); ctx.fill();
    // Eyes look where the snake is heading
    const px = -dir.y, py = dir.x;
    for (const side of [-1, 1]) {
      const exx = hx + dir.x * S * 0.12 + px * side * S * 0.22, eyy = hy + dir.y * S * 0.12 + py * side * S * 0.22;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(exx, eyy, S * 0.15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#10132a'; ctx.beginPath(); ctx.arc(exx + dir.x * 2, eyy + dir.y * 2, S * (alive ? 0.08 : 0.04), 0, Math.PI * 2); ctx.fill();
    }
    if (alive && Math.sin(now / 300) > 0.7) { ctx.strokeStyle = '#ff6b8a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx + dir.x * S * 0.45, hy + dir.y * S * 0.45); ctx.lineTo(hx + dir.x * S * 0.75, hy + dir.y * S * 0.75); ctx.stroke(); }
    ctx.globalAlpha = 1;
    // Particles and floating score text
    particles.forEach(p => { p.t -= dt / 1000; p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000; p.vx *= 0.94; p.vy *= 0.94; });
    particles = particles.filter(p => p.t > 0);
    particles.forEach(p => { ctx.globalAlpha = Math.min(1, p.t * 2); ctx.fillStyle = p.color; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); });
    floaters.forEach(f => { f.t -= dt / 900; f.y -= dt * 0.03; });
    floaters = floaters.filter(f => f.t > 0);
    ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    floaters.forEach(f => { ctx.globalAlpha = Math.min(1, f.t * 2); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y); });
    ctx.globalAlpha = 1;
    // Combo timer bar along the top
    if (alive && combo > 1 && clock < comboUntil) { ctx.fillStyle = '#ffd166'; ctx.fillRect(0, 0, W * (comboUntil - clock) / 3200, 3); }
    ctx.restore();
    if (paused) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, W); ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui'; ctx.textAlign = 'center'; ctx.fillText('PAUSED', W / 2, W / 2); }
  }

  const KEYMAP = { ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0] };
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'SELECT') return;
    if (!alive) { if (e.key === 'Enter') start(); return; }
    if (KEYMAP[e.key]) { e.preventDefault(); if (!paused) turn(...KEYMAP[e.key]); }
    if (e.key === ' ') e.preventDefault();
    if (e.key === 'p' || e.key === 'P' || e.key === ' ') paused = !paused;
  });
  let touch = null;
  $('game').addEventListener('touchstart', e => { touch = e.touches[0]; }, { passive: true });
  $('game').addEventListener('touchend', e => {
    if (!touch || !alive) return;
    const t = e.changedTouches[0], dx = t.clientX - touch.clientX, dy = t.clientY - touch.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 20) Math.abs(dx) > Math.abs(dy) ? turn(Math.sign(dx), 0) : turn(0, Math.sign(dy));
    touch = null;
  });
  $('startBtn').addEventListener('click', e => { e.currentTarget.blur(); start(); });
  $('mode').innerHTML = Object.entries(MODES).map(([id, m]) => `<option value="${id}">${m.name}: ${m.blurb}</option>`).join('');
  $('speed').innerHTML = Object.entries(SPEEDS).map(([id, m]) => `<option value="${id}">${m.name}</option>`).join('');
  $('mode').value = save.mode; $('speed').value = save.speed;
  $('mode').addEventListener('change', () => { save.mode = $('mode').value; persist(); hud(); });
  hud(); stats();

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(now - last, 200); last = now;
    if (alive && !paused) {
      acc += dt; clock += dt;
      if (power) { power.t -= dt; if (power.t <= 0) power = null; }
      while (alive && acc >= stepMs()) { acc -= stepMs(); step(); }
      hud();
    }
    render(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  window.__serpent = { start, get snake() { return snake; }, get alive() { return alive; }, get blocks() { return blocks; }, get portals() { return portals; }, step, turn, save };
})();
