// Brick Blitz — brick breaker with power-ups and five levels
(() => {
  'use strict';
  const W = 640, H = 480, COLS = 12, BW = 50, BH = 20, TOP = 50, LEFT = (W - COLS * BW) / 2;
  const PADDLE_Y = H - 34, BALL_R = 6, BASE_SPEED = 330;
  const ROW_COLORS = ['#ff5d8f', '#ff9f43', '#ffd166', '#7ee081', '#3de0c8', '#5ad1ff', '#9b7bff', '#ff7ad9'];
  // Level maps: '.' empty, digit = colour row, 's' = silver (2 hits), 'g' = gold (unbreakable)
  const LEVELS = [
    ['............', '000000000000', '111111111111', '222222222222', '333333333333', '444444444444'],
    ['0..........0', '11........11', '222......222', '3333....3333', '44444ss44444', '555555555555', '666666666666'],
    ['ssssssssssss', '0.0.0.0.0.0.', '.1.1.1.1.1.1', '2.2.2.2.2.2.', '.3.3.3.3.3.3', 'g..........g', '444444444444'],
    ['....5555....', '...666666...', '..77777777..', '.0000000000.', 'gg11111111gg', '.2222222222.', '..33333333..', '...ssssss...'],
    ['s0s0s0s0s0s0', '1g1g1g1g1g1g', '222222222222', '3s3s3s3s3s3s', '444444444444', '5g5g5g5g5g5g', '666666666666', 'ssssssssssss'],
  ];
  const POWER = { W: '#4ade80', M: '#5ad1ff', S: '#ffb547', '+': '#f87171' };

  const $ = id => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d'), overlay = $('overlay');
  let state = 'menu'; // menu | serve | play | paused | between | over
  let level, lives, score, bricks, balls, paddle, drops, particles, slowT, wideT, keys = {};

  function newGame() { level = 0; lives = 3; score = 0; loadLevel(); }
  function loadLevel() {
    bricks = [];
    LEVELS[level].forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === '.') return;
      const kind = ch === 's' ? 'silver' : ch === 'g' ? 'gold' : 'normal';
      bricks.push({ x: LEFT + c * BW, y: TOP + r * BH, kind, hp: kind === 'silver' ? 2 : 1, color: kind === 'normal' ? ROW_COLORS[+ch] : null });
    }));
    paddle = { x: W / 2, w: 90 };
    drops = []; particles = []; slowT = 0; wideT = 0;
    serve();
  }
  function serve() { balls = [{ x: paddle.x, y: PADDLE_Y - BALL_R - 1, vx: 0, vy: 0, stuck: true }]; state = 'serve'; }
  function launch() {
    for (const b of balls) if (b.stuck) {
      const ang = -Math.PI / 2 + (Math.random() * 0.6 - 0.3);
      b.vx = Math.cos(ang); b.vy = Math.sin(ang); b.stuck = false;
    }
    state = 'play';
  }
  const speed = () => (BASE_SPEED + level * 25) * (slowT > 0 ? 0.65 : 1);

  function update(dt) {
    // Paddle via keyboard
    const pw = wideT > 0 ? 140 : 90;
    paddle.w += (pw - paddle.w) * Math.min(1, dt * 10);
    if (keys.ArrowLeft) paddle.x -= 520 * dt;
    if (keys.ArrowRight) paddle.x += 520 * dt;
    paddle.x = Math.max(paddle.w / 2, Math.min(W - paddle.w / 2, paddle.x));
    if (state === 'serve') { balls[0].x = paddle.x; return; }
    if (state !== 'play') return;
    slowT = Math.max(0, slowT - dt); wideT = Math.max(0, wideT - dt);

    const sp = speed();
    for (const b of balls) {
      // Sub-step to avoid tunnelling through bricks.
      const steps = Math.ceil(sp * dt / 4);
      for (let s = 0; s < steps; s++) stepBall(b, sp * dt / steps);
    }
    balls = balls.filter(b => b.y < H + 20);
    if (!balls.length) {
      lives--;
      if (lives <= 0) return gameOver(false);
      wideT = 0; slowT = 0; drops = [];
      serve();
    }
    for (const d of drops) {
      d.y += 150 * dt;
      if (d.y > PADDLE_Y - 8 && d.y < PADDLE_Y + 14 && Math.abs(d.x - paddle.x) < paddle.w / 2 + 12) { d.y = H + 99; applyPower(d.type); }
    }
    drops = drops.filter(d => d.y < H + 20);
    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 400 * dt; p.t -= dt; });
    particles = particles.filter(p => p.t > 0);
    if (!bricks.some(b => b.kind !== 'gold')) levelClear();
  }

  function stepBall(b, dist) {
    b.x += b.vx * dist; b.y += b.vy * dist;
    if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx); }
    if (b.x > W - BALL_R) { b.x = W - BALL_R; b.vx = -Math.abs(b.vx); }
    if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy); }
    // Paddle: bounce angle depends on where the ball hits.
    if (b.vy > 0 && b.y + BALL_R >= PADDLE_Y && b.y + BALL_R <= PADDLE_Y + 12 && Math.abs(b.x - paddle.x) <= paddle.w / 2 + BALL_R) {
      const rel = (b.x - paddle.x) / (paddle.w / 2);
      const ang = -Math.PI / 2 + rel * 1.05;
      b.vx = Math.cos(ang); b.vy = Math.sin(ang); b.y = PADDLE_Y - BALL_R;
    }
    for (let i = 0; i < bricks.length; i++) {
      const br = bricks[i];
      const nx = Math.max(br.x, Math.min(b.x, br.x + BW)), ny = Math.max(br.y, Math.min(b.y, br.y + BH));
      const dx = b.x - nx, dy = b.y - ny;
      if (dx * dx + dy * dy > BALL_R * BALL_R) continue;
      // Reflect on the axis of least penetration.
      const overlapX = Math.min(b.x + BALL_R - br.x, br.x + BW - (b.x - BALL_R));
      const overlapY = Math.min(b.y + BALL_R - br.y, br.y + BH - (b.y - BALL_R));
      if (overlapX < overlapY) { b.vx = b.x < br.x + BW / 2 ? -Math.abs(b.vx) : Math.abs(b.vx); }
      else { b.vy = b.y < br.y + BH / 2 ? -Math.abs(b.vy) : Math.abs(b.vy); }
      hitBrick(i);
      break;
    }
    // Keep the ball from going too horizontal.
    if (Math.abs(b.vy) < 0.25) { b.vy = 0.25 * Math.sign(b.vy || -1); const l = Math.hypot(b.vx, b.vy); b.vx /= l; b.vy /= l; }
  }

  function hitBrick(i) {
    const br = bricks[i];
    if (br.kind === 'gold') return;
    br.hp--;
    if (br.hp > 0) { score += 20; return; }
    bricks.splice(i, 1);
    score += br.kind === 'silver' ? 80 : 50 + level * 10;
    for (let k = 0; k < 8; k++) particles.push({ x: br.x + BW / 2, y: br.y + BH / 2, vx: Math.random() * 240 - 120, vy: Math.random() * -180, t: 0.6, c: br.color || '#ccd' });
    if (Math.random() < 0.13) {
      const types = ['W', 'M', 'S', 'W', 'M', '+'];
      drops.push({ x: br.x + BW / 2, y: br.y + BH / 2, type: types[Math.floor(Math.random() * types.length)] });
    }
  }

  function applyPower(t) {
    score += 100;
    if (t === 'W') wideT = 15;
    if (t === 'S') slowT = 12;
    if (t === '+') lives = Math.min(9, lives + 1);
    if (t === 'M') {
      const src = balls[0];
      if (!src) return;
      for (const a of [-0.5, 0.5]) {
        const ang = Math.atan2(src.vy, src.vx) + a;
        balls.push({ x: src.x, y: src.y, vx: Math.cos(ang), vy: Math.sin(ang), stuck: false });
      }
    }
  }

  function levelClear() {
    score += 500 * (level + 1);
    if (level + 1 >= LEVELS.length) return gameOver(true);
    state = 'between';
    showOverlay(`Level ${level + 1} cleared!`, `Score ${score.toLocaleString()} · Lives ${lives}`, `Start level ${level + 2}`);
  }
  function gameOver(won) {
    state = 'over';
    let best = 0;
    try { best = +localStorage.getItem('arcadeshelf.brickblitz.best') || 0; if (score > best) localStorage.setItem('arcadeshelf.brickblitz.best', score); } catch (e) { /* ignore */ }
    showOverlay(won ? 'You cleared every level!' : 'Game over', `Final score ${score.toLocaleString()}${score > best ? ' (new best!)' : ` · Best ${best.toLocaleString()}`}`, 'Play again');
  }
  function showOverlay(t, txt, btn) { $('ovTitle').textContent = t; $('ovText').textContent = txt; $('startBtn').textContent = btn; overlay.classList.remove('hidden'); }

  // ---------- Render ----------
  function render() {
    ctx.fillStyle = '#10132a'; ctx.fillRect(0, 0, W, H);
    if (!bricks) return;
    for (const b of bricks) {
      ctx.fillStyle = b.kind === 'gold' ? '#d4a72c' : b.kind === 'silver' ? (b.hp === 2 ? '#c9cfe6' : '#8b91ab') : b.color;
      ctx.fillRect(b.x + 1, b.y + 1, BW - 2, BH - 2);
      ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(b.x + 1, b.y + 1, BW - 2, 4);
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(b.x + 1, b.y + BH - 5, BW - 2, 4);
    }
    for (const p of particles) { ctx.globalAlpha = p.t / 0.6; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 4, 4); }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const d of drops) {
      ctx.fillStyle = POWER[d.type];
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(d.x - 14, d.y - 8, 28, 16, 8) : ctx.rect(d.x - 14, d.y - 8, 28, 16); ctx.fill();
      ctx.fillStyle = '#10132a'; ctx.fillText(d.type, d.x, d.y + 1);
    }
    ctx.fillStyle = wideT > 0 ? '#4ade80' : '#e8ebf7';
    ctx.fillRect(paddle.x - paddle.w / 2, PADDLE_Y, paddle.w, 10);
    for (const b of balls) { ctx.fillStyle = slowT > 0 ? '#ffb547' : '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2); ctx.fill(); }
    // HUD
    ctx.textAlign = 'left'; ctx.fillStyle = '#e8ebf7'; ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(`Score ${score.toLocaleString()}`, 12, 22);
    ctx.textAlign = 'center'; ctx.fillText(`Level ${level + 1} / ${LEVELS.length}`, W / 2, 22);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f87171'; ctx.fillText('♥'.repeat(lives), W - 12, 22);
    if (state === 'serve') { ctx.textAlign = 'center'; ctx.fillStyle = '#9aa3c7'; ctx.fillText('Click or press Space to launch', W / 2, H / 2 + 60); }
    if (state === 'paused') { ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui'; ctx.fillText('PAUSED', W / 2, H / 2); }
  }

  // ---------- Input ----------
  cv.addEventListener('mousemove', e => {
    const r = cv.getBoundingClientRect();
    if (paddle) paddle.x = (e.clientX - r.left) / r.width * W;
  });
  cv.addEventListener('click', () => { if (state === 'serve') launch(); });
  document.addEventListener('keydown', e => {
    keys[e.key] = true;
    if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key) && state !== 'menu') e.preventDefault();
    if (e.key === ' ' && state === 'serve') launch();
    if ((e.key === 'p' || e.key === 'P') && (state === 'play' || state === 'paused')) state = state === 'play' ? 'paused' : 'play';
  });
  document.addEventListener('keyup', e => { keys[e.key] = false; });
  $('startBtn').addEventListener('click', e => {
    e.currentTarget.blur();
    if (state === 'between') { level++; loadLevel(); } else newGame();
    overlay.classList.add('hidden');
  });

  // Read-only hooks for automated checks.
  window.__brick = { get bricks() { return bricks; }, get balls() { return balls; }, get state() { return state; }, get lives() { return lives; }, get score() { return score; }, get paddle() { return paddle; } };

  let last = performance.now();
  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.04); last = now;
    if (bricks) update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
