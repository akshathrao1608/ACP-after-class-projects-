// Ships: transport boats for landings, trade ships between harbors, and warships that patrol and fight.
// Ships sail on a coarse water grid (one cell per COARSE×COARSE tiles) using breadth-first search.
import { Game, type Player, type Ship } from './game.ts';
import { botHooks } from './bots.ts';
import { COARSE, BOAT_MAX, BOAT_SPEED, WARSHIP_COST, WARSHIP_RANGE, WARSHIP_PATROL, WARSHIP_HP, TRADE_EVERY } from './constants.ts';
import { owned } from './economy.ts';

export const cellOf = (g: Game, t: number) => Math.floor(g.y(t) / COARSE) * g.map.cw + Math.floor(g.x(t) / COARSE);
export const cellCentre = (g: Game, c: number): [number, number] => [(c % g.map.cw) * COARSE + COARSE / 2, Math.floor(c / g.map.cw) * COARSE + COARSE / 2];

/** The navigable cell nearest to a coastal tile, or -1. */
export function waterCellNear(g: Game, t: number): number {
  const { cw, ch, water } = g.map;
  const c = cellOf(g, t), cx = c % cw, cy = Math.floor(c / cw);
  let best = -1, bd = Infinity;
  const [tx, ty] = [g.x(t), g.y(t)];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = cx + dx, y = cy + dy;
    if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
    const n = y * cw + x;
    if (!water[n]) continue;
    const [mx, my] = cellCentre(g, n), d = (mx - tx) ** 2 + (my - ty) ** 2;
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}

// Search buffers are reused per map (a visit stamp replaces clearing), and finished routes are cached.
// Both only save work: a route is a pure function of the map and its two ends, so results are unchanged.
const scratch = new WeakMap<object, { prev: Int32Array; seen: Uint32Array; q: Int32Array; gen: number; routes: Map<number, number[]> }>();

/** Shortest water path between two cells (8-way, no corner cutting). Empty if unreachable. */
export function seaPath(g: Game, from: number, to: number, maxCells = Infinity): number[] {
  const { cw, ch, water, body } = g.map;
  if (from < 0 || to < 0 || body[from] !== body[to] || body[from] < 0) return [];
  if (from === to) return [from];
  let sc = scratch.get(g.map);
  if (!sc) { sc = { prev: new Int32Array(cw * ch), seen: new Uint32Array(cw * ch), q: new Int32Array(cw * ch), gen: 0, routes: new Map() }; scratch.set(g.map, sc); }
  const key = from * cw * ch + to;
  if (maxCells === Infinity) { const hit = sc.routes.get(key); if (hit) return [...hit]; }
  const { prev, seen, q } = sc;
  const gen = ++sc.gen;
  let qh = 0, qt = 0;
  q[qt++] = from; prev[from] = from; seen[from] = gen;
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
  while (qh < qt) {
    const c = q[qh++];
    if (c === to) break;
    if (qh > maxCells) return [];
    const x = c % cw, y = (c / cw) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
      const n = ny * cw + nx;
      if (!water[n] || seen[n] === gen) continue;
      if (k >= 4 && (!water[y * cw + nx] || !water[ny * cw + x])) continue; // don't slip between two land corners
      prev[n] = c; seen[n] = gen; q[qt++] = n;
    }
  }
  if (seen[to] !== gen) return [];
  const path: number[] = [];
  for (let c = to; c !== from; c = prev[c]) path.push(c);
  path.push(from);
  path.reverse();
  if (maxCells === Infinity) { if (sc.routes.size > 4000) sc.routes.clear(); sc.routes.set(key, path); return [...path]; }
  return path;
}

