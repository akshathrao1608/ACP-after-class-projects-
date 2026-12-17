// Prism Break page: game loop, bricks, power-ups, heat, bosses, perks, drawing, input and the editor.
(() => {
  'use strict';
  const P = window.PrismLogic;
  const { FW, FH, BW, BH, PADDLE_Y, PADDLE_H, BALL_R } = P;
  const STORE = 'arcadeshelf.prismbreak.v1';
  const $ = id => document.getElementById(id);
  const sfx = n => { try { window.Sfx && Sfx.play(n); } catch (e) { /* optional */ } };
  let store = {};
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }
  store.reached = store.reached || 0; store.best = store.best || 0;
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* ignore */ } };
  const cv = $('field'), ctx = cv.getContext('2d');
  // the field stays FW x FH units; the backing store follows the on-screen size so a large field stays sharp
  function fitCanvas() {
    const k = Math.min(4, Math.max(1, (cv.clientWidth || FW) / FW * (window.devicePixelRatio || 1)));
    const w = Math.round(FW * k), h = Math.round(FH * k);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    ctx.setTransform(k, 0, 0, k, 0, 0);
  }
  fitCanvas();
  if (window.ResizeObserver) new ResizeObserver(fitCanvas).observe(cv); else window.addEventListener('resize', fitCanvas);

  // ---------- run state ----------
  let G = null;          // whole run
  let running = false, paused = false, last = 0, t = 0;
  const POWER_TIME = { wide: 14, laser: 10, pierce: 8, shrink: 10, haste: 8 };
  const DROPS = [['multi', 3], ['wide', 3], ['laser', 2], ['pierce', 2], ['net', 2], ['shrink', 1.5], ['haste', 1.5]];
  const DROP_LOOK = { multi: ['#6ec8ff', '3'], wide: ['#6df0b0', '↔'], laser: ['#ff6a3d', '⇡'], pierce: ['#ffd36e', '➤'], net: ['#b98cff', '▁'], shrink: ['#ff4d6d', '→←'], haste: ['#ff4d6d', '»'] };

  function newRun(startLevel = 0, custom = null) {
    G = { level: startLevel, lives: 3, score: 0, perks: [], custom, bankUsed: false };
    loadLevel();
  }
  const has = id => G.perks.includes(id);
  function loadLevel() {
    const def = G.custom || P.LEVELS[G.level];
    G.def = def;
    G.bricks = def.boss ? [] : P.parseLevel(def.rows);
    G.boss = def.boss ? makeBoss(def.boss) : null;
    G.balls = []; G.drops = []; G.lasers = []; G.shards = []; G.sparks = []; G.floats = [];
    G.power = {}; G.stall = 0; G.net = has('net'); G.heat = 0; G.hitsSincePaddle = 0; G.bankUsed = false;
    G.paddle = { x: FW / 2, w: 96, stun: 0, laserT: 0 };
    G.catchHeld = false; G.caught = null;
    serve();
    t = 0;
  }
  const world = () => G.custom ? 0 : Math.floor(G.level / 10);
  function baseSpeed() { return (G.custom ? 380 : 360 + world() * 26 + (G.level % 10) * 4) * (has('steady') ? 0.92 : 1); }
  function ballSpeed(b) {
    let s = baseSpeed() * P.heatSpeed(G.heat);
    if (G.power.haste > 0) s *= 1.3;
    if (b.boost > 0) s *= 1 + 0.6 * b.boost;
    return s;
  }
  function paddleW() { return 96 * (has('wide') ? 1.15 : 1) * (G.power.wide > 0 ? 1.5 : 1) * (G.power.shrink > 0 ? 0.6 : 1); }
  function serve() {
    const b = { x: G.paddle.x, y: PADDLE_Y - BALL_R - 1, vx: 0, vy: 0, r: BALL_R, boost: 0, power: 0, portalT: 0, trail: [] };
    G.balls = [b];
    G.caught = { ball: b, off: 0, aim: -0.25, charge: 0, serve: true };
  }

  // ---------- bosses ----------
  function makeBoss(d) {
    const boss = { ...d, max: d.hp, x: FW / 2 - d.w / 2, y: 110, phase: 1, shardT: 1.5, t: 0, flash: 0, target: FW / 2, wait: 0, shields: [], patternK: 0 };
    for (let k = 0; k < d.shields; k++) boss.shields.push({ a: (k / d.shields) * Math.PI * 2, hp: 2, respawn: 0, w: 30, h: 14, x: 0, y: 0 });
    return boss;
  }
  function bossUpdate(dt) {
    const b = G.boss; if (!b || b.hp <= 0) return;
    b.t += dt; b.flash = Math.max(0, b.flash - dt * 3);
    b.phase = b.hp <= b.max / 3 ? 3 : b.hp <= (2 * b.max) / 3 ? 2 : 1;
    const sp = 1 + (b.phase - 1) * 0.25, cx = FW / 2 - b.w / 2;
    if (b.move === 'sway') b.x = cx + Math.sin(b.t * 0.9 * sp) * 170;
    else if (b.move === 'figure8') { b.x = cx + Math.sin(b.t * b.speed * sp) * 170; b.y = 120 + Math.sin(b.t * b.speed * 2 * sp) * 45; }
    else if (b.move === 'orbit') { b.x = cx + Math.cos(b.t * b.speed * sp) * 150; b.y = 140 + Math.sin(b.t * b.speed * sp) * 60; }
    else if (b.move === 'dash') {
      if (b.wait > 0) b.wait -= dt;
      else { const d = b.target - (b.x + b.w / 2); const step = b.speed * sp * dt; if (Math.abs(d) <= step) { b.x = b.target - b.w / 2; b.wait = 1.1; b.target = 70 + Math.random() * (FW - 140); } else b.x += Math.sign(d) * step; }
    }
    // shields orbit the core and regrow 8 s after breaking
    b.shields.forEach((s, k) => {
      s.a += dt * (0.9 + 0.3 * b.phase);
      const R = Math.max(b.w, b.h) * 0.75 + 14;
      s.x = b.x + b.w / 2 + Math.cos(s.a) * R - s.w / 2; s.y = b.y + b.h / 2 + Math.sin(s.a) * R * 0.8 - s.h / 2;
      if (s.hp <= 0 && (s.respawn -= dt) <= 0) s.hp = 2;
    });
    // shard attacks
    b.shardT -= dt;
    if (b.shardT <= 0) {
      b.shardT = b.shardEvery * (b.phase === 1 ? 1 : b.phase === 2 ? 0.75 : 0.55);
      const pat = b.pattern === 'mixed' ? ['rain', 'aimed', 'spread'][b.patternK++ % 3] : b.pattern;
      const ox = b.x + b.w / 2, oy = b.y + b.h;
      const shoot = (vx, vy) => G.shards.push({ x: ox, y: oy, vx, vy, r: 6 });
      if (pat === 'rain') for (let k = 0; k < 2 + b.phase; k++) G.shards.push({ x: 30 + Math.random() * (FW - 60), y: oy, vx: 0, vy: 170 + b.phase * 30, r: 6 });
      else if (pat === 'aimed') { for (let k = 0; k < b.phase; k++) { const dx = G.paddle.x - ox + (k - (b.phase - 1) / 2) * 50, dy = PADDLE_Y - oy, m = Math.hypot(dx, dy); shoot(dx / m * 240, dy / m * 240); } }
      else for (let k = -2; k <= 2; k++) shoot(k * 55, 220 + b.phase * 15);
      sfx('shoot');
    }
  }

  // ---------- collisions ----------
  function solidsFor(ball) {
    const list = [
      { x: -100, y: -200, w: 100, h: FH + 400 }, { x: FW, y: -200, w: 100, h: FH + 400 }, { x: -100, y: -100, w: FW + 200, h: 100 },
    ];
    for (const br of G.bricks) if (br.hp > 0) list.push({ x: br.x + 1, y: br.y + 1, w: br.w - 2, h: br.h - 2, ignore: bl => br.hp <= 0 || (br.kind === 'P' && bl.portalT > 0), onHit: bl => hitBrick(br, bl) });
    const pw = paddleW();
    if (ball.vy > 0 || ball.y < PADDLE_Y) list.push({ x: G.paddle.x - pw / 2, y: PADDLE_Y, w: pw, h: PADDLE_H, onHit: (bl, h) => hitPaddle(bl, h) });
    if (G.net) list.push({ x: 0, y: FH - 14, w: FW, h: 6, onHit: () => { G.net = false; sfx('bounce'); spark(ball.x, FH - 12, '#b98cff', 14); return null; } });
    const b = G.boss;
    if (b && b.hp > 0) {
      list.push({ x: b.x, y: b.y, w: b.w, h: b.h, onHit: bl => hitBoss(bl) });
      for (const s of b.shields) if (s.hp > 0) list.push({ x: s.x, y: s.y, w: s.w, h: s.h, ignore: () => s.hp <= 0, onHit: () => { s.hp--; if (s.hp <= 0) { s.respawn = 8; spark(s.x + 15, s.y + 7, '#cfe', 10); } sfx('brick'); return null; } });
    }
    return list;
  }
  function hitPaddle(ball, h) {
    if (h.ny !== -1) return null;   // side of the paddle: plain bounce
    if (G.hitsSincePaddle === 0 && G.heat > 0) {
      if (has('heat') && !G.bankUsed) G.bankUsed = true;
      else { G.heat = 0; floatText(ball.x, PADDLE_Y - 20, 'Chain broken', '#8aa'); }
    }
    G.hitsSincePaddle = 0;
    if (G.catchHeld && !G.caught && G.paddle.stun <= 0) {
      G.caught = { ball, off: ball.x - G.paddle.x, aim: (ball.x - G.paddle.x) / paddleW() * 1.2, charge: 0, serve: false };
      ball.vx = 0; ball.vy = 0; ball.y = PADDLE_Y - BALL_R - 1;
      sfx('hold'); return 'teleported';
    }
    P.paddleBounce(ball, G.paddle.x, paddleW(), ballSpeed(ball));
    // anti-stall: after 5 paddle returns with no brick broken, nudge the angle so the ball can't loop forever
    if (++G.stall >= 5) { const a = Math.atan2(ball.vx, -ball.vy) + (Math.random() - 0.5) * 0.7, sp = Math.hypot(ball.vx, ball.vy); ball.vx = Math.sin(a) * sp; ball.vy = -Math.abs(Math.cos(a) * sp); P.enforceVertical(ball); }
    sfx('bounce');
    return 'teleported';   // velocity already set; skip the generic reflection
  }
  function hitBoss(ball) {
    const b = G.boss, dmg = 1 + (ball.power || 0);
    b.hp -= dmg; b.flash = 1; ball.power = 0;
    addScore(150 * dmg, b.x + b.w / 2, b.y);
    G.heat++; G.hitsSincePaddle++;
    sfx(b.hp <= 0 ? 'kill' : 'hit');
    spark(ball.x, ball.y, '#fff', 12);
    if (b.hp <= 0) { G.shards = []; for (let k = 0; k < 6; k++) spark(b.x + Math.random() * b.w, b.y + Math.random() * b.h, '#ffd36e', 20); }
    return null;
  }
  function hitBrick(br, ball) {
    if (br.kind === 'P') {
      const to = G.bricks[br.pair];
      if (!to) return null;
      // come out of the paired portal's centre with the same velocity; portals ignore the ball briefly
      ball.x = to.x + to.w / 2; ball.y = to.y + to.h / 2;
      ball.portalT = Math.max(0.12, 70 / (Math.hypot(ball.vx, ball.vy) || 400));
      sfx('move'); spark(ball.x, ball.y, '#c46bff', 10);
      return 'teleported';
    }
    if (br.kind === '#') { sfx('bounce'); return null; }
    const pierce = G.power.pierce > 0;
    const dmg = pierce ? br.hp : 1 + (ball.power || 0);
    ball.power = 0;
    damage(br, dmg);
    return pierce ? 'pass' : null;
  }
  function damage(br, dmg) {
    if (br.hp <= 0 || !P.breakable(br)) return;
    br.hp -= dmg;
    if (br.kind === 'R') br.healAt = t + 3;
    G.hitsSincePaddle++;
    if (br.hp > 0) { sfx('brick'); return; }
    G.heat++; G.stall = 0;
    addScore(P.KINDS[br.kind].pts, br.x + BW / 2, br.y);
    spark(br.x + BW / 2, br.y + BH / 2, brickColor(br.kind), 10);
    sfx('brick');
    if (Math.random() < 0.11 * (has('luck') ? 1.5 : 1)) dropFrom(br);
    if (br.kind === 'X') { sfx('kill'); spark(br.x + BW / 2, br.y + BH / 2, '#ff9a3d', 26); for (const o of P.blastArea(G.bricks, br)) damage(o, 99); }
  }
  function dropFrom(br) {
    let roll = Math.random() * DROPS.reduce((a, d) => a + d[1], 0);
    for (const [k, w] of DROPS) { if ((roll -= w) <= 0) { G.drops.push({ kind: k, x: br.x + BW / 2, y: br.y + BH / 2 }); return; } }
  }
  function applyDrop(k) {
    const mult = has('long') ? 1.4 : 1;
    if (k === 'multi') {
      const src = G.balls.find(b => !G.caught || G.caught.ball !== b) || G.balls[0];
      for (let n = 0; n < 2; n++) { const a = (n ? 0.5 : -0.5); const b = { ...src, trail: [], vx: Math.sin(a) * baseSpeed(), vy: -Math.cos(a) * baseSpeed(), boost: 0, power: 0, portalT: 0 }; if (G.caught && G.caught.ball === src) { b.y = PADDLE_Y - 30; } G.balls.push(b); }
    } else if (k === 'net') G.net = true;
    else { G.power[k] = POWER_TIME[k] * (k === 'shrink' || k === 'haste' ? 1 : mult); if (k === 'wide') G.power.shrink = 0; if (k === 'shrink') G.power.wide = 0; }
    sfx(k === 'shrink' || k === 'haste' ? 'bad' : 'power');
    floatText(G.paddle.x, PADDLE_Y - 24, { multi: 'Multiball', wide: 'Wide deflector', laser: 'Laser', pierce: 'Pierce', net: 'Safety net', shrink: 'Hazard: shrink', haste: 'Hazard: haste' }[k], DROP_LOOK[k][0]);
  }
  function addScore(pts, x, y) { const p = Math.round(pts * P.heatMult(G.heat)); G.score += p; floatText(x, y, `+${p}`, '#e8f4ff'); }
  function floatText(x, y, text, color) { G.floats.push({ x, y, text, color, t: 0 }); }
  function spark(x, y, color, n) { for (let k = 0; k < n; k++) { const a = Math.random() * 7, s = 60 + Math.random() * 180; G.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: .4 + Math.random() * .4, color }); } }

  // ---------- update ----------
  function update(dt) {
    t += dt;
    for (const k in G.power) if (G.power[k] > 0) G.power[k] = Math.max(0, G.power[k] - dt);
    const pd = G.paddle;
    pd.stun = Math.max(0, pd.stun - dt);
    // paddle input
    if (pd.stun <= 0 && !(G.caught && !G.caught.serve)) {
      if (keys.left || keys.right) pd.x += ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * 620 * dt;
      else if (pointerX !== null) pd.x += (pointerX - pd.x) * Math.min(1, dt * 30);
    }
    const pw = paddleW();
    pd.x = Math.max(pw / 2, Math.min(FW - pw / 2, pd.x));
    // a caught ball: aim and charge
    const c = G.caught;
    if (c) {
      if (!c.serve) { c.charge = Math.min(1, c.charge + dt / 1.2); if (keys.left) c.aim -= dt * 1.6; if (keys.right) c.aim += dt * 1.6; if (pointerX !== null && c.grabX !== undefined) c.aim = c.aim0 + (pointerX - c.grabX) / 140; }
      else { if (keys.left) c.aim -= dt * 1.6; if (keys.right) c.aim += dt * 1.6; }
      c.aim = Math.max(-1.05, Math.min(1.05, c.aim));
      c.ball.x = pd.x + c.off * (c.serve ? 0 : 1); c.ball.y = PADDLE_Y - BALL_R - 1;
    }
    // bricks: moving and healing (regrowing crystals stop healing once they are all that is left)
    G.onlyRegen = !G.bricks.some(o => o.hp > 0 && P.breakable(o) && o.kind !== 'R');
    for (const br of G.bricks) {
      if (br.hp <= 0) continue;
      if (br.kind === 'R' && br.hp < br.maxHp && t > br.healAt && !G.onlyRegen) { br.hp = br.maxHp; spark(br.x + BW / 2, br.y + BH / 2, '#3fd6b5', 6); }
      if (br.kind === 'M') {
        br.x += br.vx * dt;
        const blocked = br.x < 0 || br.x + BW > FW || G.bricks.some(o => o !== br && o.hp > 0 && o.y === br.y && o.x < br.x + BW && o.x + BW > br.x);
        if (blocked) { br.x -= br.vx * dt; br.vx = -br.vx; }
      }
    }
    if (G.boss) bossUpdate(dt);
    // balls
    for (const b of G.balls) {
      if (c && c.ball === b) continue;
      b.boost = Math.max(0, b.boost - dt / 1.5); b.portalT = Math.max(0, b.portalT - dt);
      P.setSpeed(b, ballSpeed(b));
      P.moveBall(b, dt, solidsFor(b));
      P.enforceVertical(b);
      b.trail.push([b.x, b.y]); if (b.trail.length > 8) b.trail.shift();
    }
    G.balls = G.balls.filter(b => b.y < FH + 30);
    if (!G.balls.length) return loseLife();
    // lasers
    if (G.power.laser > 0) {
      pd.laserT -= dt;
      if (pd.laserT <= 0) { pd.laserT = 0.35; G.lasers.push({ x: pd.x - pw / 2 + 8, y: PADDLE_Y }, { x: pd.x + pw / 2 - 8, y: PADDLE_Y }); sfx('shoot'); }
    }
    for (const l of G.lasers) {
      l.y -= 700 * dt;
      const br = G.bricks.find(o => o.hp > 0 && l.x > o.x && l.x < o.x + BW && l.y > o.y && l.y < o.y + BH);
      if (br) { l.dead = true; if (P.breakable(br)) damage(br, 1); }
      const bs = G.boss;
      if (bs && bs.hp > 0 && l.x > bs.x && l.x < bs.x + bs.w && l.y > bs.y && l.y < bs.y + bs.h) { l.dead = true; bs.hp -= 0.5; bs.flash = .6; addScore(40, l.x, l.y); }
    }
    G.lasers = G.lasers.filter(l => !l.dead && l.y > 0);
    // drops
    for (const d of G.drops) {
      d.y += 150 * dt;
      if (d.y > PADDLE_Y - 8 && d.y < PADDLE_Y + PADDLE_H + 8 && Math.abs(d.x - pd.x) < pw / 2 + 10) { d.dead = true; applyDrop(d.kind); }
    }
    G.drops = G.drops.filter(d => !d.dead && d.y < FH + 20);
    // boss shards
    for (const s of G.shards) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.y > PADDLE_Y - 4 && s.y < PADDLE_Y + PADDLE_H + 4 && Math.abs(s.x - pd.x) < pw / 2 + s.r) { s.dead = true; pd.stun = 0.7; G.heat = 0; sfx('hurt'); floatText(pd.x, PADDLE_Y - 20, 'Stunned', '#ff4d6d'); }
    }
    G.shards = G.shards.filter(s => !s.dead && s.y < FH + 10 && s.x > -10 && s.x < FW + 10);
    // particles
    for (const p of G.sparks) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; }
    G.sparks = G.sparks.filter(p => p.t < p.life);
    for (const f of G.floats) f.t += dt;
    G.floats = G.floats.filter(f => f.t < 1);
    // win?
    if (G.boss ? G.boss.hp <= 0 : !G.bricks.some(b => b.hp > 0 && P.breakable(b))) levelDone();
  }
  function release() {
    const c = G.caught; if (!c) return;
    const b = c.ball, a = c.serve ? c.aim : c.aim;
    const sp = baseSpeed();
    b.vx = Math.sin(a) * sp; b.vy = -Math.cos(a) * sp;
    if (!c.serve) { b.boost = c.charge; b.power = Math.round(c.charge * 2) * (has('catch') ? 2 : 1); if (c.charge > 0.5) { sfx('power'); spark(b.x, b.y, '#9fd8ff', 12); } }
    P.enforceVertical(b);
    G.caught = null; sfx('bounce');
  }
  function loseLife() {
    G.lives--; G.heat = 0; G.power = {}; G.drops = []; G.lasers = []; G.shards = [];
    sfx('lose');
    if (G.lives <= 0) return gameOver();
    floatText(FW / 2, FH / 2, `${G.lives} ${G.lives === 1 ? 'life' : 'lives'} left`, '#ff9ad5');
    serve();
  }

  // ---------- screens ----------
  function overlay(html) { const o = $('overlay'); o.innerHTML = html; o.hidden = false; running = false; }
  function hideOverlay() { $('overlay').hidden = true; running = true; last = performance.now(); }
  function titleScreen() {
    G = null;
    const worldsOpen = Math.floor(store.reached / 10);
    overlay(`<h2>Prism Break</h2><p>Four crystal worlds of ten levels. Each world ends with a boss, and after it you choose a permanent perk for the rest of the run.</p>
      <button class="btn primary" id="newBtn">New run</button>
      <div class="pb-worlds">${P.WORLDS.map((w, k) => `<button class="btn small" data-w="${k}" ${k <= worldsOpen ? '' : 'disabled'}>${k + 1}. ${w.name}</button>`).join('')}</div>
      <p class="help">Best score ${store.best}. Worlds you have reached can be started directly (with 3 lives and no perks).</p>`);
    $('newBtn').onclick = () => { newRun(0); levelIntro(); };
    for (const b of $('overlay').querySelectorAll('[data-w]')) b.onclick = () => { newRun(+b.dataset.w * 10); levelIntro(); };
  }
  function levelIntro() {
    const d = G.def, w = P.WORLDS[world()];
    overlay(`<p>${G.custom ? 'Custom level' : `${w.name} · level ${G.level % 10 + 1} of 10`}</p><h2>${esc(d.name)}</h2>${d.boss ? `<p>Boss: hit the core ${d.boss.hp} times. Its shards stun your deflector.</p>` : ''}<button class="btn primary" id="goBtn">Play</button>`);
    $('goBtn').onclick = () => { hideOverlay(); sfx('click'); };
  }
  function levelDone() {
    running = false; sfx('win');
    const bonus = G.lives * 250;
    G.score += bonus;
    if (G.custom) { overlay(`<h2>Level cleared!</h2><p>Score ${G.score}</p><button class="btn primary" id="againBtn">Play again</button><button class="btn" id="editBtn">Back to the editor</button>`); $('againBtn').onclick = () => { newRun(0, G.custom); levelIntro(); }; $('editBtn').onclick = () => showEditor(true); return; }
    store.reached = Math.max(store.reached, G.level + 1); persist();
    if (G.level === 39) return victory();
    const wasBoss = !!G.def.boss;
    G.level++;
    if (wasBoss) return perkPick();
    overlay(`<h2>Cleared</h2><p>Life bonus +${bonus} · score ${G.score}</p><button class="btn primary" id="nextBtn">Next level</button>`);
    $('nextBtn').onclick = () => { loadLevel(); levelIntro(); };
  }
  function perkPick() {
    const pool = P.PERKS.filter(p => p.id === 'life' || !G.perks.includes(p.id));
    const pick = pool.sort(() => Math.random() - 0.5).slice(0, 3);
    overlay(`<h2>World cleared!</h2><p>Choose a permanent perk for this run:</p><div class="pb-perks">${pick.map(p => `<button class="pb-perk" data-p="${p.id}"><b>${p.name}</b>${p.text}</button>`).join('')}</div>`);
    for (const b of $('overlay').querySelectorAll('.pb-perk')) b.onclick = () => { const id = b.dataset.p; if (id === 'life') G.lives++; else G.perks.push(id); sfx('power'); loadLevel(); levelIntro(); };
  }
  function gameOver() {
    running = false;
    const best = G.score > store.best; if (best) { store.best = G.score; persist(); }
    if (G.custom) { overlay(`<h2>Out of lives</h2><button class="btn primary" id="againBtn">Try again</button><button class="btn" id="editBtn">Back to the editor</button>`); $('againBtn').onclick = () => { newRun(0, G.custom); levelIntro(); }; $('editBtn').onclick = () => showEditor(true); return; }
    overlay(`<h2>Shattered</h2><p>Reached ${P.WORLDS[world()].name}, level ${G.level % 10 + 1}. Score <b>${G.score}</b>${best ? ' · new best!' : ''}</p><button class="btn primary" id="againBtn">Try again</button>`);
    $('againBtn').onclick = titleScreen;
  }
  function victory() {
    const best = G.score > store.best; if (best) { store.best = G.score; persist(); }
    overlay(`<h2>The Heart of Light is free</h2><p>All 40 levels cleared with ${G.lives} lives to spare. Score <b>${G.score}</b>${best ? ' · new best!' : ''}</p><button class="btn primary" id="againBtn">Play again</button>`);
    $('againBtn').onclick = titleScreen;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- drawing ----------
  const COLORS = { 1: '#6ec8ff', 2: '#b98cff', 3: '#6df0b0', 4: '#ffd36e', 5: '#ff9ad5', A: '#a7b2c7', X: '#ff6a3d', R: '#3fd6b5', M: '#49e0ff', P: '#c46bff', '#': '#3a3f52' };
  const brickColor = k => COLORS[k] || '#fff';
  function draw() {
    const c = ctx;
    const hue = G ? P.WORLDS[world()].hue : 220;
    const bg = c.createLinearGradient(0, 0, 0, FH);
    bg.addColorStop(0, `hsl(${hue}, 45%, 9%)`); bg.addColorStop(1, '#05060d');
    c.fillStyle = bg; c.fillRect(0, 0, FW, FH);
    c.strokeStyle = `hsla(${hue}, 60%, 60%, .06)`;
    for (let k = 0; k < 14; k++) { c.beginPath(); c.moveTo(k * 46 - 80, 0); c.lineTo(k * 46 + 160, FH); c.stroke(); }
    if (!G) return;
    for (const br of G.bricks) if (br.hp > 0) drawBrick(c, br);
    if (G.boss && G.boss.hp > 0) drawBoss(c, G.boss);
    // net
    if (G.net) { c.strokeStyle = '#b98cff'; c.lineWidth = 3; c.setLineDash([8, 6]); c.beginPath(); c.moveTo(0, FH - 11); c.lineTo(FW, FH - 11); c.stroke(); c.setLineDash([]); }
    // drops
    for (const d of G.drops) { const [col, g] = DROP_LOOK[d.kind]; c.fillStyle = col; roundRect(c, d.x - 16, d.y - 8, 32, 16, 8); c.fill(); c.fillStyle = '#0b0f22'; c.font = '800 11px system-ui'; c.textAlign = 'center'; c.fillText(g, d.x, d.y + 4); }
    // lasers and shards
    c.fillStyle = '#ff6a3d'; for (const l of G.lasers) c.fillRect(l.x - 1.5, l.y - 10, 3, 12);
    for (const s of G.shards) { c.save(); c.translate(s.x, s.y); c.rotate(t * 6); c.fillStyle = '#ff4d6d'; c.beginPath(); c.moveTo(0, -s.r * 1.4); c.lineTo(s.r, 0); c.lineTo(0, s.r * 1.4); c.lineTo(-s.r, 0); c.fill(); c.restore(); }
    // paddle
    const pd = G.paddle, pw = paddleW();
    c.save(); c.shadowColor = G.power.laser > 0 ? '#ff6a3d' : '#9fd8ff'; c.shadowBlur = 16;
    const pg = c.createLinearGradient(0, PADDLE_Y, 0, PADDLE_Y + PADDLE_H);
    pg.addColorStop(0, pd.stun > 0 ? '#ff9aa8' : '#e6f6ff'); pg.addColorStop(1, pd.stun > 0 ? '#a33a4f' : '#4a7fbf');
    c.fillStyle = pg; roundRect(c, pd.x - pw / 2, PADDLE_Y, pw, PADDLE_H, 6); c.fill(); c.restore();
    // catch: aim line and charge ring
    if (G.caught) {
      const b = G.caught.ball, a = G.caught.aim;
      c.strokeStyle = 'rgba(159,216,255,.7)'; c.setLineDash([4, 6]); c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x + Math.sin(a) * 120, b.y - Math.cos(a) * 120); c.stroke(); c.setLineDash([]);
      if (!G.caught.serve) { c.strokeStyle = '#9fd8ff'; c.lineWidth = 3; c.beginPath(); c.arc(b.x, b.y, 13, -Math.PI / 2, -Math.PI / 2 + G.caught.charge * Math.PI * 2); c.stroke(); c.lineWidth = 1; }
    }
    // balls
    for (const b of G.balls) {
      b.trail.forEach(([x, y], k) => { c.fillStyle = `rgba(190,230,255,${k / b.trail.length * .35})`; c.beginPath(); c.arc(x, y, b.r * (k / b.trail.length), 0, 7); c.fill(); });
      c.save(); c.shadowColor = G.power.pierce > 0 ? '#ffd36e' : b.power ? '#9fd8ff' : '#fff'; c.shadowBlur = 14 + b.boost * 14;
      c.fillStyle = G.power.pierce > 0 ? '#fff1c4' : '#ffffff'; c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill(); c.restore();
    }
    for (const p of G.sparks) { c.globalAlpha = 1 - p.t / p.life; c.fillStyle = p.color; c.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }
    c.globalAlpha = 1;
    c.textAlign = 'center'; c.font = '700 13px system-ui, sans-serif';
    for (const f of G.floats) { c.globalAlpha = 1 - f.t; c.fillStyle = f.color; c.fillText(f.text, f.x, f.y - f.t * 30); }
    c.globalAlpha = 1;
    hud(c);
    if (paused && running) { c.fillStyle = 'rgba(5,6,13,.7)'; c.fillRect(0, 0, FW, FH); c.fillStyle = '#bfe9ff'; c.font = '800 34px system-ui'; c.fillText('Paused', FW / 2, FH / 2); }
  }
  function hud(c) {
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, FW, 40);
    c.textAlign = 'left'; c.fillStyle = '#e6f0ff'; c.font = '700 15px system-ui';
    c.fillText(`${G.score}`, 12, 25);
    c.fillStyle = '#ff9ad5'; c.fillText('●'.repeat(Math.max(0, G.lives)), 110, 25);
    c.textAlign = 'center'; c.fillStyle = '#9fb0d0'; c.font = '600 12px system-ui';
    c.fillText(G.custom ? esc(G.def.name) : `${G.level + 1}. ${G.def.name}`, FW / 2, 25);
    // heat meter
    const h = Math.min(30, G.heat) / 30;
    c.fillStyle = '#1b2140'; c.fillRect(FW - 132, 14, 90, 12);
    const hg = c.createLinearGradient(FW - 132, 0, FW - 42, 0); hg.addColorStop(0, '#ffd36e'); hg.addColorStop(1, '#ff4d6d');
    c.fillStyle = hg; c.fillRect(FW - 132, 14, 90 * h, 12);
    c.fillStyle = '#ffd36e'; c.textAlign = 'left'; c.font = '700 12px system-ui'; c.fillText(`×${P.heatMult(G.heat).toFixed(1)}`, FW - 36, 25);
    // timers
    let x = 12;
    for (const k of ['wide', 'laser', 'pierce', 'shrink', 'haste']) if (G.power[k] > 0) { c.fillStyle = DROP_LOOK[k][0]; c.fillRect(x, 44, 40 * (G.power[k] / POWER_TIME[k]), 3); x += 46; }
    if (G.boss && G.boss.hp > 0) { const b = G.boss; c.fillStyle = '#2a1030'; c.fillRect(60, 50, FW - 120, 6); c.fillStyle = '#ff4d9d'; c.fillRect(60, 50, (FW - 120) * Math.max(0, b.hp) / b.max, 6); c.fillStyle = '#ffc6e0'; c.textAlign = 'center'; c.fillText(b.name || G.def.name, FW / 2, 70); }
  }
  function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function drawBrick(c, br) {
    const x = br.x + 2, y = br.y + 2, w = BW - 4, h = BH - 4, col = brickColor(br.kind);
    if (br.kind === 'P') {
      c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.ellipse(x + w / 2, y + h / 2, w / 2 - 2, h / 2 - 1, 0, 0, 7); c.stroke();
      c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(x + w / 2, y + h / 2, (w / 2 - 6) * (0.6 + 0.4 * Math.sin(t * 4 + br.id)), h / 2 - 4, 0, 0, 7); c.stroke(); c.lineWidth = 1;
      return;
    }
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, col); g.addColorStop(1, shade(col, -0.45));
    c.fillStyle = br.kind === '#' ? '#2d3142' : g;
    c.beginPath(); c.moveTo(x + 5, y); c.lineTo(x + w - 5, y); c.lineTo(x + w, y + h / 2); c.lineTo(x + w - 5, y + h); c.lineTo(x + 5, y + h); c.lineTo(x, y + h / 2); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(x + 5, y); c.lineTo(x + w / 2, y + h / 2); c.lineTo(x + w - 5, y); c.stroke();
    if (br.kind === '#') { c.strokeStyle = '#6b7190'; c.strokeRect(x + 3, y + 3, w - 6, h - 6); }
    if (br.kind === 'A') { c.fillStyle = '#20263a'; for (let k = 0; k < br.hp; k++) c.fillRect(x + w / 2 - 10 + k * 8, y + h / 2 - 2, 5, 4); }
    if (br.kind === '5' && br.hp === 1) { c.strokeStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.moveTo(x + 8, y + 2); c.lineTo(x + 18, y + h - 3); c.lineTo(x + 26, y + 4); c.stroke(); }
    if (br.kind === 'X') { c.fillStyle = '#fff3c4'; c.font = '900 11px system-ui'; c.textAlign = 'center'; c.fillText('✸', x + w / 2, y + h / 2 + 4); }
    if (br.kind === 'R') { c.strokeStyle = `rgba(255,255,255,${0.3 + 0.3 * Math.sin(t * 5)})`; c.strokeRect(x + 2, y + 2, w - 4, h - 4); if (br.hp < br.maxHp) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x, y, w * (1 - Math.max(0, br.healAt - t) / 3), 2); } }
    if (br.kind === 'M') { c.fillStyle = '#063040'; c.font = '900 10px system-ui'; c.textAlign = 'center'; c.fillText(br.vx > 0 ? '▶' : '◀', x + w / 2, y + h / 2 + 4); }
  }
  function drawBoss(c, b) {
    c.save(); c.shadowColor = '#ff4d9d'; c.shadowBlur = 24 + b.flash * 30;
    const g = c.createRadialGradient(b.x + b.w / 2, b.y + b.h / 2, 4, b.x + b.w / 2, b.y + b.h / 2, b.w * .7);
    g.addColorStop(0, b.flash > 0 ? '#ffffff' : '#ffe1f0'); g.addColorStop(.4, '#ff4d9d'); g.addColorStop(1, '#4a0f2e');
    c.fillStyle = g;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    c.beginPath();
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + b.t * 0.4, rx = b.w / 2 * (k % 2 ? .78 : 1), ry = b.h / 2 * (k % 2 ? .78 : 1); c.lineTo(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); }
    c.closePath(); c.fill(); c.restore();
    for (const s of b.shields) if (s.hp > 0) { c.fillStyle = s.hp === 2 ? '#cfe6ff' : '#7f93b8'; roundRect(c, s.x, s.y, s.w, s.h, 4); c.fill(); }
  }
  function shade(hex, f) { const n = parseInt(hex.slice(1), 16); const ch = s => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * (1 + f)))); return `rgb(${ch(16)},${ch(8)},${ch(0)})`; }

  // ---------- loop and input ----------
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
    if (running && !paused && G) update(dt);
    if (!$('playView').hidden) draw();
  }
  const keys = { left: false, right: false };
  let pointerX = null;
  function catchDown() { if (!G || !running) return; if (G.caught && G.caught.serve) { release(); return; } G.catchHeld = true; }
  function catchUp() { if (!G) return; G.catchHeld = false; if (G.caught && !G.caught.serve) release(); }
  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input, textarea')) return;
    if (e.key === 'ArrowLeft' || e.key === 'a') { keys.left = true; e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'd') { keys.right = true; e.preventDefault(); }
    else if (e.key === ' ') { if (!e.repeat) catchDown(); e.preventDefault(); }
    else if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && running) paused = !paused;
  });
  document.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = false;
    else if (e.key === 'ArrowRight' || e.key === 'd') keys.right = false;
    else if (e.key === ' ') catchUp();
  });
  const toField = e => { const r = cv.getBoundingClientRect(); return (e.clientX - r.left) * FW / r.width; };
  cv.addEventListener('pointermove', e => { pointerX = toField(e); });
  cv.addEventListener('pointerdown', e => {
    pointerX = toField(e); cv.setPointerCapture(e.pointerId);
    catchDown();
    if (G && G.caught && !G.caught.serve) { G.caught.grabX = pointerX; G.caught.aim0 = G.caught.aim; }
  });
  cv.addEventListener('pointerup', () => { catchUp(); });
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') pointerX = null; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) paused = true; });

  // ---------- editor ----------
  const NAMES = { '.': 'Empty', 1: 'Blue', 2: 'Violet', 3: 'Green', 4: 'Gold', 5: 'Thick (2)', A: 'Armour (3)', X: 'Explosive', R: 'Regrows', M: 'Moving', P: 'Portal', '#': 'Solid' };
  let edRows = Array.from({ length: P.ROWS }, () => '.'.repeat(P.COLS)), brush = '1';
  function buildEditor() {
    $('palette').innerHTML = P.PALETTE.map(k => `<button data-k="${k}" class="k-${k === '#' ? 'H' : k} ${k === brush ? 'on' : ''}">${NAMES[k]}</button>`).join('');
    for (const b of $('palette').querySelectorAll('button')) b.onclick = () => { brush = b.dataset.k; buildEditor(); };
    const grid = $('grid');
    grid.innerHTML = '';
    edRows.forEach((row, r) => [...row].forEach((ch, c) => { const d = document.createElement('div'); d.dataset.r = r; d.dataset.c = c; d.className = ch === '.' ? '' : `k-${ch === '#' ? 'H' : ch}`; d.textContent = ch === '.' ? '' : ch; grid.append(d); }));
  }
  let painting = false;
  function paint(e) {
    const d = e.target.closest('#grid div'); if (!d) return;
    const r = +d.dataset.r, c = +d.dataset.c;
    edRows[r] = edRows[r].slice(0, c) + brush + edRows[r].slice(c + 1);
    d.className = brush === '.' ? '' : `k-${brush === '#' ? 'H' : brush}`; d.textContent = brush === '.' ? '' : brush;
  }
  $('grid').addEventListener('pointerdown', e => { painting = true; paint(e); });
  $('grid').addEventListener('pointerover', e => { if (painting) paint(e); });
  addEventListener('pointerup', () => { painting = false; });
  const codeNow = () => P.encodeLevel(edRows, $('lvName').value || 'Custom');
  $('copyBtn').onclick = () => { const c = codeNow(); $('code').value = c; copy(c); };
  $('linkBtn').onclick = () => copy(`${location.origin}${location.pathname}#level=${codeNow()}`);
  $('loadBtn').onclick = () => { try { const lv = P.decodeLevel($('code').value); edRows = lv.rows; $('lvName').value = lv.name; buildEditor(); toast('Level loaded'); } catch (err) { toast(err.message); } };
  $('clearBtn').onclick = () => { edRows = edRows.map(() => '.'.repeat(P.COLS)); buildEditor(); };
  $('testBtn').onclick = () => {
    try { const lv = P.decodeLevel(codeNow()); showPlay(); newRun(0, lv); levelIntro(); }
    catch (err) { toast(err.message); }
  };
  function showEditor(keep) { $('playView').hidden = true; $('editView').hidden = false; running = false; if (!keep) buildEditor(); else buildEditor(); }
  function showPlay() { $('playView').hidden = false; $('editView').hidden = true; }
  $('editTab').onclick = () => showEditor();
  $('playTab').onclick = () => { showPlay(); if (!G || !running) titleScreen(); };
  let toastT = 0;
  function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800); }
  function copy(text) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied'), () => { $('code').value = text; toast('Select the code and copy it'); }); }

  // ---------- start ----------
  const m = location.hash.match(/level=(PB1-[A-Za-z0-9_-]+)/);
  if (m) { try { const lv = P.decodeLevel(m[1]); newRun(0, lv); levelIntro(); } catch (err) { titleScreen(); toast(err.message); } }
  else titleScreen();
  requestAnimationFrame(n => { last = n; frame(n); });
  window.__prism = { get G() { return G; }, P, update: dt => update(dt), release, newRun, levelIntro, hideOverlay, get running() { return running; } };
})();
