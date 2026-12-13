// Serpent — classic grid snake
(() => {
  'use strict';
  const N = 24, S = 20, BEST_KEY = 'arcadeshelf.serpent.best';
  const $ = id => document.getElementById(id);
  const ctx = $('game').getContext('2d'), overlay = $('overlay');
  let snake, dir, queue, apple, golden, score, alive = false, paused = false, wrapMode = false, acc = 0;
  let best = 0;
  try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (e) { /* ignore */ }

  function start() {
    wrapMode = $('wrap').value === '1';
    snake = [{ x: 8, y: 12 }, { x: 7, y: 12 }, { x: 6, y: 12 }];
    dir = { x: 1, y: 0 }; queue = []; score = 0; golden = null; acc = 0; alive = true; paused = false;
    apple = freeCell();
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

  function step() {
    if (queue.length) dir = queue.shift();
    let head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (wrapMode) { head.x = (head.x + N) % N; head.y = (head.y + N) % N; }
    else if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N) return die('You hit the wall.');
    // The tail moves away this step, so touching the current tail tip is allowed.
    if (snake.slice(0, -1).some(s => s.x === head.x && s.y === head.y)) return die('You bit your own tail.');
    snake.unshift(head);
    let grew = false;
    if (head.x === apple.x && head.y === apple.y) { score++; grew = true; apple = freeCell(); if (!golden && Math.random() < 0.2) golden = Object.assign(freeCell(), { t: 5000 }); }
    if (golden && head.x === golden.x && head.y === golden.y) { score += 5; grew = true; golden = null; }
    if (!grew) snake.pop();
    hud();
  }

  function die(why) {
    alive = false;
    const isBest = score > best;
    if (isBest) { best = score; try { localStorage.setItem(BEST_KEY, best); } catch (e) { /* ignore */ } }
    $('ovTitle').textContent = 'Game over';
    $('ovText').textContent = `${why} Score ${score}, length ${snake.length}.${isBest ? ' New best!' : ''}`;
    $('startBtn').textContent = 'Play again';
    overlay.classList.remove('hidden');
    hud();
  }
  function hud() { $('score').textContent = `Score ${score}`; $('best').textContent = `Best ${best}`; }

  function render() {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { ctx.fillStyle = (x + y) % 2 ? '#14281d' : '#173022'; ctx.fillRect(x * S, y * S, S, S); }
    if (!snake) return;
    ctx.fillStyle = '#f87171';
    ctx.beginPath(); ctx.arc(apple.x * S + S / 2, apple.y * S + S / 2, S * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4'; ctx.fillRect(apple.x * S + S / 2 - 1, apple.y * S + 2, 3, 5);
    if (golden) {
      ctx.globalAlpha = golden.t < 1500 ? 0.4 + 0.6 * Math.abs(Math.sin(golden.t / 100)) : 1;
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(golden.x * S + S / 2, golden.y * S + S / 2, S * 0.45, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    snake.forEach((s, i) => {
      const t = i / snake.length;
      ctx.fillStyle = i === 0 ? '#86efac' : `rgb(${74 - t * 30},${222 - t * 80},${128 - t * 50})`;
      ctx.fillRect(s.x * S + 1, s.y * S + 1, S - 2, S - 2);
    });
    const h = snake[0];
    ctx.fillStyle = '#10132a';
    const ex = dir.y !== 0 ? [5, 13] : [dir.x > 0 ? 12 : 6, dir.x > 0 ? 12 : 6], ey = dir.x !== 0 ? [5, 13] : [dir.y > 0 ? 12 : 6, dir.y > 0 ? 12 : 6];
    ctx.fillRect(h.x * S + ex[0], h.y * S + ey[0], 3, 3); ctx.fillRect(h.x * S + ex[1], h.y * S + ey[1], 3, 3);
    if (paused) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, N * S, N * S); ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui'; ctx.textAlign = 'center'; ctx.fillText('PAUSED', N * S / 2, N * S / 2); }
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
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
