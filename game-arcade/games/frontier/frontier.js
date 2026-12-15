// Frontier — real-time territory conquest against computer rivals
(() => {
  'use strict';
  const W = 192, H = 120, N = W * H, CELL = 5, TICK = 100;
  const WATER = -2, NEUTRAL = -1;
  const TERRAIN_COST = [1, 1.6, 2.6]; // plains, hills, mountains
  let WIN_SHARE = 0.65;
  const BOT_NAMES = ['Northreach', 'Ashvale', 'Corvan', 'Duskmoor', 'Emberfall', 'Highmark', 'Ironwood', 'Saltmere', 'Thornby', 'Wyndale'];
  const BOT_COLORS = [[242, 102, 95], [242, 193, 78], [65, 201, 160], [166, 108, 255], [255, 140, 200], [255, 160, 70], [130, 220, 90], [90, 200, 230]];
  const SWATCHES = [[78, 161, 255], [232, 196, 82], [222, 104, 84], [96, 196, 124], [160, 118, 230], [235, 132, 186], [240, 150, 70], [84, 200, 200], [236, 236, 226], [150, 110, 80]];
  const BAND_NAMES = ['Red Hand', 'Grey Riders', 'Salt Wolves', 'Ash Clan', 'Iron Crows', 'Mire Folk', 'Stone Sons', 'Hollow Men', 'Dusk Band', 'Reed Raiders', 'Black Fen', 'Bone Hill', 'Cinder Host', 'Frost Kin', 'Hill Sworn', 'Lantern Guild', 'Moss Riders', 'Night Oars', 'Old Oaks', 'Pale Spears', 'Rust Lords', 'Silt Kings', 'Thorn Watch', 'Wild Hunt'];
  const MORE_NAMES = ['Valemont', 'Kestrel', 'Oakhurst', 'Brightwater', 'Amberlee', 'Blackmoor', 'Caldera', 'Dunmore', 'Eastmarch', 'Fairhold', 'Glenroch', 'Harrowgate',
    'Islemere', 'Jadeport', 'Kingsfall', 'Lowmarsh', 'Marrowdale', 'Newhaven', 'Orrin', 'Pinecrest', 'Quarry Hill', 'Redcliff', 'Silverlake', 'Tarnhold', 'Umberfell',
    'Varrow', 'Westwatch', 'Yarrowby', 'Zennor', 'Coldspring', 'Goldmeadow', 'Stormhaven'];
  // Distinct colours for any number of nations: walk the hue wheel by the golden angle.
  const hueColor = k => { const h = (k * 137.508 + 20) % 360, s = 0.62, l = 0.58, a = s * Math.min(l, 1 - l), f = n => { const q = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); }; return [f(0), f(8), f(4)]; };
  // Match settings, chosen in the setup menu.
  const S = { name: 'You', color: 0, map: 'world', start: 'pick', nations: 24, bands: 40, skill: 1, win: 0.65 };
  const MAPS = {
    continents: { name: 'Continents', blurb: 'A large main continent with islands offshore.', sea: 0.42 },
    pangaea:    { name: 'Pangaea', blurb: 'One huge landmass. Pure land war, few boats.', sea: 0.34 },
    archipelago:{ name: 'Archipelago', blurb: 'Dozens of islands. Ports and boats decide it.', sea: 0.56 },
    inland:     { name: 'Inland Sea', blurb: 'A ring of land around a central sea.', sea: 0.4 },
    twin:       { name: 'Twin Shores', blurb: 'Two continents split by a narrow strait.', sea: 0.42 },
    world:      { name: 'World', blurb: 'The real continents. Rivals start at their capitals.', sea: 0 },
  };
  // World map projection (Miller cylindrical), cut in the Bering Strait so no continent is split.
  const WORLD_LON0 = -169, WORLD_LAT_TOP = 82, WORLD_LAT_BOTTOM = -56;
  const miller = lat => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * Math.PI / 180));
  const MY_TOP = miller(WORLD_LAT_TOP), MY_BOTTOM = miller(WORLD_LAT_BOTTOM);
  const lonOf = x => WORLD_LON0 + (x + 0.5) / W * 360;
  const latOf = y => { const m = MY_TOP - (y + 0.5) / H * (MY_TOP - MY_BOTTOM); return (Math.atan(Math.exp(m / 1.25)) - Math.PI / 4) / 0.4 * 180 / Math.PI; };
  function worldTile(lon, lat) {
    if (lon < WORLD_LON0) lon += 360;
    const x = Math.floor((lon - WORLD_LON0) / 360 * W), y = Math.floor((MY_TOP - miller(Math.max(WORLD_LAT_BOTTOM, Math.min(WORLD_LAT_TOP, lat)))) / (MY_TOP - MY_BOTTOM) * H);
    return Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x));
  }

  const $ = id => document.getElementById(id);
  const VW = W * CELL, VH = H * CELL; // logical canvas size
  const cv = $('map'), ctx = HiDPI.setup(cv, VW, VH);
  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const offCtx = off.getContext('2d');
  const img = offCtx.createImageData(W, H);
  const terrainCanvas = document.createElement('canvas');
  let seaLevel = 0, hillLevel = 0, mountLevel = 0, maxElev = 1, landCount = 1, dirty = true;
  let boats = [];
  // Economy scale: armies run to the millions and gold to the hundreds of thousands, so every troop and gold figure is multiplied here.
  const TS = 100, GS = 1000, GROWTH = 1.5;
  // ---------- Buildings, gold, alliances, missiles ----------
  const BUILD = {
    city:    { name: 'City',         icon: '🏙️', base: 250 * GS, desc: '+250k max troops and +20% troop growth' },
    port:    { name: 'Port',         icon: '⚓', base: 200 * GS, desc: '+1.5k gold/s trade income and +1 boat at sea. Must be on the coast' },
    defence: { name: 'Defence post', icon: '🛡️', base: 150 * GS, desc: 'Land within 8 tiles costs attackers 2.5× as many troops' },
    silo:    { name: 'Missile silo', icon: '🚀', base: 600 * GS, desc: 'Lets you fire missiles (400k gold each)' },
  };
  const MISSILE_COST = 400 * GS, MISSILE_RADIUS = 5, MISSILE_TIME = 2600, DEF_R = 8;
  let lastTickAt = 0;
  let buildings = [], missiles = [], blasts = [], tool = null, defended = null;
  const countOf = (pi, type) => buildings.reduce((n, b) => n + (b.owner === pi && b.type === type ? 1 : 0), 0);
  const costOf = (pi, type) => Math.round(BUILD[type].base * Math.pow(1.5, countOf(pi, type)));
  const isCoast = t => neighbors(t).some(nb => owner[nb] === WATER);
  const allied = (a, b) => a !== b && a >= 0 && b >= 0 && players[a].allies && players[a].allies[b] > elapsed;
  const MAX_BOATS = 3, BOAT_SPEED = 2.4; // tiles per tick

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

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // Rasterises the hand-drawn world outlines onto the grid, with a little noise on the coasts and mountain ranges for terrain.
  function generateWorld() {
    const Wd = window.FRONTIER_WORLD;
    const box = p => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, y] of p) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } return [a, b, c, d, p]; };
    const lands = Wd.land.map(box), holes = Wd.holes.map(box);
    const hit = (list, lon, lat) => list.some(([a, b, c, d, p]) => lon >= a && lon <= b && lat >= c && lat <= d && pointInPoly(lon, lat, p));
    const jx = makeNoise(49, 31), jy = makeNoise(49, 31), rough = makeNoise(33, 21), fine = makeNoise(97, 61);
    const land = new Uint8Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      // Jitter the sample point by up to about half a tile so coasts are not ruler-straight.
      const u = x + (jx(x / W * 48, y / H * 30) - 0.5) * 1.1, v = y + (jy(x / W * 48, y / H * 30) - 0.5) * 1.1;
      const lon = lonOf(u), lat = latOf(v);
      if (hit(lands, lon, lat) && !hit(holes, lon, lat)) land[y * W + x] = 1;
    }
    // Distance from the coast, for ocean depth shading.
    const dist = new Float32Array(N).fill(99); let q = [];
    for (let i = 0; i < N; i++) if (land[i]) { dist[i] = 0; q.push(i); }
    for (let k = 0; k < 12 && q.length; k++) { const nq = []; for (const c of q) for (const nb of neighbors(c)) if (dist[nb] > k + 1) { dist[nb] = k + 1; nq.push(nb); } q = nq; }
    elev = new Float32Array(N);
    const SEA = 0.5;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!land[i]) { elev[i] = SEA - 0.02 - Math.min(12, dist[i]) * 0.022 - fine(x / W * 96, y / H * 60) * 0.03; continue; }
      const lon = lonOf(x), lat = latOf(y);
      let m = 0;
      for (const [mx, my, r, h] of Wd.mountains) { const dd = ((lon - mx) ** 2 + (lat - my) ** 2) / (r * r); if (dd < 4) m += h * Math.exp(-dd * 1.4); }
      const ridge = 1 - Math.abs(fine(x / W * 96, y / H * 60) * 2 - 1); // sharp crests rather than round domes
      elev[i] = SEA + 0.03 + rough(x / W * 32, y / H * 20) * 0.1 + fine(x / W * 96, y / H * 60) * 0.04 + Math.min(1.2, m) * (0.06 + ridge * 0.14);
    }
    return SEA;
  }

  function generateMap() {
    if (S.map === 'world') return finishMap(generateWorld());
    makeNoise.hf = S.map === 'archipelago' ? makeNoise(23, 15) : null;
    const octaves = [[4, 1], [8, 0.5], [16, 0.25], [32, 0.12]].map(([f, amp]) => ({ n: makeNoise(f + 1, Math.ceil(f * H / W) + 1), f, amp }));
    elev = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 0;
      for (const o of octaves) v += o.n(x / W * o.f, y / H * o.f * H / W) * o.amp;
      const dx = (x / W - 0.5) * 2, dy = (y / H - 0.5) * 2, r = Math.hypot(dx, dy);
      const type = S.map;
      if (type === 'pangaea') v -= Math.pow(r, 2.4) * 0.9;
      else if (type === 'archipelago') v += (makeNoise.hf ? makeNoise.hf(x / W * 22, y / H * 14) : 0) * 0.35 - Math.pow(Math.max(Math.abs(dx), Math.abs(dy)), 4) * 0.5;
      else if (type === 'inland') v -= Math.pow(Math.max(Math.abs(dx), Math.abs(dy)), 3) * 0.6 + Math.max(0, 0.55 - r) * 1.6;
      else if (type === 'twin') v -= Math.pow(Math.max(Math.abs(dx), Math.abs(dy)), 3) * 0.6 + Math.exp(-Math.pow(dx * 7, 2)) * 0.55;
      else v -= Math.pow(Math.max(Math.abs(dx), Math.abs(dy)), 3) * 0.7; // sink the edges into ocean
      elev[y * W + x] = v;
    }
    const sorted = Array.from(elev).sort((a, b) => a - b);
    return finishMap(sorted[Math.floor(N * MAPS[S.map].sea)]);
  }
  function finishMap(sea) {
    owner = new Int16Array(N); terr = new Uint8Array(N);
    const landVals = [];
    for (let i = 0; i < N; i++) { owner[i] = elev[i] > sea ? NEUTRAL : WATER; if (owner[i] === NEUTRAL) landVals.push(elev[i]); }
    landVals.sort((a, b) => a - b);
    const hill = landVals[Math.floor(landVals.length * 0.68)], mount = landVals[Math.floor(landVals.length * 0.9)];
    for (let i = 0; i < N; i++) if (owner[i] === NEUTRAL) terr[i] = elev[i] > mount ? 2 : elev[i] > hill ? 1 : 0;

    // Every landmass of 70+ tiles is playable (you can start there); smaller islets are reached by boat.
    const comp = new Int32Array(N).fill(-1), sizes = [];
    let best = -1, bestSize = 0, id = 0;
    for (let i = 0; i < N; i++) {
      if (owner[i] !== NEUTRAL || comp[i] >= 0) continue;
      let size = 0; const stack = [i]; comp[i] = id;
      while (stack.length) {
        const c = stack.pop(); size++;
        for (const nb of neighbors(c)) if (owner[nb] === NEUTRAL && comp[nb] < 0) { comp[nb] = id; stack.push(nb); }
      }
      sizes[id] = size;
      if (size > bestSize) { bestSize = size; best = id; }
      id++;
    }
    const big = S.map === 'archipelago' || S.map === 'twin' || S.map === 'world' ? 70 : bestSize;
    mainLand = new Uint8Array(N); mainCount = 0;
    for (let i = 0; i < N; i++) if (comp[i] >= 0 && sizes[comp[i]] >= big) { mainLand[i] = 1; mainCount++; }
    generateMap.tries = (generateMap.tries || 0) + 1;
    if (S.map !== 'world' && mainCount < N * (S.map === 'archipelago' ? 0.22 : 0.3) && generateMap.tries < 12) return generateMap(); // too fragmented, try again
    generateMap.tries = 0;
    generateMap.fresh = true;
    seaLevel = sea; hillLevel = hill; mountLevel = mount; maxElev = landVals[landVals.length - 1];
    landCount = 0; for (let i = 0; i < N; i++) if (owner[i] === NEUTRAL) landCount++;
    buildTerrain(); dirty = true; boats = [];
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
    players = [{ name: S.name, color: SWATCHES[S.color], troops: 600 * TS, tiles: 0, alive: true, human: true, gold: 100 * GS, allies: {}, lastHit: {} }];
    buildings = []; missiles = []; blasts = []; tool = null;
    const world = S.map === 'world' ? window.FRONTIER_WORLD.nations.slice().sort(() => Math.random() - 0.5) : null;
    const names = world ? world.map(n => n[0]) : BOT_NAMES.concat(MORE_NAMES).sort(() => Math.random() - 0.5);
    const cols = SWATCHES.filter((_, k) => k !== S.color).concat(BOT_COLORS);
    for (let b = 0; b < S.nations; b++) {
      players.push({ name: names[b % names.length] + (b >= names.length ? ' II' : ''), color: b < cols.length ? cols[b] : hueColor(b), troops: 600 * TS, tiles: 0, alive: true, human: false,
        skill: S.skill * (0.85 + Math.random() * 0.3), nextAI: 1500 + Math.random() * 2000, greed: 0.6 + Math.random() * 0.3, gold: 100 * GS, allies: {}, lastHit: {}, favour: 0,
        home: world ? worldTile(world[b % world.length][1], world[b % world.length][2]) : -1 });
    }
    // Warbands: small, weak tribes that grab land early and get swallowed later.
    const bands = BAND_NAMES.slice().sort(() => Math.random() - 0.5);
    for (let b = 0; b < S.bands; b++) {
      const g = 95 + Math.floor(Math.random() * 50);
      players.push({ name: bands[b % bands.length] + (b >= bands.length ? ' ' + ['II', 'III', 'IV', 'V'][Math.floor(b / bands.length) - 1] : ''), color: [g + 25, g + 10, g - 10], troops: 250 * TS, tiles: 0, alive: true, human: false, band: true,
        skill: 0.55, nextAI: 1000 + Math.random() * 3000, greed: 1, gold: 0, allies: {}, lastHit: {}, favour: 0 });
    }
  }

  function spawnBots() {
    const taken = [];
    for (let i = 0; i < N; i++) if (owner[i] === 0) { taken.push(i); break; }
    for (let b = 1; b < players.length; b++) {
      let bestTile = -1, bestDist = -1;
      // World map: a nation starts at its capital, or the nearest free land to it.
      if (players[b].home >= 0) {
        const h = players[b].home, hx = h % W, hy = (h / W) | 0;
        let bd = 1e9;
        for (let y = Math.max(0, hy - 10); y < Math.min(H, hy + 11); y++) for (let x = Math.max(0, hx - 10); x < Math.min(W, hx + 11); x++) {
          const t = y * W + x, d = (x - hx) ** 2 + (y - hy) ** 2;
          if (mainLand[t] && owner[t] === NEUTRAL && d < bd && taken.every(o => Math.hypot(o % W - x, ((o / W) | 0) - y) > 7)) { bd = d; bestTile = t; }
        }
        if (bestTile >= 0) { claim(b, bestTile, 4); taken.push(bestTile); continue; }
      }
      for (let tries = 0; tries < 400; tries++) {
        const t = Math.floor(Math.random() * N);
        if (!mainLand[t] || owner[t] !== NEUTRAL) continue;
        const d = Math.min(...taken.map(o => Math.hypot(o % W - t % W, ((o / W) | 0) - ((t / W) | 0))));
        if (d > bestDist) { bestDist = d; bestTile = t; }
      }
      if (bestTile >= 0) { claim(b, bestTile, players[b].band ? 3 : 4); taken.push(bestTile); }
    }
  }

  // ---------- Simulation ----------
  const maxTroops = p => TS * (p.band ? 600 + p.tiles * 25 : 1500 + p.tiles * 70 + countOf(players.indexOf(p), 'city') * 2500);
  // Troops regrow fastest at about 40% of your cap, so sitting on a full army wastes growth.
  const growthCurve = r => Math.max(0.12, r * Math.pow(Math.max(0, 1 - r), 1.5) / 0.1859);
  function tick() {
    if (paused || phase !== 'play') return;
    elapsed += TICK; lastTickAt = performance.now();
    for (const p of players) {
      if (!p.alive) continue;
      const max = maxTroops(p);
      const pi = players.indexOf(p);
      const rate = TS * GROWTH * (1.5 + Math.pow(p.tiles, 0.85) * 0.12) * (p.human ? 1 : p.skill) * (1 + 0.2 * countOf(pi, 'city'));
      if (!p.band) p.gold += GS * (0.5 + p.tiles * 0.004 + countOf(pi, 'port') * 1.5 + countOf(pi, 'city') * 0.5) * TICK / 1000 * (p.human ? 1 : p.skill);
      p.troops = Math.min(max, p.troops + rate * growthCurve(p.troops / max) * 1.1);
    }
    computeDefence();
    attacks = attacks.filter(stepAttack);
    boats = boats.filter(stepBoat);
    updateBuildings();
    missiles = missiles.filter(stepMissile);
    // Alliance expiry notices
    for (let b = 1; b < players.length; b++) {
      const until = players[0].allies[b];
      if (until && until <= elapsed) { delete players[0].allies[b]; delete players[b].allies[0]; if (players[b].alive) log(`Your alliance with ${players[b].name} has expired.`); }
    }
    dirty = true;
    for (let b = 1; b < players.length; b++) {
      const p = players[b];
      if (!p.alive) continue;
      if (p.favour) p.favour *= 0.996;
      p.nextAI -= TICK;
      if (p.nextAI <= 0) { botThink(b); p.nextAI = (700 + Math.random() * 1300) / p.skill; }
    }
    checkEnd();
    renderSide();
  }

  function stepAttack(atk) {
    const A = players[atk.a];
    if (!A.alive) return false;
    const T = atk.t >= 0 ? players[atk.t] : null;
    if (T && !T.alive) { A.troops += atk.troops; return false; }
    if (T && allied(atk.a, atk.t)) { A.troops += atk.troops; return false; }
    if (T) T.lastHit[atk.a] = elapsed;
    const cands = [];
    for (let i = 0; i < N; i++) {
      if (owner[i] !== atk.t) continue;
      let n = 0;
      for (const nb of neighbors(i)) if (owner[nb] === atk.a) n++;
      if (n) cands.push({ i, s: n + Math.random() * 1.5 });
    }
    if (!cands.length) { A.troops += atk.troops; return false; }
    cands.sort((x, y) => y.s - x.s);
    const take = Math.min(24, Math.ceil(cands.length * 0.05) + 1);
    for (let k = 0; k < take && k < cands.length; k++) {
      const i = cands[k].i;
      const density = T ? T.troops / Math.max(1, T.tiles) : 0;
      const cost = (4 * TS + density * 0.75) * TERRAIN_COST[terr[i]] * (T && defended && defended[i] === atk.t + 1 ? 2.5 : 1);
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
    if (allied(a, t)) return false;
    if (troops < 1) return false;
    players[a].troops -= troops;
    const existing = attacks.find(x => x.a === a && x.t === t);
    if (existing) existing.troops += troops; else attacks.push({ a, t, troops });
    return true;
  }

  function botThink(b) {
    const p = players[b];
    const max = maxTroops(p);
    if (p.troops < 120 * TS || p.troops < max * 0.12) return;
    const border = borderInfo(b);
    if (!p.band && (!border.size || (!border.has(NEUTRAL) && Math.random() < 0.12))) { botBoat(b); if (!border.size) return; }
    if (!border.size) return;
    const hasNeutral = border.has(NEUTRAL);
    if (!p.band) botEconomy(b);
    const rivals = [...border.keys()].filter(k => k >= 0 && !allied(b, k));
    if (hasNeutral && (Math.random() < p.greed || !rivals.length)) {
      launch(b, NEUTRAL, p.troops * (0.4 + Math.random() * 0.3));
      return;
    }
    // Pick the weakest-looking neighbour by troop density; only attack if clearly stronger.
    let target = -1, bestScore = Infinity;
    for (const r of rivals) {
      const R = players[r];
      const score = R.troops / Math.max(1, R.tiles) * (R.human ? 1.2 - 0.3 * S.skill : R.band ? 0.5 : 1) - (p.favour && R.human ? -p.favour * 0.02 * TS : 0) + Math.random() * 3 * TS;
      if (score < bestScore) { bestScore = score; target = r; }
    }
    if (target < 0) return;
    if (players[target].human && p.favour > 0 && Math.random() < Math.min(0.8, p.favour / 400)) return; // a recent gift buys some peace
    const T = players[target];
    const send = p.troops * (0.45 + Math.random() * 0.25);
    if (send > T.troops * 0.55 / p.skill || p.troops > max * 0.9) launch(b, target, send);
    else if (hasNeutral) launch(b, NEUTRAL, p.troops * 0.3);
  }

  function checkEnd() {
    const me = players[0];
    if (!me.alive || me.tiles <= 0) return finish(false, 'Your last territory has fallen.');
    const botsAlive = players.slice(1).some(p => p.alive);
    if (!players.slice(1).some(p => p.alive && !p.band)) return finish(true, 'Every rival nation has been eliminated.');
    if (!botsAlive) return finish(true, 'Every rival has been eliminated.');
    if (me.tiles >= landCount * WIN_SHARE) return finish(true, `You control ${Math.round(me.tiles / landCount * 100)}% of the land.`);
  }
  function finish(won, why) {
    phase = 'over';
    const mins = Math.floor(elapsed / 60000), secs = Math.floor(elapsed / 1000) % 60;
    showOverlay(won ? 'Victory!' : 'Defeated', `${why} Time: ${mins}m ${secs}s.`, 'Back to setup');
  }

  // ---------- Boats ----------
  // Finds a water route from the attacker's coast to a water tile touching `target`. Returns a list of tiles or null.
  function seaRoute(a, target) {
    const prev = new Int32Array(N).fill(-2);
    const queue = [];
    for (const nb of neighbors(target)) if (owner[nb] === WATER) { prev[nb] = -1; queue.push(nb); }
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      // Reached water that touches the attacker's land: walk back to the target.
      if (neighbors(c).some(nb => owner[nb] === a)) {
        const path = [];
        for (let k = c; k !== -1; k = prev[k]) path.push(k);
        return path;
      }
      for (const nb of neighbors(c)) if (owner[nb] === WATER && prev[nb] === -2) { prev[nb] = c; queue.push(nb); }
    }
    return null;
  }
  function sendBoat(a, target, troops) {
    troops = Math.floor(troops);
    if (troops < 20 * TS || boats.filter(b => b.a === a).length >= MAX_BOATS + countOf(a, 'port')) return false;
    if (owner[target] >= 0 && allied(a, owner[target])) return false;
    const path = seaRoute(a, target);
    if (!path) return false;
    players[a].troops -= troops;
    boats.push({ a, target, troops, path, pos: 0 });
    if (a === 0) Sfx.play('attack');
    return true;
  }
  function stepBoat(b) {
    const A = players[b.a];
    if (!A.alive) return false;
    b.pos += BOAT_SPEED;
    if (b.pos < b.path.length - 1) return true;
    // Landing: take the beach tile, then push inland with the rest.
    const t = b.target, o = owner[t];
    if (o === b.a) { A.troops += b.troops; return false; }
    const T = o >= 0 ? players[o] : null;
    const density = T ? T.troops / Math.max(1, T.tiles) : 0;
    const cost = (4 * TS + density * 0.75) * TERRAIN_COST[terr[t]] * 1.5;
    if (b.troops < cost) { if (b.a === 0) log('Your landing party was driven back.'); return false; }
    b.troops -= cost;
    owner[t] = b.a; A.tiles++;
    if (T) { T.tiles--; if (T.tiles <= 0) { T.alive = false; T.troops = 0; log(`${A.name} eliminated ${T.name}!`); } }
    if (b.a === 0) log(`Your boat landed with ${fmt(b.troops)} troops.`);
    A.troops += b.troops; launch(b.a, o, b.troops);
    return false;
  }
  function botBoat(b) {
    const p = players[b];
    if (p.troops < 300) return;
    for (let tries = 0; tries < 60; tries++) {
      const t = Math.floor(Math.random() * N);
      const o = owner[t];
      if (o === WATER || o === b || (o >= 0 && players[o].troops > p.troops * 0.5)) continue;
      if (!neighbors(t).some(nb => owner[nb] === WATER)) continue;
      if (sendBoat(b, t, p.troops * 0.35)) return;
    }
  }

  // ---------- Buildings & missiles ----------
  function computeDefence() {
    defended = new Uint8Array(N);
    for (const b of buildings) {
      if (b.type !== 'defence') continue;
      const cx = b.tile % W, cy = (b.tile / W) | 0, r = DEF_R;
      for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
        const i = y * W + x;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r && owner[i] === b.owner) defended[i] = b.owner + 1;
      }
    }
  }
  // Captured cities and ports change hands; captured defences and silos are destroyed.
  function updateBuildings() {
    buildings = buildings.filter(b => {
      const o = owner[b.tile];
      if (o === b.owner) return true;
      if (o >= 0 && (b.type === 'city' || b.type === 'port')) { if (b.owner === 0 || o === 0) log(`${players[o].name} captured ${b.owner === 0 ? 'your' : players[b.owner].name + "'s"} ${BUILD[b.type].name.toLowerCase()}.`); b.owner = o; return true; }
      if (b.owner === 0) log(`Your ${BUILD[b.type].name.toLowerCase()} was destroyed.`);
      return false;
    });
  }
  function canBuild(pi, type, t) {
    if (t < 0 || owner[t] !== pi) return 'Build on your own land.';
    if (buildings.some(b => Math.abs(b.tile % W - t % W) <= 3 && Math.abs(((b.tile / W) | 0) - ((t / W) | 0)) <= 3)) return 'Too close to another building.';
    if (type === 'port' && !isCoast(t)) return 'Ports must touch the sea.';
    if (players[pi].gold < costOf(pi, type)) return `Not enough gold (${fmt(costOf(pi, type))} needed).`;
    return null;
  }
  function placeBuilding(pi, type, t) {
    const err = canBuild(pi, type, t);
    if (err) return err;
    players[pi].gold -= costOf(pi, type);
    buildings.push({ type, tile: t, owner: pi, born: elapsed });
    if (pi === 0) Sfx.play('buy');
    return null;
  }
  function fireMissile(pi, t) {
    const p = players[pi];
    if (!countOf(pi, 'silo')) return 'You need a missile silo first.';
    if (p.gold < MISSILE_COST) return `Missiles cost ${fmt(MISSILE_COST)} gold.`;
    if (owner[t] === WATER) return 'Target land, not water.';
    if (owner[t] >= 0 && allied(pi, owner[t])) return "You can't strike an ally.";
    const silo = buildings.filter(b => b.owner === pi && b.type === 'silo').sort((a, b) => dist(a.tile, t) - dist(b.tile, t))[0];
    p.gold -= MISSILE_COST;
    missiles.push({ from: silo.tile, to: t, a: pi, t0: elapsed, dur: MISSILE_TIME });
    if (owner[t] >= 0) players[owner[t]].lastHit[pi] = elapsed;
    if (pi === 0 || owner[t] === 0) Sfx.play('attack');
    if (owner[t] === 0 && pi !== 0) log(`⚠ ${p.name} launched a missile at you!`);
    return null;
  }
  const dist = (a, b) => Math.hypot(a % W - b % W, ((a / W) | 0) - ((b / W) | 0));
  function stepMissile(m) {
    if (elapsed - m.t0 < m.dur) return true;
    // Impact: scorch the land, kill troops and wreck buildings in the blast radius.
    const cx = m.to % W, cy = (m.to / W) | 0, hit = new Map();
    for (let y = cy - MISSILE_RADIUS; y <= cy + MISSILE_RADIUS; y++) for (let x = cx - MISSILE_RADIUS; x <= cx + MISSILE_RADIUS; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H || (x - cx) ** 2 + (y - cy) ** 2 > MISSILE_RADIUS * MISSILE_RADIUS) continue;
      const i = y * W + x, o = owner[i];
      if (o >= 0) { hit.set(o, (hit.get(o) || 0) + 1); owner[i] = NEUTRAL; players[o].tiles--; }
    }
    for (const [o, n] of hit) {
      const P = players[o];
      P.troops *= Math.max(0.55, 1 - n * 0.012);
      if (P.tiles <= 0 && P.alive) { P.alive = false; P.troops = 0; log(`${players[m.a].name} wiped out ${P.name}!`); }
    }
    buildings = buildings.filter(b => dist(b.tile, m.to) > MISSILE_RADIUS);
    blasts.push({ tile: m.to, t: 0 });
    Sfx.play('kill');
    dirty = true;
    return false;
  }
  function botEconomy(b) {
    const p = players[b];
    const mine = [];
    for (let k = 0; k < 40; k++) { const t = Math.floor(Math.random() * N); if (owner[t] === b) mine.push(t); }
    if (!mine.length) return;
    const wants = ['city', 'city', 'defence', 'port', 'city'];
    if (p.tiles > 500 && !countOf(b, 'silo') && Math.random() < 0.5) wants.length = 0, wants.push('silo');
    const type = wants[Math.floor(Math.random() * wants.length)];
    if (p.gold >= costOf(b, type) + 50 * GS) {
      for (const t of mine) if (!canBuild(b, type, t)) { placeBuilding(b, type, t); break; }
    }
    // Strike the strongest enemy (the leader) when rich enough.
    if (countOf(b, 'silo') && p.gold >= MISSILE_COST + 100 * GS && Math.random() < 0.35) {
      const foes = players.map((q, i) => ({ q, i })).filter(({ q, i }) => i !== b && q.alive && !allied(b, i)).sort((x, y) => y.q.tiles - x.q.tiles);
      if (foes.length) {
        const target = foes[0].i, pick = [];
        for (let k = 0; k < 200 && pick.length < 1; k++) { const t = Math.floor(Math.random() * N); if (owner[t] === target) pick.push(t); }
        const bld = buildings.find(x => x.owner === target && x.type !== 'defence');
        const aim = bld ? bld.tile : pick[0];
        if (aim !== undefined) fireMissile(b, aim);
      }
    }
  }
  function proposeAlliance(b) {
    const me = players[0], bot = players[b];
    if (!bot.alive) return;
    if (allied(0, b)) { delete me.allies[b]; delete bot.allies[0]; log(`You broke your alliance with ${bot.name}.`); bot.lastHit[0] = elapsed; renderSide(); return; }
    const recentlyAttacked = bot.lastHit[0] && elapsed - bot.lastHit[0] < 30000;
    const accepts = !recentlyAttacked && (bot.tiles < me.tiles * 1.3 || Math.random() < 0.25 + (bot.favour || 0) / 600) && Math.random() < 0.8 + (bot.favour || 0) / 1000;
    if (bot.band) { log(`${bot.name} is a warband. Warbands don't make treaties.`); return; }
    if (bot.declinedAt && elapsed - bot.declinedAt < 20000) { log(`${bot.name} won't consider another offer yet.`); return; }
    if (accepts) {
      const until = elapsed + 150000;
      me.allies[b] = until; bot.allies[0] = until;
      attacks = attacks.filter(a => { if ((a.a === 0 && a.t === b) || (a.a === b && a.t === 0)) { players[a.a].troops += a.troops; return false; } return true; });
      log(`🤝 ${bot.name} accepted an alliance for 2½ minutes.`); Sfx.play('good');
    } else { bot.declinedAt = elapsed; log(`${bot.name} refused your alliance.`); Sfx.play('bad'); }
    renderSide();
  }

  function sendGift(b, kind) {
    const me = players[0], bot = players[b];
    if (!bot || !bot.alive || b === 0) return;
    if (kind === 'troops') {
      const n = Math.floor(me.troops * 0.25);
      if (n < 50 * TS) { log(`You need at least ${fmt(200 * TS)} troops to send a quarter as a gift.`); return; }
      me.troops -= n; bot.troops = Math.min(maxTroops(bot), bot.troops + n); bot.favour = (bot.favour || 0) + n / 5 / TS;
      log(`You sent ${fmt(n)} troops to ${bot.name}. They look on you more kindly.`);
    } else {
      if (me.gold < 100 * GS) { log(`A gold gift costs ${fmt(100 * GS)} gold.`); return; }
      me.gold -= 100 * GS; bot.gold += 100 * GS; bot.favour = (bot.favour || 0) + 60;
      log(`You sent ${fmt(100 * GS)} gold to ${bot.name}.`);
    }
    delete bot.lastHit[0];
    Sfx.play('coin'); renderSide();
  }

  // ---------- Right-click menu ----------
  const menuEl = $('ctxMenu');
  function closeMenu() { menuEl.classList.add('hidden'); }
  function openMenu(e, t) {
    if (phase !== 'play' || t < 0) return;
    const o = owner[t], me = players[0], items = [];
    const add = (label, sub, fn, ok = true) => items.push({ label, sub, fn, ok });
    if (o === 0) {
      for (const type of ['city', 'port', 'defence', 'silo']) {
        const why = canBuild(0, type, t);
        add(`Build ${BUILD[type].name.toLowerCase()}`, why || `${fmt(costOf(0, type))} gold`, () => { const err = placeBuilding(0, type, t); log(err || `${BUILD[type].name} built.`); Sfx.play(err ? 'bad' : 'buy'); }, !why);
      }
    } else if (o !== WATER) {
      const name = o === NEUTRAL ? 'wild land' : players[o].name;
      add(`Attack ${name}`, `${$('ratio').value}% of troops`, () => handleClick(e, true), !(o >= 0 && allied(0, o)));
      if (o >= 0) {
        const p = players[o];
        if (!p.band) add(allied(0, o) ? 'Break alliance' : 'Propose alliance', allied(0, o) ? 'They will remember it' : '2½ minutes of peace', () => proposeAlliance(o));
        add('Gift troops', '25% of your army', () => sendGift(o, 'troops'));
        if (!p.band) add('Gift gold', `${fmt(100 * GS)} gold`, () => sendGift(o, 'gold'), me.gold >= 100 * GS);
      }
    }
    if (o !== 0 && o !== WATER) add('Missile strike', countOf(0, 'silo') ? `${fmt(MISSILE_COST)} gold` : 'Needs a silo', () => { const err = fireMissile(0, t); log(err || 'Missile away!'); Sfx.play(err ? 'bad' : 'attack'); }, !!countOf(0, 'silo') && me.gold >= MISSILE_COST);
    if (!items.length) return;
    menuEl.innerHTML = items.map((it, k) => `<button data-k="${k}" ${it.ok ? '' : 'disabled'}><b>${it.label}</b><span>${it.sub}</span></button>`).join('');
    menuEl.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => { closeMenu(); items[+btn.dataset.k].fn(); renderSide(); }));
    const wrap = cv.parentElement.getBoundingClientRect();
    menuEl.classList.remove('hidden');
    const x = Math.min(e.clientX - wrap.left, wrap.width - menuEl.offsetWidth - 6), y = Math.min(e.clientY - wrap.top, wrap.height - menuEl.offsetHeight - 6);
    menuEl.style.left = x + 'px'; menuEl.style.top = y + 'px';
  }
  document.addEventListener('pointerdown', e => { if (!menuEl.contains(e.target)) closeMenu(); });

  // ---------- Camera ----------
  const cam = { z: 1, x: 0, y: 0 };
  function clampCam() {
    cam.z = Math.max(1, Math.min(6, cam.z));
    cam.x = Math.max(0, Math.min(VW - VW / cam.z, cam.x));
    cam.y = Math.max(0, Math.min(VH - VH / cam.z, cam.y));
  }
  function toLogical(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * VW, (e.clientY - r.top) / r.height * VH]; }
  function tileAt(e) {
    const [lx, ly] = toLogical(e);
    const mx = cam.x + lx / cam.z, my = cam.y + ly / cam.z;
    const x = Math.floor(mx / CELL), y = Math.floor(my / CELL);
    return x >= 0 && y >= 0 && x < W && y < H ? y * W + x : -1;
  }

  // ---------- Input ----------
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const [lx, ly] = toLogical(e);
    const mx = cam.x + lx / cam.z, my = cam.y + ly / cam.z;
    cam.z *= Math.exp(-e.deltaY * 0.0015);
    clampCam();
    cam.x = mx - lx / cam.z; cam.y = my - ly / cam.z;
    clampCam();
  }, { passive: false });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  let press = null;
  cv.addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, panning: e.button !== 0 }; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or finished pointer */ } });
  cv.addEventListener('pointermove', e => {
    hoverTile = tileAt(e); renderHover();
    if (!press) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (Math.hypot(dx, dy) > 6) { press.panning = true; press.moved = true; }
    if (press.panning) {
      const r = cv.getBoundingClientRect(), k = VW / r.width / cam.z;
      cam.x = press.cx - dx * k; cam.y = press.cy - dy * k; clampCam();
      cv.style.cursor = 'grabbing';
    }
  });
  cv.addEventListener('pointerup', e => {
    const p = press; press = null; cv.style.cursor = '';
    if (p && !p.moved && e.button === 2) { openMenu(e, tileAt(e)); return; }
    if (p && !p.panning && e.button === 0) handleClick(e);
  });
  cv.addEventListener('mouseleave', () => { hoverTile = -1; renderHover(); });

  function startAt(t) {
    claim(0, t, 4);
    spawnBots();
    phase = 'play';
    Sfx.play('power');
    log('The race for land begins!');
    const cx = t % W * CELL, cy = ((t / W) | 0) * CELL;
    cam.z = 2; cam.x = cx - VW / 4; cam.y = cy - VH / 4; clampCam();
    dirty = true; renderSide();
  }
  function handleClick(e, fromMenu) {
    const t = tileAt(e);
    if (t < 0) return;
    if (phase === 'pick') {
      if (owner[t] !== NEUTRAL || !mainLand[t]) { log('Pick a spot on one of the large landmasses (not the darkened islets).'); return; }
      startAt(t);
      return;
    }
    if (phase !== 'play' || paused) return;
    if (tool && !fromMenu) {
      const err = tool === 'missile' ? fireMissile(0, t) : placeBuilding(0, tool, t);
      if (err) { log(err); Sfx.play('bad'); }
      else { log(tool === 'missile' ? 'Missile away!' : `${BUILD[tool].name} built.`); if (!(window.event && window.event.shiftKey)) setTool(null); }
      renderSide();
      return;
    }
    const o = owner[t];
    if (o >= 0 && o !== 0 && allied(0, o)) { log(`${players[o].name} is your ally. Break the alliance first.`); return; }
    if (o === WATER) { log('Click land on the far shore to send a boat across the water.'); return; }
    if (o === 0) return;
    const ratio = +$('ratio').value / 100;
    const border = borderInfo(0);
    const adjMine = neighbors(t).some(nb => owner[nb] === 0);
    const byLand = border.has(o) && (o >= 0 || mainLand[t] || adjMine);
    if (byLand) {
      if (launch(0, o, players[0].troops * ratio)) { Sfx.play('attack'); log(`Attacking ${o === NEUTRAL ? 'wild land' : players[o].name}...`); }
      return;
    }
    if (!neighbors(t).some(nb => owner[nb] === WATER)) { log('That land is not next to your border or a coast.'); return; }
    if (boats.filter(b => b.a === 0).length >= MAX_BOATS) { log(`You already have ${MAX_BOATS} boats at sea.`); return; }
    if (sendBoat(0, t, players[0].troops * ratio)) log(`A boat sets sail for ${o === NEUTRAL ? 'the far shore' : players[o].name}.`);
    else log('No sea route from your coast, or not enough troops (20+).');
  }
  $('ratio').addEventListener('input', e => { $('ratioLabel').textContent = e.target.value + '%'; });
  $('pauseBtn').addEventListener('click', () => { paused = !paused; $('pauseBtn').textContent = paused ? 'Resume' : 'Pause'; });
  // ---------- Setup menu ----------
  const menu = $('setupMenu');
  function openSetup() {
    phase = 'setup'; closeMenu();
    menu.classList.remove('hidden'); $('overlay').classList.add('hidden');
    const lay = document.querySelector('.fr-layout'); if (lay) lay.classList.add('in-setup');
    cam.z = 1; cam.x = cam.y = 0;
    generateMap(); players = []; attacks = []; boats = []; buildings = []; missiles = []; dirty = true;
  }
  $('restartBtn').addEventListener('click', openSetup);
  $('overlayBtn').addEventListener('click', openSetup);
  try { Object.assign(S, JSON.parse(localStorage.getItem('arcadeshelf.frontier.setup')) || {}); } catch (e) { /* ignore */ }
  if (![5, 12, 24, 40].includes(+S.nations)) S.nations = 12;
  if (![0, 16, 40, 80].includes(+S.bands)) S.bands = 16;
  if (!MAPS[S.map]) S.map = 'world';
  $('playerName').value = S.name === 'You' ? '' : S.name;
  $('swatches').innerHTML = SWATCHES.map((c, k) => `<button class="swatch" data-k="${k}" style="background:rgb(${c})" aria-label="Colour ${k + 1}"></button>`).join('');
  $('mapCards').innerHTML = Object.entries(MAPS).map(([id, m]) => `<button class="map-card" data-map="${id}"><b>${m.name}</b><span>${m.blurb}</span></button>`).join('');
  function syncMenu() {
    document.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', +b.dataset.k === S.color));
    document.querySelectorAll('.map-card').forEach(b => b.classList.toggle('on', b.dataset.map === S.map));
    $('rerollBtn').style.visibility = S.map === 'world' ? 'hidden' : '';
    document.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(S[g.dataset.key]) === b.dataset.v)));
  }
  syncMenu();
  menu.addEventListener('click', e => {
    const sw = e.target.closest('.swatch'), mc = e.target.closest('.map-card'), sg = e.target.closest('.seg button');
    if (sw) S.color = +sw.dataset.k;
    if (mc && mc.dataset.map !== S.map) { S.map = mc.dataset.map; generateMap(); dirty = true; }
    if (sg) { const key = sg.parentElement.dataset.key; S[key] = key === 'start' ? sg.dataset.v : +sg.dataset.v; }
    syncMenu();
  });
  $('playerName').addEventListener('input', e => { S.name = e.target.value.trim().slice(0, 18) || 'You'; });
  $('rerollBtn').addEventListener('click', () => { generateMap(); dirty = true; });
  $('startBtn').addEventListener('click', () => {
    try { localStorage.setItem('arcadeshelf.frontier.setup', JSON.stringify(S)); } catch (e) { /* ignore */ }
    WIN_SHARE = S.win;
    if (!generateMap.fresh) generateMap();
    generateMap.fresh = false;
    setupPlayers(); attacks = []; boats = []; elapsed = 0; paused = false; $('pauseBtn').textContent = 'Pause';
    $('log').innerHTML = '';
    menu.classList.add('hidden');
    const lay = document.querySelector('.fr-layout'); if (lay) lay.classList.remove('in-setup');
    if (S.start === 'random') {
      let t = -1;
      for (let k = 0; k < 2000 && t < 0; k++) { const c = Math.floor(Math.random() * N); if (mainLand[c] && owner[c] === NEUTRAL && terr[c] < 2) t = c; }
      startAt(t);
    } else {
      phase = 'pick';
      log('Click a spot on one of the large landmasses to found your realm.');
    }
    renderSide();
  });
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const r = $('ratio');
    if (e.key === '[' || e.key === '-') { r.value = Math.max(5, +r.value - 5); r.dispatchEvent(new Event('input')); }
    if (e.key === ']' || e.key === '=') { r.value = Math.min(100, +r.value + 5); r.dispatchEvent(new Event('input')); }
    const step = 40 / cam.z;
    if (e.key === 'ArrowLeft' || e.key === 'a') cam.x -= step;
    if (e.key === 'ArrowRight' || e.key === 'd') cam.x += step;
    if (e.key === 'ArrowUp' || e.key === 'w') cam.y -= step;
    if (e.key === 'ArrowDown' || e.key === 's') cam.y += step;
    if (e.key.startsWith('Arrow')) e.preventDefault();
    if (e.key === ' ' && phase === 'play') { e.preventDefault(); $('pauseBtn').click(); }
    if (e.key === 'Escape') setTool(null);
    const hot = { 1: 'city', 2: 'port', 3: 'defence', 4: 'silo', 5: 'missile' }[e.key];
    if (hot && phase === 'play') setTool(tool === hot ? null : hot);
    clampCam();
  });

  function setTool(t) {
    tool = t;
    document.querySelectorAll('.tool').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
    cv.style.cursor = t ? 'cell' : '';
  }
  document.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => setTool(tool === b.dataset.tool ? null : b.dataset.tool)));
  $('board').addEventListener('pointerdown', e => { const btn = e.target.closest('[data-ally]'); if (btn) proposeAlliance(+btn.dataset.ally); });

  function showOverlay(title, text, btn) {
    btn = btn || 'New game';
    $('ovTitle').textContent = title; $('ovText').textContent = text; $('overlayBtn').textContent = btn;
    $('overlay').classList.remove('hidden');
  }
  function log(msg) {
    const d = document.createElement('div'); d.textContent = msg;
    const l = $('log'); l.prepend(d);
    while (l.children.length > 30) l.lastChild.remove();
  }

  // ---------- Rendering ----------
  const trim = (v, d) => v.toFixed(d).replace(/\.0+$/, '');
  const fmt = n => (n >= 1e9 ? trim(n / 1e9, 2) + 'B' : n >= 1e6 ? trim(n / 1e6, 2) + 'M' : n >= 1e5 ? Math.round(n / 1000) + 'k' : n >= 1000 ? trim(n / 1000, 1) + 'k' : Math.floor(n) + '');
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

  // Paints the terrain once per map as flat pixels: one pixel per tile, banded by height, with a little per-tile grain.
  function buildTerrain() {
    terrainCanvas.width = W; terrainCanvas.height = H;
    const tctx = terrainCanvas.getContext('2d');
    const im = tctx.createImageData(W, H), d = im.data;
    const grain = i => (((i * 2654435761) >>> 0) % 13 - 6) / 100; // fixed per tile, so the map doesn't shimmer
    for (let i = 0; i < N; i++) {
      const h = elev[i], g = 1 + grain(i);
      let c;
      if (owner[i] === WATER) {
        const depth = seaLevel - h, coast = neighbors(i).some(nb => owner[nb] !== WATER);
        c = coast ? [70, 128, 178] : depth < 0.05 ? [52, 104, 160] : depth < 0.13 ? [40, 84, 140] : [30, 64, 118];
      } else {
        const t = terr[i];
        if (t === 0) c = h < seaLevel + (hillLevel - seaLevel) * 0.12 ? [196, 184, 132] : h < seaLevel + (hillLevel - seaLevel) * 0.55 ? [104, 160, 80] : [88, 142, 70];
        else if (t === 1) c = h < (hillLevel + mountLevel) / 2 ? [138, 150, 92] : [150, 134, 96];
        else c = h < mountLevel + (maxElev - mountLevel) * 0.45 ? [128, 118, 110] : [228, 228, 234];
        if (S.map === 'world') { const lat = Math.abs(latOf((i / W) | 0)); if (lat > 60) c = mix(c, [232, 238, 242], lat > 70 ? 0.85 : 0.45); }
      }
      const k = i * 4;
      d[k] = c[0] * g; d[k + 1] = c[1] * g; d[k + 2] = c[2] * g; d[k + 3] = 255;
    }
    tctx.putImageData(im, 0, 0);
  }

  let centroids = [];
  function rebuildTerritory() {
    const d = img.data;
    const sx = new Float64Array(players.length), sy = new Float64Array(players.length);
    for (let i = 0; i < N; i++) {
      const o = owner[i], k = i * 4;
      if (o >= 0) {
        const c = players[o].color, x = i % W;
        // Edge tiles are drawn solid and darker, so borders read as a pixel outline.
        const edge = (x > 0 && owner[i - 1] !== o) || (x < W - 1 && owner[i + 1] !== o) || (i >= W && owner[i - W] !== o) || (i < N - W && owner[i + W] !== o);
        if (edge) { d[k] = c[0] * 0.62; d[k + 1] = c[1] * 0.62; d[k + 2] = c[2] * 0.62; d[k + 3] = 255; }
        else { d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 140; }
        sx[o] += i % W; sy[o] += (i / W) | 0;
      } else if (o === NEUTRAL && !mainLand[i] && phase === 'pick') { d[k] = 0; d[k + 1] = 0; d[k + 2] = 0; d[k + 3] = 70; }
      else d[k + 3] = 0;
    }
    offCtx.putImageData(img, 0, 0);
    centroids = players.map((p, i) => (p.tiles ? [sx[i] / p.tiles, sy[i] / p.tiles] : null));
    dirty = false;
  }

  function render() {
    if (!owner) return;
    if (dirty) rebuildTerritory();
    ctx.setTransform(HiDPI.ratio(), 0, 0, HiDPI.ratio(), 0, 0);
    ctx.clearRect(0, 0, VW, VH);
    ctx.save();
    ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
    ctx.imageSmoothingEnabled = false; // pixel map: keep every tile a crisp square
    ctx.drawImage(terrainCanvas, 0, 0, VW, VH);
    ctx.drawImage(off, 0, 0, VW, VH);

    // Boats
    for (const b of boats) {
      const f = Math.min(b.pos, b.path.length - 1), k = Math.floor(f), t = f - k;
      const p0 = b.path[k], p1 = b.path[Math.min(k + 1, b.path.length - 1)];
      const x = (lerp(p0 % W, p1 % W, t) + 0.5) * CELL, y = (lerp((p0 / W) | 0, (p1 / W) | 0, t) + 0.5) * CELL;
      const ang = Math.atan2(((p1 / W) | 0) - ((p0 / W) | 0), (p1 % W) - (p0 % W));
      // Dotted wake to the destination
      ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1;
      const end = b.path[b.path.length - 1];
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo((end % W + 0.5) * CELL, (((end / W) | 0) + 0.5) * CELL); ctx.stroke(); ctx.setLineDash([]);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = `rgb(${players[b.a].color})`; ctx.strokeStyle = '#111'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -4); ctx.lineTo(-3, 0); ctx.lineTo(-5, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.font = 'bold 8px system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.fillText(fmt(b.troops), x, y - 7);
    }

    // Defence ranges for the hovered or selected tool
    if (tool === 'defence' || hoverTile >= 0 && buildings.some(b => b.type === 'defence' && b.tile === hoverTile)) {
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1 / cam.z;
      for (const b of buildings) if (b.type === 'defence' && b.owner === 0) { ctx.beginPath(); ctx.arc((b.tile % W + 0.5) * CELL, (((b.tile / W) | 0) + 0.5) * CELL, DEF_R * CELL, 0, Math.PI * 2); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    // Missiles fly on an arc with a smoke trail
    for (const m of missiles) {
      const f = Math.min(1, (elapsed - m.t0 + (performance.now() - lastTickAt)) / m.dur);
      const x0 = (m.from % W + 0.5) * CELL, y0 = (((m.from / W) | 0) + 0.5) * CELL, x1 = (m.to % W + 0.5) * CELL, y1 = (((m.to / W) | 0) + 0.5) * CELL;
      const lift = Math.hypot(x1 - x0, y1 - y0) * 0.35;
      const pt = k => [lerp(x0, x1, k), lerp(y0, y1, k) - Math.sin(k * Math.PI) * lift];
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let k = Math.max(0, f - 0.3); k <= f; k += 0.02) { const [x, y] = pt(k); k <= Math.max(0, f - 0.3) ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke();
      const [mx, my] = pt(f);
      ctx.fillStyle = '#ff5b3a'; ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,80,60,.8)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x1, y1, MISSILE_RADIUS * CELL, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const b of blasts) {
      b.t += 1 / 60;
      const x = (b.tile % W + 0.5) * CELL, y = (((b.tile / W) | 0) + 0.5) * CELL, k = Math.min(1, b.t / 0.8);
      ctx.fillStyle = `rgba(255,${180 - k * 120},60,${0.8 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(x, y, MISSILE_RADIUS * CELL * (0.4 + k), 0, Math.PI * 2); ctx.fill();
    }
    blasts = blasts.filter(b => b.t < 0.8);

    // Spawn preview
    if (phase === 'pick' && hoverTile >= 0) {
      const ok = owner[hoverTile] === NEUTRAL && mainLand[hoverTile];
      ctx.strokeStyle = ok ? '#fff' : '#f87171'; ctx.lineWidth = 2 / cam.z;
      ctx.beginPath(); ctx.arc((hoverTile % W + 0.5) * CELL, (((hoverTile / W) | 0) + 0.5) * CELL, 3.5 * CELL, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    // Building icons (screen space, so they stay sharp)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const iconSize = Math.max(12, Math.min(24, 7 * cam.z));
    for (const b of buildings) {
      const x = ((b.tile % W + 0.5) * CELL - cam.x) * cam.z, y = ((((b.tile / W) | 0) + 0.5) * CELL - cam.y) * cam.z;
      if (x < -20 || y < -20 || x > VW + 20 || y > VH + 20) continue;
      ctx.fillStyle = `rgb(${players[b.owner].color.map(v => v * 0.45 | 0)})`;
      ctx.strokeStyle = `rgb(${players[b.owner].color})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, iconSize * 0.72, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = `${iconSize}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.fillText(BUILD[b.type].icon, x, y + 1);
    }
    // Labels drawn in screen space so text stays sharp at every zoom.
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    players.forEach((p, i) => {
      if (!p.alive || !p.tiles || !centroids[i]) return;
      const x = ((centroids[i][0] + 0.5) * CELL - cam.x) * cam.z, y = ((centroids[i][1] + 0.5) * CELL - cam.y) * cam.z;
      if (x < -50 || y < -50 || x > VW + 50 || y > VH + 50) return;
      // Size the label to the territory on screen; skip it if the name would spill far outside (your own label always shows).
      const side = Math.sqrt(p.tiles) * CELL * cam.z, size = Math.max(9, Math.min(30, side * 0.24));
      if (i !== 0 && p.name.length * size * 0.55 > side * 1.7) return;
      ctx.font = `800 ${size}px system-ui, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.fillStyle = '#fff';
      ctx.strokeText(p.name, x, y - size * 0.55); ctx.fillText(p.name, x, y - size * 0.55);
      ctx.font = `600 ${size * 0.8}px system-ui, sans-serif`;
      ctx.strokeText(fmt(p.troops), x, y + size * 0.45); ctx.fillText(fmt(p.troops), x, y + size * 0.45);
    });
    if (cam.z > 1.01) {
      ctx.font = '600 12px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.7)';
      ctx.fillText(`Zoom ${cam.z.toFixed(1)}×`, 10, VH - 12);
    }
    if (paused) { ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, 0, VW, VH); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 40px system-ui'; ctx.fillText('PAUSED', VW / 2, VH / 2); }
  }

  function renderSide() {
    if (!players.length) return;
    const me = players[0];
    const outgoing = attacks.filter(a => a.a === 0).reduce((s, a) => s + a.troops, 0) + boats.filter(b => b.a === 0).reduce((s, b) => s + b.troops, 0);
    document.querySelectorAll('.tool').forEach(btn => {
      const t = btn.dataset.tool, c = t === 'missile' ? MISSILE_COST : costOf(0, t);
      const ok = me.gold >= c && (t !== 'missile' || countOf(0, 'silo'));
      btn.querySelector('.cost').textContent = fmt(c);
      btn.classList.toggle('poor', !ok);
    });
    $('you').innerHTML = `Gold: <b>${fmt(me.gold)}</b> (+${fmt(GS * (0.5 + me.tiles * 0.004 + countOf(0, 'port') * 1.5 + countOf(0, 'city') * 0.5))}/s)<br>Troops: <b>${fmt(me.troops)}</b> / ${fmt(maxTroops(me))}<br>Territory: <b>${me.tiles}</b> tiles (${(me.tiles / landCount * 100).toFixed(1)}%)<br>Troops attacking: ${fmt(outgoing)} · boats at sea: ${boats.filter(b => b.a === 0).length}/${MAX_BOATS}<br>Goal: ${Math.round(WIN_SHARE * 100)}% of all land`;
    const order = players.map((p, i) => ({ p, i })).sort((a, b) => b.p.tiles - a.p.tiles);
    const shown = order.filter(({ p, i }) => i === 0 || !p.band || p.alive).slice(0, 14);
    $('board').innerHTML = shown.map(({ p, i }) => `<li class="${p.alive ? '' : 'dead'} ${i === 0 ? 'me' : ''}"><span class="sw" style="background:rgb(${p.color})"></span>${p.name}${allied(0, i) ? ' 🤝' : ''}: ${(p.tiles / landCount * 100).toFixed(1)}% · ${fmt(p.troops)}${i && p.alive && !p.band && phase === 'play' ? `<button class="ally-btn" data-ally="${i}">${allied(0, i) ? 'Break' : 'Ally'}</button>` : ''}</li>`).join('');
  }

  function renderHover() {
    const el = $('hover');
    if (hoverTile < 0 || !owner) { el.textContent = ''; return; }
    const o = owner[hoverTile];
    if (o === WATER) { el.textContent = 'Water: cross it by clicking land on the far shore'; return; }
    const tname = ['Plains (cost ×1)', 'Hills (cost ×1.6)', 'Mountains (cost ×2.6)'][terr[hoverTile]];
    if (o === NEUTRAL) el.textContent = `Wild land · ${tname}${mainLand[hoverTile] ? '' : ' · island (reach it by boat)'}`;
    const bld = buildings.find(b => b.tile === hoverTile);
    if (bld) { el.textContent = `${players[bld.owner].name}'s ${BUILD[bld.type].name}: ${BUILD[bld.type].desc}`; return; }
    else if (o >= 0) { const p = players[o]; el.textContent = `${p.name}${allied(0, o) ? ' (ally)' : ''} · ${tname} · ${fmt(p.troops)} troops over ${p.tiles} tiles`; }
  }

  // Read-only hooks for automated checks.
  window.__frontier = { S, openMenu, sendGift, get WIN_SHARE() { return WIN_SHARE; }, get players() { return players; }, get buildings() { return buildings; }, get missiles() { return missiles; }, placeBuilding, fireMissile, proposeAlliance, allied, get boats() { return boats; }, get phase() { return phase; }, cam, sendBoat, get owner() { return owner; }, W, H };

  // Show a live map behind the setup menu.
  openSetup();
  tickTimer = setInterval(tick, TICK);
  (function frame() { render(); requestAnimationFrame(frame); })();
})();
