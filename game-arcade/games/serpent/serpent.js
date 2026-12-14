// Serpent — classic grid snake
(() => {
  'use strict';
  const N = 24, S = 20, BEST_KEY = 'arcadeshelf.serpent.best';
  const $ = id => document.getElementById(id);
  const ctx = HiDPI.setup($('game'), N * S, N * S), overlay = $('overlay');
  let prev = null, particles = [], shake = 0;
  let snake, dir, queue, apple, golden, score, alive = false, paused = false, wrapMode = false, acc = 0;
  let best = 0;
  try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (e) { /* ignore */ }

  function start() {
    wrapMode = $('wrap').value === '1';
    snake = [{ x: 8, y: 12 }, { x: 7, y: 12 }, { x: 6, y: 12 }];
    dir = { x: 1, y: 0 }; queue = []; score = 0; golden = null; acc = 0; alive = true; paused = false;
    apple = freeCell(); prev = snake.map(p => ({ ...p })); particles = [];
    overlay.classList.add('hidden');
    hud();
  }
  function freeCell() {
    let c;
    do { c = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) }; }
    while (snake.some(s => s.x === c.x && s.y === c.y) || (apple && apple.x === c.x && apple.y === c.y));
    return c;
  }
  const stepMs = () => Math.max(55, 140 - snake.length * 2.2);

  function turn(x, y) {
    const lastDir = queue.length ? queue[queue.length - 1] : dir;
    if (lastDir.x === -x && lastDir.y === -y) return; // no instant reversal
    if (lastDir.x === x && lastDir.y === y) return;
    if (queue.length < 3) queue.push({ x, y });
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 120; particles.push({ x: (x + 0.5) * S, y: (y + 0.5) * S, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.5 + Math.random() * 0.3, color }); }
  }
  function step() {
    prev = snake.map(p => ({ ...p }));
    if (queue.length) { dir = queue.shift(); Sfx.play('tick'); }
    let head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (wrapMode) { head.x = (head.x + N) % N; head.y = (head.y + N) % N; }
    else if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N) return die('You hit the wall.');
    // The tail moves away this step, so touching the current tail tip is allowed.
    if (snake.slice(0, -1).some(s => s.x === head.x && s.y === head.y)) return die('You bit your own tail.');
    snake.unshift(head);
    let grew = false;
    if (head.x === apple.x && head.y === apple.y) { score++; grew = true; Sfx.play('eat'); burst(apple.x, apple.y, '#f87171', 14); apple = freeCell(); if (!golden && Math.random() < 0.2) golden = Object.assign(freeCell(), { t: 5000 }); }
    if (golden && head.x === golden.x && head.y === golden.y) { score += 5; grew = true; Sfx.play('coin'); burst(golden.x, golden.y, '#ffd166', 24); golden = null; }
    if (!grew) snake.pop();
    hud();
  }

  function die(why) {
    alive = false; shake = 10; Sfx.play('lose');
    const isBest = score > best;
    if (isBest) { best = score; try { localStorage.setItem(BEST_KEY, best); } catch (e) { /* ignore */ } }
    $('ovTitle').textContent = 'Game over';
    $('ovText').textContent = `${why} Score ${score}, length ${snake.length}.${isBest ? ' New best!' : ''}`;
    $('startBtn').textContent = 'Play again';
    overlay.classList.remove('hidden');
    hud();
  }
  function hud() { $('score').textContent = `Score ${score}`; $('best').textContent = `Best ${best}`; }

  function render(dt) {
    const W = N * S;
    ctx.save();
    if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake = Math.max(0, shake - dt * 0.03); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { ctx.fillStyle = (x + y) % 2 ? '#14281d' : '#183224'; ctx.fillRect(x * S, y * S, S, S); }
    if (!snake) { ctx.restore(); return; }
    const pulse = 1 + Math.sin(performance.now() / 180) * 0.06;
    // Apple with highlight and leaf
    const ax = apple.x * S + S / 2, ay = apple.y * S + S / 2 + 1;
    const g = ctx.createRadialGradient(ax - 3, ay - 3, 1, ax, ay, S * 0.45);
    g.addColorStop(0, '#ffb3b3'); g.addColorStop(0.35, '#f25555'); g.addColorStop(1, '#a81e2c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ax, ay, S * 0.4 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6b3d1f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ax, ay - S * 0.3); ctx.lineTo(ax + 1, ay - S * 0.48); ctx.stroke();
    ctx.fillStyle = '#5cc26a'; ctx.beginPath(); ctx.ellipse(ax + 4, ay - S * 0.42, 4, 2, -0.5, 0, Math.PI * 2); ctx.fill();
    if (golden) {
      ctx.globalAlpha = golden.t < 1500 ? 0.4 + 0.6 * Math.abs(Math.sin(golden.t / 100)) : 1;
      const gx = golden.x * S + S / 2, gy = golden.y * S + S / 2;
      ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 14;
      const gg = ctx.createRadialGradient(gx - 3, gy - 3, 1, gx, gy, S * 0.5);
      gg.addColorStop(0, '#fff6c8'); gg.addColorStop(0.4, '#ffd166'); gg.addColorStop(1, '#c78a12');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(gx, gy, S * 0.45 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    // Smoothly interpolated body: slide each segment from its previous cell toward its current one.
    const t = alive && !paused ? Math.min(1, acc / stepMs()) : 1;
    const pts = snake.map((c, i) => {
      const p = prev && prev[i] ? prev[i] : (prev ? prev[prev.length - 1] : c);
      if (Math.abs(p.x - c.x) > 1 || Math.abs(p.y - c.y) > 1) return { x: c.x, y: c.y, jump: true };
      return { x: p.x + (c.x - p.x) * t, y: p.y + (c.y - p.y) * t };
    });
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      for (let i = pts.length - 1; i > 0; i--) {
        const a = pts[i], b = pts[i - 1];
        if (Math.abs(a.x - b.x) > 1.5 || Math.abs(a.y - b.y) > 1.5) continue; // wrap seam
        const f = i / pts.length;
        ctx.strokeStyle = pass === 0 ? '#0d3b22' : `rgb(${Math.round(70 - f * 25)},${Math.round(215 - f * 70)},${Math.round(125 - f * 40)})`;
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
    if (alive && Math.sin(performance.now() / 300) > 0.7) { ctx.strokeStyle = '#ff6b8a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx + dir.x * S * 0.45, hy + dir.y * S * 0.45); ctx.lineTo(hx + dir.x * S * 0.75, hy + dir.y * S * 0.75); ctx.stroke(); }
    // Particles
    particles.forEach(p => { p.t -= dt / 1000; p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000; p.vx *= 0.94; p.vy *= 0.94; });
    particles = particles.filter(p => p.t > 0);
    particles.forEach(p => { ctx.globalAlpha = Math.min(1, p.t * 2); ctx.fillStyle = p.color; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); });
    ctx.globalAlpha = 1;
    ctx.restore();
    if (paused) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, W); ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui'; ctx.textAlign = 'center'; ctx.fillText('PAUSED', W / 2, W / 2); }
  }

  const KEYMAP = { ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0] };
  document.addEventListener('keydown', e => {
    if (!alive) { if (e.key === 'Enter') start(); return; }
    if (KEYMAP[e.key]) { e.preventDefault(); if (!paused) turn(...KEYMAP[e.key]); }
    if (e.key === 'p' || e.key === 'P') paused = !paused;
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

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(now - last, 200); last = now;
    if (alive && !paused) {
      acc += dt;
      if (golden) { golden.t -= dt; if (golden.t <= 0) golden = null; }
      while (alive && acc >= stepMs()) { acc -= stepMs(); step(); }
    }
    render(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
