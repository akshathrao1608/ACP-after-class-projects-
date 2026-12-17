// Stackyard page: players, bot, cargo events, drawing, input and menus. Rules live in logic.js.
(() => {
  'use strict';
  const S = window.StackyardLogic, PUZZLES = window.STACKYARD_PUZZLES || [];
  const { W, H } = S;
  const STORE = 'arcadeshelf.stackyard.v1';
  const $ = id => document.getElementById(id);
  const sfx = n => { try { window.Sfx && Sfx.play(n); } catch (e) { /* optional */ } };
  let store = {};
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }
  store.best = store.best || {}; store.puzzles = store.puzzles || {}; store.versus = store.versus || { w: 0, l: 0 };
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* ignore */ } };

  // ---------- a player's dock ----------
  class Player {
    constructor(o) {
      this.seed = o.seed; this.bag = S.makeBag(o.seed); this.r = S.rng(o.seed ^ 0x9e3779b9);
      this.board = o.board ? o.board.map(r => r.slice()) : S.emptyBoard();
      this.list = o.pieces ? o.pieces.slice() : null;   // puzzle: a fixed list of pieces
      this.queue = []; this.hold = null; this.canHold = true;
      this.level = 1; this.clears = 0; this.rows = 0; this.score = 0; this.bestChain = 0; this.maxChain = 0; this.pieces = 0;
      this.grav = 0; this.lockT = 0; this.resets = 0; this.lowest = -99; this.soft = false;
      this.over = false; this.junkIn = 0; this.junkOut = 0; this.crateNext = false; this.wind = 0;
      this.flashes = []; this.floats = []; this.events = [];
      this.fill(); this.spawn();
    }
    item() { if (this.list) return this.list.length ? this.list.shift() : null; if (this.crateNext) { this.crateNext = false; return { name: 'CRATE', color: S.CRATE }; } return this.bag.next(); }
    fill() { while (this.queue.length < 3) { const it = this.item(); if (!it) break; this.queue.push(it); } }
    spawn(from) {
      const it = from || this.queue.shift();
      this.fill();
      if (!it) { this.cur = null; this.out = true; return; }
      this.cur = S.spawn(this.board, it); this.grav = 0; this.lockT = 0; this.resets = 0; this.lowest = this.cur.y;
      if (!S.fits(this.board, this.cur)) { this.over = true; this.events.push('topout'); }
    }
    resting() { return this.cur && !S.fits(this.board, { ...this.cur, y: this.cur.y + 1 }); }
    afterMove() {
      if (this.resting() && this.resets < S.LOCK_RESETS) { this.lockT = 0; this.resets++; }
    }
    move(dx) {
      if (!this.cur || this.over) return false;
      const q = { ...this.cur, x: this.cur.x + dx };
      if (!S.fits(this.board, q)) return false;
      this.cur = q; this.afterMove(); return true;
    }
    turn(dir) {
      if (!this.cur || this.over) return false;
      const q = S.rotate(this.board, this.cur, dir);
      if (!q) return false;
      this.cur = q; this.afterMove(); return true;
    }
    hardDrop() {
      if (!this.cur || this.over) return;
      const y = S.dropY(this.board, this.cur);
      this.score += (y - this.cur.y) * 2;
      this.cur = { ...this.cur, y }; this.lock(); this.events.push('hard');
    }
    holdPiece() {
      if (!this.cur || !this.canHold || this.over || this.cur.name === 'CRATE') return false;
      const now = { name: this.cur.name, color: this.cur.color };
      if (this.hold) { const h = this.hold; this.hold = now; this.spawn(h); } else { this.hold = now; this.spawn(); }
      this.canHold = false; return true;
    }
    update(dt, gravityOverride) {
      if (!this.cur || this.over) return;
      let g = gravityOverride || S.gravity(this.level);
      if (this.cur.name === 'CRATE') g /= 4;          // heavy crates drop fast
      if (this.soft) g = Math.min(g, 0.035);
      this.grav += dt;
      while (this.grav >= g) {
        this.grav -= g;
        if (S.fits(this.board, { ...this.cur, y: this.cur.y + 1 })) {
          this.cur = { ...this.cur, y: this.cur.y + 1 };
          if (this.soft) this.score += 1;
          if (this.cur.y > this.lowest) { this.lowest = this.cur.y; this.resets = 0; }
        } else { this.grav = 0; break; }
      }
      if (this.resting()) { this.lockT += dt; if (this.lockT >= S.LOCK_DELAY) this.lock(); }
      else this.lockT = 0;
    }
    lock() {
      const p = this.cur;
      if (!S.place(this.board, p)) { this.over = true; this.events.push('topout'); return; }
      this.pieces++;
      const before = S.clone(this.board);
      const res = S.resolve(this.board);
      const n = res.steps.reduce((a, s) => a + s.rows + s.groups, 0);
      if (res.steps.length) {
        this.score += res.points * this.level;
        this.clears += n; this.rows += res.steps.reduce((a, s) => a + s.rows, 0);
        this.maxChain = Math.max(this.maxChain, res.steps.length); this.bestChain = this.maxChain;
        res.steps.forEach((st, k) => this.flashes.push({ cells: st.cleared, t: -k * 0.12, before: k === 0 ? before : null }));
        if (res.steps.length > 1) this.floats.push({ text: `Chain ×${res.steps.length}`, t: 0 });
        else if (res.steps[0].groups) this.floats.push({ text: 'Cargo match!', t: 0 });
        this.level = 1 + Math.floor(this.clears / 10);
        let send = S.junkFor(res);
        const cancel = Math.min(send, this.junkIn); this.junkIn -= cancel; send -= cancel;
        this.junkOut += send;
        this.events.push(res.steps.length > 1 ? 'chain' : 'clear');
      } else {
        this.events.push('lock');
        if (this.junkIn > 0) { const n2 = Math.min(this.junkIn, 6); this.junkIn -= n2; if (!S.addJunk(this.board, n2, this.r)) { this.over = true; this.events.push('topout'); return; } this.events.push('junk'); }
      }
      this.lastRes = res;
      this.canHold = true;
      this.spawn();
    }
  }

  // ---------- game state ----------
  let mode = null, me = null, bot = null, botCtl = null, running = false, paused = false, puzzleIndex = 0;
  let t = 0, eventClock = 0, eventIdx = 0, active = null, last = 0;
  const EVENTS = [
    { id: 'fog', name: 'Fog', text: 'The lower dock is hidden for 12 s.', dur: 12 },
    { id: 'wind', name: 'Crosswind', text: 'Pieces drift sideways for 15 s.', dur: 15 },
    { id: 'crate', name: 'Heavy crate', text: 'A 2×2 crate drops fast. It matches no colour: clear it with a row.', dur: 4 },
  ];

  function menu() {
    running = false; mode = null;
    $('botWrap').hidden = true;
    const ov = $('overlay'); ov.hidden = false;
    ov.innerHTML = `<h2>Stackyard</h2><p>Pack the dock. Rows and 8+ matching cargo clear; chains multiply.</p>
      <button class="btn primary" data-m="marathon">Marathon</button><p>Endless. Speed rises every 10 clears. Best ${store.best.marathon || 0}</p>
      <button class="btn" data-m="ultra">3-minute score</button><p>Best ${store.best.ultra || 0}</p>
      <button class="btn" data-m="puzzles">Puzzle stages</button><p>${Object.keys(store.puzzles).length}/40 solved</p>
      <button class="btn" data-m="versus">Versus bot</button><p>Clears send junk rows. Won ${store.versus.w}, lost ${store.versus.l}</p>
      <p class="help">Cargo events every 90 s: fog, crosswind, heavy crate.</p>`;
    for (const b of ov.querySelectorAll('[data-m]')) b.onclick = () => { sfx('click'); const m = b.dataset.m; if (m === 'puzzles') stageMenu(); else if (m === 'versus') versusMenu(); else start(m); };
    drawAll();
  }
  function stageMenu() {
    const ov = $('overlay'); ov.hidden = false;
    const open = i => i === 0 || store.puzzles[i - 1] || store.puzzles[i];
    ov.innerHTML = `<h2>Puzzle stages</h2><p>Each stage gives a dock and a fixed set of pieces. Hold is allowed.</p>
      <div class="sy-stages">${PUZZLES.map((p, i) => `<button data-s="${i}" class="${store.puzzles[i] ? 'done' : ''}" ${open(i) ? '' : 'disabled'} title="${goalText(p)}">${i + 1}</button>`).join('')}</div>
      <button class="btn" id="backBtn">Back</button>`;
    for (const b of ov.querySelectorAll('[data-s]')) b.onclick = () => { puzzleIndex = +b.dataset.s; start('puzzle'); };
    $('backBtn').onclick = menu;
  }
  function versusMenu() {
    const ov = $('overlay'); ov.hidden = false;
    ov.innerHTML = `<h2>Versus bot</h2><p>Clearing more than one row, chaining, or matching cargo sends junk rows to the other dock. Junk waiting for you is cancelled by your own clears. Last dock standing wins.</p>
      <div class="sy-diff"><button class="btn" data-d="0">Easy</button><button class="btn primary" data-d="1">Normal</button><button class="btn" data-d="2">Hard</button></div>
      <button class="btn" id="backBtn">Back</button>`;
    for (const b of ov.querySelectorAll('[data-d]')) b.onclick = () => start('versus', +b.dataset.d);
    $('backBtn').onclick = menu;
  }
  const goalText = p => p.goal === 'rows' ? `Clear ${p.target} row${p.target > 1 ? 's' : ''}` : p.goal === 'chain' ? `Set off a ${p.target}-step chain` : 'Clear every cargo cell (junk may stay)';

  function start(m, diff = 1) {
    mode = m; t = 0; eventClock = 0; eventIdx = 0; active = null; paused = false;
    const seed = Math.floor(Math.random() * 1e9);
    if (m === 'puzzle') {
      const P = PUZZLES[puzzleIndex];
      me = new Player({ seed, board: P.board.map(r => [...r].map(Number)), pieces: P.pieces.map(([name, color]) => ({ name, color })) });
    } else me = new Player({ seed });
    bot = null; botCtl = null; $('botWrap').hidden = m !== 'versus';
    if (m === 'versus') {
      bot = new Player({ seed: seed + 1 });
      botCtl = { aps: [2.5, 5, 10][diff], noise: [1.2, 0.45, 0.05][diff], t: 0, target: null, diff };
      $('botLabel').textContent = `Bot · ${['Easy', 'Normal', 'Hard'][diff]}`;
    }
    $('event').hidden = true;
    const ov = $('overlay');
    if (m === 'puzzle') {
      const P = PUZZLES[puzzleIndex];
      ov.hidden = false;
      ov.innerHTML = `<h2>Stage ${puzzleIndex + 1}</h2><p><b>${goalText(P)}</b> using ${P.pieces.length} pieces.</p><button class="btn primary" id="goBtn">Start</button>`;
      $('goBtn').onclick = () => { ov.hidden = true; running = true; };
    } else { ov.hidden = true; running = true; }
    last = performance.now();
    drawAll();
  }
  function finish(won) {
    running = false;
    const ov = $('overlay'); ov.hidden = false;
    let html = '';
    if (mode === 'marathon' || mode === 'ultra') {
      const best = me.score > (store.best[mode] || 0);
      if (best) { store.best[mode] = me.score; persist(); }
      html = `<h2>${mode === 'ultra' ? 'Time!' : 'Dock full'}</h2><p>Score <b>${me.score}</b>${best ? ' · new best!' : ` · best ${store.best[mode]}`}</p><p>${me.clears} clears · level ${me.level} · best chain ×${me.bestChain || 1}</p>`;
      sfx(best ? 'win' : 'lose');
    } else if (mode === 'puzzle') {
      if (won) { store.puzzles[puzzleIndex] = true; persist(); sfx('win'); }
      else sfx('lose');
      html = `<h2>${won ? 'Stage cleared!' : 'Not this time'}</h2><p>${goalText(PUZZLES[puzzleIndex])}</p>`;
      if (won && puzzleIndex < 39) html += `<button class="btn primary" id="nextBtn">Next stage</button>`;
    } else {
      if (won) store.versus.w++; else store.versus.l++;
      persist(); sfx(won ? 'win' : 'lose');
      html = `<h2>${won ? 'You win!' : 'The bot wins'}</h2><p>You ${me.score} · bot ${bot.score}</p>`;
    }
    html += `<button class="btn ${mode === 'puzzle' && won && puzzleIndex < 39 ? '' : 'primary'}" id="againBtn">${mode === 'puzzle' ? 'Retry' : 'Again'}</button><button class="btn" id="menuBtn">Menu</button>`;
    ov.innerHTML = html;
    if ($('nextBtn')) $('nextBtn').onclick = () => { puzzleIndex++; start('puzzle'); };
    $('againBtn').onclick = () => start(mode, botCtl ? botCtl.diff : 1);
    $('menuBtn').onclick = mode === 'puzzle' ? stageMenu : menu;
  }
  function puzzleState() {
    const P = PUZZLES[puzzleIndex];
    const colorLeft = me.board.flat().filter(v => v >= 1 && v <= 4).length;
    const got = P.goal === 'rows' ? me.rows : P.goal === 'chain' ? me.maxChain : colorLeft === 0 ? 1 : 0;
    return { P, got, done: got >= P.target, colorLeft };
  }

  // ---------- cargo events ----------
  function cargoEvents(dt) {
    if (mode === 'puzzle') return;
    eventClock += dt;
    if (!active && eventClock >= 90) {
      eventClock = 0;
      const ev = EVENTS[eventIdx++ % EVENTS.length];
      active = { ...ev, left: ev.dur, windDir: Math.random() < .5 ? -1 : 1, windT: 0 };
      if (ev.id === 'crate') { me.crateNext = true; if (bot) bot.crateNext = true; }
      sfx('bad');
    }
    const box = $('event');
    if (active) {
      active.left -= dt;
      if (active.id === 'wind') {
        active.windT += dt;
        if (active.windT >= 0.7) { active.windT = 0; me.move(active.windDir); if (bot) bot.move(active.windDir); }
      }
      box.hidden = false;
      box.innerHTML = `<b>${active.name}</b>${active.text}${active.id === 'wind' ? ` Blowing ${active.windDir < 0 ? '←' : '→'}.` : ''} ${Math.max(0, Math.ceil(active.left))} s`;
      if (active.left <= 0) { active = null; box.hidden = true; }
    } else if (90 - eventClock <= 10) { box.hidden = false; box.innerHTML = `<b>Cargo event</b>in ${Math.ceil(90 - eventClock)} s`; }
    else box.hidden = true;
  }

  // ---------- bot ----------
  function botStep(dt) {
    if (!bot || bot.over || !bot.cur) return;
    const c = botCtl;
    if (!c.target || c.piece !== bot.cur) {
      if (c.piece !== bot.cur && c.target && c.targetFor === bot.pieces) { /* same piece after a wind push */ }
      if (c.targetFor !== bot.pieces) { c.target = S.bestMove(bot.board, bot.cur, bot.r, c.noise); c.targetFor = bot.pieces; }
      c.piece = bot.cur;
    }
    c.t += dt;
    const every = 1 / c.aps;
    while (c.t >= every && bot.cur && c.target) {
      c.t -= every;
      const p = bot.cur, tg = c.target;
      if (p.rot !== tg.rot) { if (!bot.turn(1)) { bot.hardDrop(); break; } }
      else {
        const px = Math.min(...S.cellsOf(p).map(q => q[0])), tx = Math.min(...S.cellsOf({ ...tg, y: 0 }).map(q => q[0]));
        if (px < tx) { if (!bot.move(1)) { bot.hardDrop(); break; } }
        else if (px > tx) { if (!bot.move(-1)) { bot.hardDrop(); break; } }
        else { bot.hardDrop(); break; }
      }
      c.piece = bot.cur;
    }
    if (!c.target) bot.hardDrop();
  }

  // ---------- loop ----------
  const held = { left: 0, right: 0 };
  let dasDir = 0, dasT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    update(dt);
    drawAll(dt);
  }
  function update(dt) {
    if (running && !paused && me) {
      t += dt;
      // auto-repeat for held left/right: 150 ms delay, then every 40 ms
      if (dasDir) { dasT += dt; while (dasT >= 0.19) { dasT -= 0.04; if (me.move(dasDir)) sfx('move'); } }
      cargoEvents(dt);
      me.update(dt, mode === 'puzzle' ? 1.2 : 0);
      if (bot) { botStep(dt); bot.update(dt); }
      if (bot) {
        if (me.junkOut) { bot.junkIn += me.junkOut; me.junkOut = 0; }
        if (bot.junkOut) { me.junkIn += bot.junkOut; bot.junkOut = 0; }
      }
      sounds(me); if (bot) bot.events.length = 0;
      if (mode === 'ultra' && t >= 180) finish(true);
      else if (mode === 'puzzle') {
        const ps = puzzleState();
        if (ps.done) finish(true);
        else if (me.over || me.out) finish(false);
      } else if (mode === 'versus' && (me.over || bot.over)) finish(!me.over);
      else if (me.over) finish(false);
    }
  }
  function sounds(p) {
    for (const e of p.events.splice(0)) sfx({ lock: 'lock', hard: 'harddrop', clear: 'clear', chain: 'quad', junk: 'hurt', topout: 'lose' }[e] || 'tick');
  }

  // ---------- drawing ----------
  const COL = { 1: '#e4573d', 2: '#2f8fe0', 3: '#47b26b', 4: '#f0b429' };
  const MARK = { 1: 'circle', 2: 'tri', 3: 'square', 4: 'diamond' };
  function cellPaint(c, x, y, s, v, alpha = 1) {
    c.globalAlpha = alpha;
    if (v >= 1 && v <= 4) {
      c.fillStyle = COL[v]; c.fillRect(x + 1, y + 1, s - 2, s - 2);
      c.fillStyle = 'rgba(0,0,0,.18)';
      for (let k = 1; k < 4; k++) c.fillRect(x + k * s / 4, y + 2, Math.max(1, s * .05), s - 4);   // corrugated sides
      c.fillStyle = 'rgba(255,255,255,.85)';
      const m = s / 2, r = s * .17, cx = x + m, cy = y + m;
      c.beginPath();
      if (MARK[v] === 'circle') c.arc(cx, cy, r, 0, 7);
      else if (MARK[v] === 'tri') { c.moveTo(cx, cy - r * 1.1); c.lineTo(cx + r, cy + r * .8); c.lineTo(cx - r, cy + r * .8); }
      else if (MARK[v] === 'square') c.rect(cx - r * .85, cy - r * .85, r * 1.7, r * 1.7);
      else { c.moveTo(cx, cy - r * 1.2); c.lineTo(cx + r, cy); c.lineTo(cx, cy + r * 1.2); c.lineTo(cx - r, cy); }
      c.fill();
    } else if (v === S.CRATE) {
      c.fillStyle = '#8a5a2b'; c.fillRect(x + 1, y + 1, s - 2, s - 2);
      c.strokeStyle = '#5a3816'; c.lineWidth = Math.max(1, s * .08); c.strokeRect(x + 3, y + 3, s - 6, s - 6);
      c.beginPath(); c.moveTo(x + 3, y + 3); c.lineTo(x + s - 3, y + s - 3); c.moveTo(x + s - 3, y + 3); c.lineTo(x + 3, y + s - 3); c.stroke();
    } else if (v === S.JUNK) {
      c.fillStyle = '#56606b'; c.fillRect(x + 1, y + 1, s - 2, s - 2);
      c.fillStyle = '#3a424b'; c.fillRect(x + s * .2, y + s * .2, s * .12, s * .12); c.fillRect(x + s * .68, y + s * .68, s * .12, s * .12);
    }
    c.globalAlpha = 1;
  }
  function drawBoard(cv, p, isMe, dt) {
    const c = cv.getContext('2d'), s = cv.width / W;
    c.fillStyle = '#0d2236'; c.fillRect(0, 0, cv.width, cv.height);
    c.strokeStyle = 'rgba(138,161,181,.08)'; c.lineWidth = 1;
    for (let x = 1; x < W; x++) { c.beginPath(); c.moveTo(x * s, 0); c.lineTo(x * s, cv.height); c.stroke(); }
    for (let y = 1; y < H; y++) { c.beginPath(); c.moveTo(0, y * s); c.lineTo(cv.width, y * s); c.stroke(); }
    if (!p) return;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (p.board[y][x]) cellPaint(c, x * s, y * s, s, p.board[y][x]);
    // clear flashes
    for (const f of p.flashes) {
      f.t += dt || 0;
      if (f.t < 0) continue;
      const a = Math.max(0, 1 - f.t / 0.35);
      c.fillStyle = `rgba(255,255,255,${a * .85})`;
      for (const k of f.cells) c.fillRect((k % W) * s, Math.floor(k / W) * s, s, s);
    }
    p.flashes = p.flashes.filter(f => f.t < 0.35);
    if (p.cur && !p.over) {
      const gy = S.dropY(p.board, p.cur);
      c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 2;
      for (const [x, y] of S.cellsOf({ ...p.cur, y: gy })) if (y >= 0) c.strokeRect(x * s + 2, y * s + 2, s - 4, s - 4);
      const flashLock = p.resting() ? 0.55 + 0.45 * Math.cos(p.lockT * 18) : 1;
      for (const [x, y] of S.cellsOf(p.cur)) if (y >= 0) cellPaint(c, x * s, y * s, s, p.cur.color, flashLock);
    }
    if (isMe && active && active.id === 'fog') {
      const g = c.createLinearGradient(0, cv.height * .38, 0, cv.height * .5);
      g.addColorStop(0, 'rgba(190,205,220,0)'); g.addColorStop(1, 'rgba(190,205,220,.96)');
      c.fillStyle = g; c.fillRect(0, cv.height * .38, cv.width, cv.height * .62);
    }
    if (p.junkIn > 0) { c.fillStyle = '#ff5a5a'; c.fillRect(0, cv.height - Math.min(H, p.junkIn) * s, 4, Math.min(H, p.junkIn) * s); }
    c.textAlign = 'center'; c.font = `800 ${Math.round(s * .9)}px system-ui, sans-serif`;
    for (const f of p.floats) { f.t += dt || 0; c.globalAlpha = Math.max(0, 1 - f.t / 1.2); c.fillStyle = '#ffe7a3'; c.fillText(f.text, cv.width / 2, cv.height * .4 - f.t * 40); }
    c.globalAlpha = 1; p.floats = p.floats.filter(f => f.t < 1.2);
    if (paused && isMe && running) { c.fillStyle = 'rgba(6,18,30,.8)'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#ffe7a3'; c.fillText('Paused', cv.width / 2, cv.height / 2); }
  }
  function drawMini(cv, items) {
    const c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height);
    const s = 16, slot = cv.height / Math.max(1, items.length === 1 ? 1 : 3);
    items.forEach((it, k) => {
      if (!it) return;
      const cells = S.rotations(it.name)[0], w = Math.max(...cells.map(q => q[0])) + 1, h = Math.max(...cells.map(q => q[1])) + 1;
      const ox = (cv.width - w * s) / 2, oy = k * slot + (slot - h * s) / 2;
      for (const [x, y] of cells) cellPaint(c, ox + x * s, oy + y * s, s, it.name === 'CRATE' ? S.CRATE : it.color, items.disabled ? .4 : 1);
    });
  }
  function drawAll(dt = 0) {
    drawBoard($('board'), me, true, dt);
    if (bot) drawBoard($('botBoard'), bot, false, dt);
    const holdItems = [me && me.hold]; holdItems.disabled = me && !me.canHold;
    drawMini($('hold'), holdItems);
    drawMini($('next'), me ? me.queue.slice(0, 3) : []);
    if (!me) { $('stats').innerHTML = ''; return; }
    let rows = [['Score', me.score], ['Level', me.level], ['Clears', me.clears], ['Best chain', `×${me.bestChain || 0}`]];
    if (mode === 'ultra') rows.unshift(['Time', `${Math.max(0, Math.ceil(180 - t))} s`]);
    if (mode === 'puzzle') { const ps = puzzleState(); rows = [['Stage', puzzleIndex + 1], ['Goal', goalText(ps.P)], ['Progress', ps.P.goal === 'clear' ? `${ps.colorLeft} cargo left` : `${ps.got}/${ps.P.target}`], ['Pieces left', me.queue.length + (me.cur ? 1 : 0)]]; }
    if (mode === 'versus') rows.push(['Junk waiting', me.junkIn]);
    const html = rows.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
    if ($('stats').innerHTML !== html) $('stats').innerHTML = html;
  }

  // ---------- input ----------
  function act(a) {
    if (!running || paused || !me) return;
    if (a === 'left' || a === 'right') { if (me.move(a === 'left' ? -1 : 1)) sfx('move'); }
    else if (a === 'cw' || a === 'ccw') { if (me.turn(a === 'cw' ? 1 : -1)) sfx('rotate'); }
    else if (a === 'hard') me.hardDrop();
    else if (a === 'hold') { if (me.holdPiece()) sfx('hold'); }
  }
  const KEYMAP = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'cw', x: 'cw', X: 'cw', z: 'ccw', Z: 'ccw', ' ': 'hard', c: 'hold', C: 'hold', Shift: 'hold' };
  document.addEventListener('keydown', e => {
    if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (running) paused = !paused; return; }
    if (e.key === 'ArrowDown') { if (me) me.soft = true; e.preventDefault(); return; }
    const a = KEYMAP[e.key]; if (!a) return;
    e.preventDefault();
    if (e.repeat) return;
    act(a);
    if (a === 'left' || a === 'right') { dasDir = a === 'left' ? -1 : 1; dasT = 0; held[a] = 1; }
  });
  document.addEventListener('keyup', e => {
    if (e.key === 'ArrowDown' && me) me.soft = false;
    const a = KEYMAP[e.key];
    if (a === 'left' || a === 'right') { held[a] = 0; dasDir = held.left ? -1 : held.right ? 1 : 0; dasT = 0; }
  });
  for (const b of document.querySelectorAll('.sy-touch button')) {
    const a = b.dataset.a;
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (a === 'soft') { if (me) me.soft = true; return; } act(a); if (a === 'left' || a === 'right') { dasDir = a === 'left' ? -1 : 1; dasT = 0; } });
    const up = () => { if (a === 'soft' && me) me.soft = false; if (a === 'left' || a === 'right') dasDir = 0; };
    b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) paused = true; });

  menu();
  requestAnimationFrame(n => { last = n; frame(n); });
  window.__stackyard = { get me() { return me; }, get bot() { return bot; }, start, S, get mode() { return mode; }, advance(sec) { for (let k = 0; k < sec * 60 && running; k++) update(1 / 60); drawAll(0); } };
})();
