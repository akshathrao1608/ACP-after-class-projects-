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
  const cv = $('game'), ctx = HiDPI.setup(cv, W, H), overlay = $('overlay');
  let shake = 0, flashes = [];
  const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.3 + 0.2, a: Math.random() }));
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
      (b.trail = b.trail || []).push({ x: b.x, y: b.y }); if (b.trail.length > 10) b.trail.shift();
      // Sub-step to avoid tunnelling through bricks.
      const steps = Math.ceil(sp * dt / 4);
      for (let s = 0; s < steps; s++) stepBall(b, sp * dt / steps);
    }
    balls = balls.filter(b => b.y < H + 20);
    if (!balls.length) {
      lives--; Sfx.play('hurt'); shake = 12;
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
    flashes.forEach(f => (f.t -= dt)); flashes = flashes.filter(f => f.t > 0);
    bricks.forEach(b => { if (b.flash) b.flash = Math.max(0, b.flash - dt * 6); });
    if (!bricks.some(b => b.kind !== 'gold')) levelClear();
  }

  function stepBall(b, dist) {
    b.x += b.vx * dist; b.y += b.vy * dist;
    if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx); Sfx.play('bounce'); }
    if (b.x > W - BALL_R) { b.x = W - BALL_R; b.vx = -Math.abs(b.vx); Sfx.play('bounce'); }
    if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy); Sfx.play('bounce'); }
    // Paddle: bounce angle depends on where the ball hits.
    if (b.vy > 0 && b.y + BALL_R >= PADDLE_Y && b.y + BALL_R <= PADDLE_Y + 12 && Math.abs(b.x - paddle.x) <= paddle.w / 2 + BALL_R) {
      const rel = (b.x - paddle.x) / (paddle.w / 2);
      const ang = -Math.PI / 2 + rel * 1.05;
      b.vx = Math.cos(ang); b.vy = Math.sin(ang); b.y = PADDLE_Y - BALL_R; Sfx.play('bounce'); paddle.squash = 1;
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
    if (br.kind === 'gold') { Sfx.play('tick'); br.flash = 1; return; }
    br.hp--; br.flash = 1;
    if (br.hp > 0) { score += 20; Sfx.play('tick'); return; }
    Sfx.play('brick'); shake = Math.max(shake, 3); flashes.push({ x: br.x + BW / 2, y: br.y + BH / 2, t: 0.25, c: br.color || '#dfe3f5' });
    bricks.splice(i, 1);
    score += br.kind === 'silver' ? 80 : 50 + level * 10;
    for (let k = 0; k < 8; k++) particles.push({ x: br.x + BW / 2, y: br.y + BH / 2, vx: Math.random() * 240 - 120, vy: Math.random() * -180, t: 0.6, c: br.color || '#ccd' });
    if (Math.random() < 0.13) {
      const types = ['W', 'M', 'S', 'W', 'M', '+'];
      drops.push({ x: br.x + BW / 2, y: br.y + BH / 2, type: types[Math.floor(Math.random() * types.length)] });
    }
  }

  function applyPower(t) {
    score += 100; Sfx.play('power');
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
    Sfx.play('win');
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
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  function render() {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#141838'); bg.addColorStop(1, '#0a0c1d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const now = performance.now() / 1000;
    for (const st of stars) { ctx.globalAlpha = 0.3 + 0.3 * Math.sin(now * 1.5 + st.a * 9); ctx.fillStyle = '#cdd4ff'; ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (!bricks) return;
    ctx.save();
    if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake = Math.max(0, shake - 0.6); }
    for (const b of bricks) {
      const base = b.kind === 'gold' ? '#d4a72c' : b.kind === 'silver' ? (b.hp === 2 ? '#c9cfe6' : '#8b91ab') : b.color;
      const g = ctx.createLinearGradient(0, b.y, 0, b.y + BH);
      g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.25)');
      ctx.shadowColor = base; ctx.shadowBlur = 8;
      ctx.fillStyle = base; rr(b.x + 2, b.y + 2, BW - 4, BH - 4, 4); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = g; rr(b.x + 2, b.y + 2, BW - 4, BH - 4, 4); ctx.fill();
      if (b.kind === 'gold') { ctx.strokeStyle = 'rgba(255,240,180,.8)'; ctx.lineWidth = 1; rr(b.x + 4, b.y + 4, BW - 8, BH - 8, 3); ctx.stroke(); }
      if (b.kind === 'silver' && b.hp === 1) { ctx.strokeStyle = 'rgba(30,30,50,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(b.x + 14, b.y + 3); ctx.lineTo(b.x + 22, b.y + 10); ctx.lineTo(b.x + 18, b.y + 17); ctx.stroke(); }
      if (b.flash) { ctx.fillStyle = `rgba(255,255,255,${b.flash * 0.7})`; rr(b.x + 2, b.y + 2, BW - 4, BH - 4, 4); ctx.fill(); }
    }
    for (const f of flashes) { ctx.globalAlpha = f.t / 0.25 * 0.5; ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(f.x, f.y, 34 * (1 - f.t / 0.25) + 6, 0, Math.PI * 2); ctx.fill(); }
    for (const p of particles) { ctx.globalAlpha = p.t / 0.6; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const d of drops) {
      ctx.shadowColor = POWER[d.type]; ctx.shadowBlur = 12;
      ctx.fillStyle = POWER[d.type]; rr(d.x - 15, d.y - 9, 30, 18, 9); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#10132a'; ctx.fillText(d.type, d.x, d.y + 1);
    }
    // Paddle with a slight squash after each hit
    paddle.squash = Math.max(0, (paddle.squash || 0) - 0.08);
    const pw = paddle.w * (1 + paddle.squash * 0.08), ph = 12 * (1 - paddle.squash * 0.25);
    const pg = ctx.createLinearGradient(0, PADDLE_Y, 0, PADDLE_Y + ph);
    pg.addColorStop(0, wideT > 0 ? '#a7f3c0' : '#ffffff'); pg.addColorStop(1, wideT > 0 ? '#22a35a' : '#8f98c4');
    ctx.shadowColor = wideT > 0 ? '#4ade80' : '#9bb0ff'; ctx.shadowBlur = 14;
    ctx.fillStyle = pg; rr(paddle.x - pw / 2, PADDLE_Y, pw, ph, 6); ctx.fill();
    ctx.shadowBlur = 0;
    for (const b of balls) {
      const col = slowT > 0 ? '#ffb547' : '#ffffff';
      (b.trail || []).forEach((t, k, arr) => { ctx.globalAlpha = (k / arr.length) * 0.35; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(t.x, t.y, BALL_R * (k / arr.length), 0, Math.PI * 2); ctx.fill(); });
      ctx.globalAlpha = 1; ctx.shadowColor = col; ctx.shadowBlur = 16;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
    // HUD
    ctx.textAlign = 'left'; ctx.fillStyle = '#e8ebf7'; ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(`Score ${score.toLocaleString()}`, 12, 22);
    ctx.textAlign = 'center'; ctx.fillText(`Level ${level + 1} / ${LEVELS.length}`, W / 2, 22);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f87171'; ctx.fillText('♥'.repeat(Math.max(0, lives)), W - 12, 22);
    let bx = 12;
    ctx.font = '600 11px system-ui'; ctx.textAlign = 'left';
    if (wideT > 0) { ctx.fillStyle = POWER.W; ctx.fillText(`WIDE ${wideT.toFixed(0)}s`, bx, 40); bx += 70; }
    if (slowT > 0) { ctx.fillStyle = POWER.S; ctx.fillText(`SLOW ${slowT.toFixed(0)}s`, bx, 40); }
    if (state === 'serve') { ctx.textAlign = 'center'; ctx.fillStyle = '#9aa3c7'; ctx.font = '600 15px system-ui'; ctx.fillText('Click or press Space to launch', W / 2, H / 2 + 60); }
    if (state === 'paused') { ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui'; ctx.fillText('PAUSED', W / 2, H / 2); }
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
