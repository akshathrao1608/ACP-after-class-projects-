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
  store.skin = store.skin || 'neon'; store.board = store.board || 'circuit';

  // ---------- unlockable boards and skins ----------
  const BOARDS = [
    { id: 'circuit', name: 'Circuit board', need: null, food: ['#cfffff', '#5ff0ff'], blob: ['#c9d2da', '#6c7a86'], frame: '#14513d', ov: 'rgba(3, 18, 13, .86)' },
    { id: 'garden', name: 'Garden', need: { stars: 6 }, food: ['#ffe0e0', '#ff3b47'], blob: ['#b9b1a4', '#6d655a'], frame: '#3d6b2a', ov: 'rgba(14, 34, 10, .86)' },
    { id: 'city', name: 'City at night', need: { stars: 18 }, food: ['#fff6c4', '#ffd23f'], blob: ['#ff9b3d', '#b3540f'], frame: '#3a3f55', ov: 'rgba(10, 11, 20, .88)' },
    { id: 'reef', name: 'Coral reef', need: { endless: 400 }, food: ['#ffffff', '#ffc6ec'], blob: ['#5c3b6b', '#2a1a33'], frame: '#1d5f86', ov: 'rgba(4, 24, 40, .86)' },
    { id: 'desert', name: 'Desert', need: { bosses: 2 }, food: ['#fff3c9', '#ff6f3d'], blob: ['#4f9a4b', '#24561f'], frame: '#a07040', ov: 'rgba(48, 30, 12, .86)' },
    { id: 'space', name: 'Deep space', need: { stars: 40 }, food: ['#ffffff', '#9ab0ff'], blob: ['#8a8f9c', '#40444f'], frame: '#2b2f66', ov: 'rgba(4, 5, 16, .88)' },
  ];
  const SKINS = [
    { id: 'neon', name: 'Neon', need: null, sw: ['#6ff7ff'] },
    { id: 'vine', name: 'Vine', need: { stars: 3 }, sw: ['#3fae3a', '#7be36a'] },
    { id: 'ember', name: 'Ember', need: { stars: 12 }, sw: ['#ff5a1f', '#ffc23d'] },
    { id: 'candy', name: 'Candy stripe', need: { endless: 250 }, sw: ['#ff7ab8', '#ffffff'] },
    { id: 'koi', name: 'Koi', need: { bosses: 1 }, sw: ['#ff8a3d', '#ffffff'] },
    { id: 'gold', name: 'Gold', need: { stars: 30 }, sw: ['#ffcf4a', '#fff3c4'] },
    { id: 'rainbow', name: 'Rainbow', need: { stars: 55 }, sw: ['#ff4d4d', '#ffd23f', '#4dff88', '#4db8ff', '#b84dff'] },
    { id: 'shadow', name: 'Shadow', need: { endless: 1000 }, sw: ['#2b2b3a', '#8a5cff'] },
  ];
  function progress() {
    const stars = Object.values(store.levels).reduce((a, l) => a + (l.stars || 0), 0);
    const bosses = C.LEVELS.filter((L, i) => L.boss && store.levels[i] && store.levels[i].stars > 0).length;
    return { stars, bosses, endless: store.endlessBest };
  }
  const isOpen = (item, pr = progress()) => !item.need || (item.need.stars !== undefined && pr.stars >= item.need.stars) || (item.need.bosses !== undefined && pr.bosses >= item.need.bosses) || (item.need.endless !== undefined && pr.endless >= item.need.endless);
  const needText = n => n.stars !== undefined ? `Earn ${n.stars} stars` : n.bosses !== undefined ? `Beat ${n.bosses} boss${n.bosses > 1 ? 'es' : ''}` : `Score ${n.endless} in Endless`;
  const openIds = () => [...BOARDS, ...SKINS].filter(x => isOpen(x)).map(x => x.id);
  if (!store.seenUnlocks) store.seenUnlocks = openIds();
  const board = () => BOARDS.find(b => b.id === store.board && isOpen(b)) || BOARDS[0];
  const skin = () => SKINS.find(k => k.id === store.skin && isOpen(k)) || SKINS[0];
  function applyBoardFrame() {
    const b = board(), el = cv.parentElement;
    el.style.setProperty('--frame', b.frame); el.style.setProperty('--ov', b.ov);
  }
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
    ov.innerHTML = `<h2>Coil</h2><p>Campaign: 25 boards. Every fifth is a boss you beat by wrapping your body around it. From board 2, obstacles drop in as you eat. ${totalStars}/75 stars.</p>
      <div class="coil-levels">${C.LEVELS.map((L, i) => {
        const r = store.levels[i];
        return `<button class="coil-lv ${L.boss ? 'boss' : ''}" data-lv="${i}" ${unlocked(i) ? '' : 'disabled'} title="${L.name}">${i + 1}<small>${r ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : L.boss ? 'boss' : '☆☆☆'}</small></button>`;
      }).join('')}</div>
      <div class="row"><button class="btn primary" id="endlessBtn">Endless mode</button></div>
      <p class="help">Endless: a new hazard every 10 food. Best score ${store.endlessBest}.</p>
      <div class="row"><button class="btn small" id="styleBtn">Skins and boards (${openIds().length}/${BOARDS.length + SKINS.length})</button></div>
      <div class="coil-opts"><label><input type="checkbox" id="ghostOpt" ${store.showGhost ? 'checked' : ''}> Show ghost of my best run</label></div>`;
    $('styleBtn').onclick = styleMenu;
    for (const b of ov.querySelectorAll('.coil-lv')) b.onclick = () => start('level', +b.dataset.lv);
    $('endlessBtn').onclick = () => start('endless', 0);
    $('ghostOpt').onchange = e => { store.showGhost = e.target.checked; persist(); };
    drawStatic();
  }
  function styleMenu() {
    const ov = $('overlay'), pr = progress();
    const item = (x, kind) => {
      const open = isOpen(x, pr), on = (kind === 'board' ? board() : skin()).id === x.id;
      const sw = kind === 'board' ? `<i class="sw" style="background:${x.ov.replace(/[\d.]+\)$/, '1)')};border-color:${x.frame}"><b style="background:${x.food[1]}"></b></i>` : `<i class="sw" style="background:linear-gradient(90deg,${x.sw.join(',')})"></i>`;
      return `<button class="coil-style ${on ? 'on' : ''}" data-${kind}="${x.id}" ${open ? '' : 'disabled'}>${sw}<span>${x.name}</span><small>${open ? (on ? 'In use' : 'Unlocked') : '🔒 ' + needText(x.need)}</small></button>`;
    };
    ov.innerHTML = `<h2>Skins and boards</h2><p class="help">You have ${pr.stars} stars, ${pr.bosses} bosses beaten and an Endless best of ${pr.endless}.</p>
      <h3 class="coil-sub">Boards</h3><div class="coil-styles">${BOARDS.map(b => item(b, 'board')).join('')}</div>
      <h3 class="coil-sub">Snake skins</h3><div class="coil-styles">${SKINS.map(k => item(k, 'skin')).join('')}</div>
      <div class="row"><button class="btn primary" id="backBtn">Back</button></div>`;
    for (const b of ov.querySelectorAll('[data-board]')) b.onclick = () => { store.board = b.dataset.board; persist(); applyBoardFrame(); drawStatic(); sfx('click'); styleMenu(); };
    for (const b of ov.querySelectorAll('[data-skin]')) b.onclick = () => { store.skin = b.dataset.skin; persist(); sfx('click'); styleMenu(); };
    $('backBtn').onclick = menu;
  }
  /** Items unlocked since the last check, as text for the end screen. */
  function newUnlocks() {
    const fresh = [...BOARDS.map(b => ({ ...b, kind: 'board' })), ...SKINS.map(k => ({ ...k, kind: 'skin' }))].filter(x => isOpen(x) && !store.seenUnlocks.includes(x.id));
    if (!fresh.length) return '';
    store.seenUnlocks = openIds(); persist();
    sfx('power');
    return `<p class="coil-unlock">Unlocked: ${fresh.map(x => `${x.name} ${x.kind}`).join(', ')}. Pick it under Skins and boards.</p>`;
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
        ${newUnlocks()}
        <div class="row">${next ? '<button class="btn primary" id="nextBtn">Next board</button>' : ''}<button class="btn ${next ? '' : 'primary'}" id="retryBtn">Retry</button><button class="btn" id="menuBtn">Levels</button></div>`;
      if (next) $('nextBtn').onclick = () => start('level', s.levelIndex + 1);
    } else {
      const best = s.score > store.endlessBest;
      if (best) { store.endlessBest = s.score; store.ghosts.E = rec; persist(); }
      sfx('lose');
      ov.innerHTML = `<h2>${causeText(s.cause)}</h2><p>Score <b>${s.score}</b>${best ? ' · new best!' : ` · best ${store.endlessBest}`}</p><p class="help">${s.eaten} food · ${s.hazards.length} hazards survived · ${s.powers} power-ups · best combo ×${s.bestCombo}</p>${newUnlocks()}
        <div class="row"><button class="btn primary" id="retryBtn">Again</button><button class="btn" id="menuBtn">Menu</button></div>`;
    }
    $('retryBtn').onclick = () => start(s.mode, s.levelIndex);
    $('menuBtn').onclick = menu;
  }
  const causeText = c => ({ wall: 'Hit a wall', door: 'Hit a locked door', gate: 'Caught by a gate', self: 'Crossed your own trace', boss: 'Ran into the core', spark: 'Zapped by a spark or bug' }[c] || 'Short circuit');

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
      else if (e.k === 'power') { sfx('power'); floatAt(e.at, POWER_LABEL[e.p], '#ffe27a'); }
      else if (e.k === 'shield') { sfx('bounce'); flash = .3; floatAt(s.snake[s.snake.length - 1], 'Shield saved you!', '#8fd0ff'); }
      else if (e.k === 'obstacle') { sfx('tick'); floatAt(e.at, e.kind === 'bug' ? 'Bug!' : 'Obstacle', '#ffbf47'); }
    }
  }
  const POWER_LABEL = { shield: 'Shield', magnet: 'Magnet', slow: 'Slow-mo', double: 'Double points' };
  const POWER_ICON = { shield: '🛡️', magnet: '🧲', slow: '🐢', double: '×2' };
  const POWER_COL = { shield: '#5fb3ff', magnet: '#ff5a6e', slow: '#7bdc6a', double: '#ffd23f' };
  function floatAt(i, text, color) { floats.push({ x: (C.cx(i) + .5) * cell, y: (C.cy(i) + .5) * cell, text, color, t: 0 }); }
  function hud() {
    $('hScore').textContent = s.score;
    $('hCombo').textContent = `×${s.combo}`;
    $('hLen').textContent = s.snake.length;
    if (s.mode === 'endless') { $('hGoalLabel').textContent = 'Hazard in'; $('hGoal').textContent = s.nextHazardAt - s.eaten; }
    else if (s.boss) { $('hGoalLabel').textContent = 'Core'; $('hGoal').textContent = `${s.boss.hp}/${s.boss.max}`; }
    else { $('hGoalLabel').textContent = 'Food'; $('hGoal').textContent = `${s.eaten}/${s.L.goal}`; }
    $('hTime').textContent = fmt(s.t);
    const pw = [s.shield ? POWER_ICON.shield : '', ...['magnet', 'slow', 'double'].filter(k => s[k] > 0).map(k => `${POWER_ICON[k]}${Math.ceil(s[k])}`)].filter(Boolean);
    $('hPow').textContent = pw.length ? pw.join(' ') : '–';
    $('hDash').style.setProperty('--p', s.dash > 0 ? `${(s.dash / 1.2) * 100}%` : s.snake.length > 4 ? '100%' : '0%');
  }
  const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  // ---------- drawing ----------
  const stat = document.createElement('canvas');
  function drawStatic() {
    stat.width = cv.width; stat.height = cv.height;
    const c = stat.getContext('2d');
    const B = board();
    if (B.id !== 'circuit') { drawThemeStatic(c, B); return; }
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
    for (let i = 0; i < C.CELLS; i++) if (s.walls[i] && !s.blobs.includes(i)) {
      const x = C.cx(i) * cell, y = C.cy(i) * cell;
      c.fillStyle = '#16191d'; c.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      c.fillStyle = '#2a2f36'; c.fillRect(x + cell * .2, y + cell * .2, cell * .6, cell * .6);
      c.fillStyle = '#b08a3e';
      for (let k = 0; k < 3; k++) { c.fillRect(x + cell * (.22 + k * .22), y, cell * .08, cell * .14); c.fillRect(x + cell * (.22 + k * .22), y + cell * .86, cell * .08, cell * .14); }
    }
  }
  /** Backgrounds and walls for the unlockable boards (the circuit board is drawn above). */
  function drawThemeStatic(c, B) {
    const W = stat.width, r = C.rng(91), cl = cell;
    const at = (x, y) => [x * cl, y * cl];
    if (B.id === 'garden') {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { c.fillStyle = (x + y) % 2 ? '#3f8a35' : '#459a3a'; c.fillRect(x * cl, y * cl, cl, cl); }
      for (let k = 0; k < 70; k++) { const x = r() * W, y = r() * W; c.fillStyle = ['#ffd9ef', '#fff3a6', '#ffffff', '#c9b6ff'][k % 4]; c.beginPath(); c.arc(x, y, cl * .09, 0, 7); c.fill(); }
      for (let k = 0; k < 40; k++) { const x = r() * W, y = r() * W; c.strokeStyle = '#2f6e28'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + cl * .1, y - cl * .25); c.stroke(); }
    } else if (B.id === 'city') {
      c.fillStyle = '#1b1d26'; c.fillRect(0, 0, W, W);
      c.fillStyle = '#23263a';
      for (let k = 3; k < N; k += 6) { c.fillRect(0, k * cl, W, cl); c.fillRect(k * cl, 0, cl, W); }
      c.strokeStyle = '#d9b43a'; c.lineWidth = Math.max(1, cl * .06); c.setLineDash([cl * .4, cl * .4]);
      for (let k = 3; k < N; k += 6) { c.beginPath(); c.moveTo(0, (k + .5) * cl); c.lineTo(W, (k + .5) * cl); c.stroke(); c.beginPath(); c.moveTo((k + .5) * cl, 0); c.lineTo((k + .5) * cl, W); c.stroke(); }
      c.setLineDash([]);
      for (let k = 0; k < 30; k++) { c.fillStyle = 'rgba(255, 214, 120, .08)'; c.beginPath(); c.arc(r() * W, r() * W, cl * 1.6, 0, 7); c.fill(); }
    } else if (B.id === 'reef') {
      const g = c.createLinearGradient(0, 0, 0, W); g.addColorStop(0, '#0f4b72'); g.addColorStop(1, '#072a45'); c.fillStyle = g; c.fillRect(0, 0, W, W);
      for (let k = 0; k < 18; k++) { c.strokeStyle = 'rgba(160, 220, 255, .08)'; c.lineWidth = cl * .3; c.beginPath(); const y = r() * W; c.moveTo(0, y); c.bezierCurveTo(W * .3, y - cl, W * .6, y + cl, W, y); c.stroke(); }
      for (let k = 0; k < 50; k++) { c.strokeStyle = 'rgba(200, 240, 255, .35)'; c.lineWidth = 1; c.beginPath(); c.arc(r() * W, r() * W, cl * (.06 + r() * .12), 0, 7); c.stroke(); }
      for (let k = 0; k < 120; k++) { c.fillStyle = 'rgba(240, 220, 170, .18)'; c.fillRect(r() * W, r() * W, 2, 2); }
    } else if (B.id === 'desert') {
      c.fillStyle = '#e0b872'; c.fillRect(0, 0, W, W);
      c.strokeStyle = '#cf9f58'; c.lineWidth = cl * .08;
      for (let k = 0; k < 16; k++) { const y = r() * W; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= W; x += cl) c.lineTo(x, y + Math.sin(x / (cl * 2) + k) * cl * .3); c.stroke(); }
      for (let k = 0; k < 90; k++) { c.fillStyle = 'rgba(120, 80, 30, .25)'; c.fillRect(r() * W, r() * W, 2, 2); }
    } else if (B.id === 'space') {
      c.fillStyle = '#05060f'; c.fillRect(0, 0, W, W);
      const g = c.createRadialGradient(W * .7, W * .3, 0, W * .7, W * .3, W * .6); g.addColorStop(0, 'rgba(120, 70, 200, .25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, W);
      for (let k = 0; k < 160; k++) { c.fillStyle = `rgba(255,255,255,${.3 + r() * .7})`; c.fillRect(r() * W, r() * W, r() < .1 ? 2 : 1, r() < .1 ? 2 : 1); }
    }
    if (!s) return;
    for (let i = 0; i < C.CELLS; i++) if (s.walls[i] && !s.blobs.includes(i)) {
      const [x, y] = at(C.cx(i), C.cy(i));
      if (B.id === 'garden') {
        c.fillStyle = '#1f5a1d'; c.fillRect(x, y, cl, cl);
        c.fillStyle = '#2d7a28'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(x + cl * (.25 + (k % 2) * .5), y + cl * (.25 + (k >> 1) * .5), cl * .24, 0, 7); c.fill(); }
      } else if (B.id === 'city') {
        c.fillStyle = '#2c3245'; c.fillRect(x, y, cl, cl);
        c.fillStyle = '#394058'; c.fillRect(x, y, cl, cl * .12);
        for (let k = 0; k < 4; k++) { c.fillStyle = (i * 7 + k * 13) % 5 < 2 ? '#ffd86a' : '#1c2030'; c.fillRect(x + cl * (.18 + (k % 2) * .4), y + cl * (.25 + (k >> 1) * .38), cl * .24, cl * .22); }
      } else if (B.id === 'reef') {
        c.fillStyle = '#6b4a5c'; c.beginPath(); c.arc(x + cl / 2, y + cl / 2, cl * .55, 0, 7); c.fill();
        c.fillStyle = '#ff8fb0'; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + cl * (.25 + k * .25), y + cl * .2, cl * .1, 0, 7); c.fill(); }
      } else if (B.id === 'desert') {
        c.fillStyle = '#a7653a'; c.fillRect(x, y, cl, cl); c.strokeStyle = '#8a4f2a'; c.lineWidth = 1; c.strokeRect(x + .5, y + .5, cl - 1, cl / 2); c.strokeRect(x + .5, y + cl / 2 + .5, cl - 1, cl / 2 - 1);
      } else if (B.id === 'space') {
        c.fillStyle = '#5b5f6b'; c.beginPath(); c.arc(x + cl / 2, y + cl / 2, cl * .5, 0, 7); c.fill();
        c.fillStyle = '#41444e'; c.beginPath(); c.arc(x + cl * .35, y + cl * .4, cl * .12, 0, 7); c.fill(); c.beginPath(); c.arc(x + cl * .65, y + cl * .65, cl * .09, 0, 7); c.fill();
      }
    }
  }
  function draw(dt) {
    const c = ctx;
    const wallKey = s ? s.hazards.length + s.blobs.length * 100 + board().id : '';
    if (stat.width !== cv.width || (s && s._wallsDrawn !== wallKey)) { drawStatic(); if (s) s._wallsDrawn = wallKey; }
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
      if (f.kind === 'normal') { const [fi, fo] = board().food; glow(c, x, y, cell * .22, fi, fo); }
      else if (f.kind === 'power') {
        const left = Math.max(0, 1 - (s.t - f.born) / C.POWER_LIFE), col = POWER_COL[f.p];
        c.save(); c.shadowColor = col; c.shadowBlur = cell * .6; c.fillStyle = 'rgba(10, 14, 24, .85)'; c.beginPath(); c.arc(x, y, cell * .42, 0, 7); c.fill(); c.restore();
        c.strokeStyle = col; c.lineWidth = cell * .08; c.beginPath(); c.arc(x, y, cell * .42, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2); c.stroke();
        c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 ${Math.round(cell * (f.p === 'double' ? .42 : .5))}px system-ui, sans-serif`; c.fillText(POWER_ICON[f.p], x, y + cell * .03); c.textBaseline = 'alphabetic';
      }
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
    // obstacles: blobs (one-cell walls) and bugs
    const [bi, bo] = board().blob;
    for (const b of s.blobs) {
      const [x, y] = center(b);
      c.save(); c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = cell * .3;
      const g = c.createRadialGradient(x - cell * .12, y - cell * .12, cell * .05, x, y, cell * .45); g.addColorStop(0, bi); g.addColorStop(1, bo);
      c.fillStyle = g; c.beginPath(); c.arc(x, y, cell * .44, 0, 7); c.fill(); c.restore();
    }
    for (const sp of s.sparks) {
      const [x, y] = center(sp.at);
      if (!sp.bug) { glow(c, x, y, cell * .25, '#fff', '#ff4747'); continue; }
      c.save(); c.translate(x, y); c.rotate(Math.atan2(sp.dy, sp.dx) + Math.PI / 2);
      c.strokeStyle = '#2a0b0b'; c.lineWidth = cell * .05;
      for (let k = -1; k <= 1; k++) { const wig = Math.sin(t * 18 + k) * cell * .05; c.beginPath(); c.moveTo(-cell * .38, k * cell * .14 + wig); c.lineTo(cell * .38, k * cell * .14 - wig); c.stroke(); }
      c.fillStyle = '#d6262e'; c.beginPath(); c.ellipse(0, 0, cell * .26, cell * .34, 0, 0, 7); c.fill();
      c.fillStyle = '#1a0606'; c.beginPath(); c.arc(0, -cell * .3, cell * .13, 0, 7); c.fill();
      c.fillRect(-cell * .02, -cell * .2, cell * .04, cell * .5);
      c.fillStyle = '#1a0606'; c.beginPath(); c.arc(-cell * .12, cell * .05, cell * .05, 0, 7); c.arc(cell * .12, -cell * .02, cell * .05, 0, 7); c.fill();
      c.restore();
    }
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
    const K = skin(), dashing = s.dash > 0;
    const segCol = k => {
      if (dashing) return '#ffffff';
      switch (K.id) {
        case 'vine': return '#3fae3a';
        case 'ember': return `hsl(${12 + 34 * (k / n)}, 100%, ${48 + 12 * (k / n)}%)`;
        case 'candy': return (n - k) % 2 ? '#ff7ab8' : '#ffffff';
        case 'koi': return (n - k) % 5 === 0 ? '#ffffff' : '#ff8a3d';
        case 'gold': return '#ffcf4a';
        case 'rainbow': return `hsl(${(k * 22 + t * 140) % 360}, 90%, 60%)`;
        case 'shadow': return '#2b2b3a';
        default: return '#6ff7ff';
      }
    };
    const glowCol = dashing ? '#ffffff' : { vine: '#7be36a', ember: '#ff7a1f', candy: '#ff7ab8', koi: '#ff8a3d', gold: '#ffb300', rainbow: '#ffffff', shadow: '#8a5cff' }[K.id] || '#6ff7ff';
    const solid = K.id !== 'neon';
    c.shadowColor = glowCol; c.shadowBlur = cell * (K.id === 'shadow' ? .9 : solid ? .35 : .7);
    for (let k = 1; k < n; k++) {
      const a = pts[k - 1], b = k === n - 1 ? [hx, hy] : pts[k];
      if (adjacentJump(body[k - 1], body[k])) continue;   // portal or phase: no line across the board
      c.strokeStyle = segCol(k); c.globalAlpha = solid ? .75 + .25 * (k / n) : .35 + .65 * (k / n); c.lineWidth = cell * (.32 + .3 * (k / n));
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      if (K.id === 'vine' && k % 3 === 0 && !dashing) { c.fillStyle = '#7be36a'; c.beginPath(); c.ellipse(b[0] + cell * .22, b[1] - cell * .12, cell * .16, cell * .08, .6, 0, 7); c.fill(); }
    }
    const headCol = dashing ? '#ffffff' : { vine: '#c8f5a0', ember: '#fff0c0', candy: '#ffd1e6', koi: '#ffffff', gold: '#fff3c4', rainbow: '#ffffff', shadow: '#b9a3ff' }[K.id] || '#e8ffff';
    c.globalAlpha = 1; c.fillStyle = headCol; c.beginPath(); c.arc(hx, hy, cell * .36, 0, 7); c.fill();
    if (K.id !== 'neon' && !dashing) { c.shadowBlur = 0; c.fillStyle = '#111'; const [ex, ey] = [-dy, dx]; for (const sgn of [-1, 1]) { c.beginPath(); c.arc(hx + (dx * .12 + ex * sgn * .14) * cell, hy + (dy * .12 + ey * sgn * .14) * cell, cell * .06, 0, 7); c.fill(); } }
    if (s.shield) { c.strokeStyle = 'rgba(95, 179, 255, .9)'; c.lineWidth = cell * .08; c.beginPath(); c.arc(hx, hy, cell * .58, 0, 7); c.stroke(); }
    if (s.guard > 0 && Math.floor(t * 12) % 2) { c.strokeStyle = '#8fd0ff'; c.lineWidth = 2; c.beginPath(); c.arc(hx, hy, cell * .7, 0, 7); c.stroke(); }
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

  applyBoardFrame(); resize(); menu();
  requestAnimationFrame(t => { last = t; frame(t); });
  window.__coil = { get s() { return s; }, start, C, store, styleMenu, menu, endScreen: () => endScreen(), BOARDS, SKINS };
})();