/** The player's coastal tile best placed to sail to `dest` (same sea, nearest). */
export function launchTile(g: Game, p: Player, dest: number): number {
  const dc = waterCellNear(g, dest);
  if (dc < 0) return -1;
  const sea = g.map.body[dc];
  let best = -1, bd = Infinity, k = 0;
  for (const t of p.border) {
    if (k++ > 20000) break;
    if (!g.coastal(t)) continue;
    const c = waterCellNear(g, t);
    if (c < 0 || g.map.body[c] !== sea) continue;
    const d = g.dist2(t, dest);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

export function sendBoat(g: Game, p: Player, dest: number, troops: number): boolean {
  if (g.spawning || !p.alive || dest < 0 || dest >= g.owner.length || !g.land(dest) || !g.coastal(dest)) return false;
  const o = g.owner[dest];
  if (o === p.id || g.allied(p.id, o)) return false;
  if (g.ships.filter(s => s.owner === p.id && s.kind === 'transport').length >= BOAT_MAX) return false;
  troops = Math.min(troops, p.troops);
  if (troops < 10) return false;
  const from = launchTile(g, p, dest);
  if (from < 0) return false;
  const path = seaPath(g, waterCellNear(g, from), waterCellNear(g, dest));
  if (!path.length) return false;
  p.troops -= troops;
  g.ships.push({ id: g.nextId++, kind: 'transport', owner: p.id, path, step: 0, cell: path[0], troops, dest, toHarbor: 0, fromHarbor: 0, hp: 1, home: from });
  if (o && g.players[o].kind !== 'tribe') g.event('boat', `${p.name} is sailing for ${g.players[o].name}`, [p.id, o], dest);
  return true;
}

export function buildWarship(g: Game, p: Player, harborTile: number): boolean {
  const sid = g.structAt.get(harborTile);
  const h = sid !== undefined ? g.structures.find(s => s.id === sid) : undefined;
  if (!h || h.type !== 'harbor' || h.owner !== p.id || p.gold < WARSHIP_COST) return false;
  const c = waterCellNear(g, harborTile);
  if (c < 0) return false;
  p.gold -= WARSHIP_COST;
  g.ships.push({ id: g.nextId++, kind: 'warship', owner: p.id, path: [c], step: 0, cell: c, troops: 0, dest: -1, toHarbor: 0, fromHarbor: h.id, hp: WARSHIP_HP, home: harborTile });
  return true;
}

function land(g: Game, s: Ship) {
  const p = g.players[s.owner];
  if (!p.alive) return;
  const o = g.owner[s.dest];
  if (o === p.id || g.allied(p.id, o)) { p.troops += s.troops; return; }
  // Take the beach first, then push inland from it.
  const cost = g.tileCost(p, s.dest);
  if (s.troops <= cost) { g.event('landing', `${p.name}'s landing was thrown back`, [p.id, o], s.dest); return; }
  s.troops -= cost;
  g.setOwner(s.dest, p.id);
  g.attackFrom(p.id, s.dest, o, s.troops);
  if (o) { const d = g.players[o]; if (d.tiles === 0) g.eliminate(d, p); }
}

function tradeValue(len: number) { return 4000 + len * COARSE * 10; }

function moveShips(g: Game) {
  for (const s of [...g.ships]) {
    if (!g.players[s.owner].alive) { g.ships.splice(g.ships.indexOf(s), 1); continue; }
    if (s.kind === 'warship') { patrol(g, s); continue; }
    s.step = Math.min(s.path.length - 1, s.step + BOAT_SPEED);
    s.cell = s.path[s.step];
    if (s.step < s.path.length - 1) continue;
    g.ships.splice(g.ships.indexOf(s), 1);
    if (s.kind === 'transport') land(g, s);
    else {
      const to = g.structures.find(q => q.id === s.toHarbor), from = g.structures.find(q => q.id === s.fromHarbor);
      if (!to || !from || to.type !== 'harbor' || embargoed(g, s.owner, to.owner)) continue;
      const v = tradeValue(s.path.length);
      g.players[s.owner].gold += v;
      g.players[to.owner].gold += v;
    }
  }
}

export function embargoed(g: Game, a: number, b: number) {
  return g.players[a].embargo.includes(b) || g.players[b].embargo.includes(a);
}

function launchTrade(g: Game) {
  const harbors = g.structures.filter(s => s.type === 'harbor');
  if (harbors.length < 2) return;
  for (const h of harbors) {
    if (!g.rng.chance(1 / TRADE_EVERY)) continue;
    const p = g.players[h.owner];
    if (!p.alive || g.ships.filter(s => s.owner === p.id && s.kind === 'trade').length >= owned(g, p.id, 'harbor') * 2) continue;
    const c = waterCellNear(g, h.tile);
    if (c < 0) continue;
    const partners = harbors.filter(o => o.owner !== h.owner && !embargoed(g, h.owner, o.owner) && g.players[o.owner].alive);
    if (!partners.length) continue;
    const to = partners[g.rng.int(partners.length)];
    const tc = waterCellNear(g, to.tile);
    const path = seaPath(g, c, tc);
    if (path.length < 3) continue;
    g.ships.push({ id: g.nextId++, kind: 'trade', owner: h.owner, path, step: 0, cell: c, troops: 0, dest: to.tile, toHarbor: to.id, fromHarbor: h.id, hp: 1, home: h.tile });
  }
}

function patrol(g: Game, s: Ship) {
  // Engage the nearest hostile ship in range; otherwise keep wandering near home.
  const rc = Math.ceil(WARSHIP_RANGE / COARSE);
  const sx = s.cell % g.map.cw, sy = Math.floor(s.cell / g.map.cw);
  let target: Ship | null = null, bd = Infinity;
  for (const o of g.ships) {
    if (o === s || o.owner === s.owner || g.allied(o.owner, s.owner)) continue;
    const dx = (o.cell % g.map.cw) - sx, dy = Math.floor(o.cell / g.map.cw) - sy, d = dx * dx + dy * dy;
    if (d <= rc * rc && d < bd) { bd = d; target = o; }
  }
  if (target && g.tick % 5 === 0) {
    const me = g.players[s.owner], them = g.players[target.owner];
    if (target.kind === 'warship') { target.hp--; s.hp -= g.rng.chance(0.5) ? 1 : 0; }
    else target.hp = 0;
    if (target.hp <= 0) {
      g.ships.splice(g.ships.indexOf(target), 1);
      const [x, y] = cellCentre(g, target.cell);
      if (target.kind === 'trade') { me.gold += tradeValue(target.path.length) / 2; g.event('sunk', `${me.name} seized a trade ship from ${them.name}`, [me.id, them.id], g.idx(Math.min(g.W - 1, x), Math.min(g.H - 1, y))); }
      else g.event('sunk', `${me.name} sank a ${target.kind === 'warship' ? 'warship' : 'transport'} of ${them.name}`, [me.id, them.id], g.idx(Math.min(g.W - 1, x), Math.min(g.H - 1, y)));
    }
    if (s.hp <= 0) { g.ships.splice(g.ships.indexOf(s), 1); return; }
  }
  if (s.step < s.path.length - 1) { s.step++; s.cell = s.path[s.step]; return; }
  if (!g.rng.chance(0.08)) return; // pause between legs
  const home = waterCellNear(g, s.home);
  if (home < 0) return;
  const R = Math.ceil(WARSHIP_PATROL / COARSE), hx = home % g.map.cw, hy = Math.floor(home / g.map.cw);
  for (let k = 0; k < 10; k++) {
    const x = hx + g.rng.int(2 * R + 1) - R, y = hy + g.rng.int(2 * R + 1) - R;
    if (x < 0 || y < 0 || x >= g.map.cw || y >= g.map.ch) continue;
    const c = y * g.map.cw + x;
    if (!g.map.water[c] || g.map.body[c] !== g.map.body[s.cell]) continue;
    const path = seaPath(g, s.cell, c, 6000);
    if (path.length > 1) { s.path = path; s.step = 0; return; }
  }
}

Game.systems.push({
  name: 'naval',
  tick(g) { launchTrade(g); moveShips(g); },
  intent(g, it) {
    const p = g.players[it.pid];
    if (it.type === 'boat') return sendBoat(g, p, it.tile, p.troops * Math.max(0, Math.min(1, it.ratio)));
    if (it.type === 'warship') return buildWarship(g, p, it.tile);
    return undefined;
  },
});

// Bots: sail when boxed in (mariners also when they simply see a weak coast), and keep a couple of warships.
botHooks.naval = (g, p, landlocked) => {
  const mariner = p.personality === 'mariner';
  if (mariner && p.gold > WARSHIP_COST * 2 && g.ships.filter(s => s.owner === p.id && s.kind === 'warship').length < 2) {
    const h = g.structures.find(s => s.owner === p.id && s.type === 'harbor');
    if (h) buildWarship(g, p, h.tile);
  }
  if (!landlocked && !mariner) return;
  if (g.ships.filter(s => s.owner === p.id && s.kind === 'transport').length >= (mariner ? 2 : 1)) return;
  if (p.troops < g.cap(p) * 0.4) return;
  let best = -1, bestScore = -Infinity;
  for (let k = 0; k < 120; k++) {
    const t = g.rng.int(g.owner.length);
    if (!g.land(t) || !g.coastal(t)) continue;
    const o = g.owner[t];
    if (o === p.id || g.allied(p.id, o)) continue;
    const strength = o ? g.players[o].troops / Math.max(1, g.players[o].tiles) : 2;
    const score = -strength - Math.sqrt(g.dist2(t, Math.round(p.sumY / p.tiles) * g.W + Math.round(p.sumX / p.tiles))) * 0.05;
    if (score > bestScore) { bestScore = score; best = t; }
  }
  if (best >= 0) sendBoat(g, p, best, p.troops * 0.35);
};
