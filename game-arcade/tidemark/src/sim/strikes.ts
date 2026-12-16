// Late game: long-range strikes launched from rocket sites. A strike flies for a few seconds,
// can be shot down by enemy interceptor batteries on the way down, and on impact clears all land
// within its blast radius, destroys buildings and ships there and kills troops.
import { Game, type Player } from './game.ts';
import { botHooks } from './bots.ts';
import { STRIKES, BATTERY_RADIUS, BATTERY_RELOAD, BATTERY_HIT, COARSE, type StrikeType } from './constants.ts';

export function strikeProblem(g: Game, p: Player, tile: number, kind: StrikeType): string | null {
  if (g.spawning) return 'Not during the opening.';
  if (!g.land(tile)) return 'Strikes must land on land.';
  const o = g.owner[tile];
  if (o === p.id) return 'That is your own land.';
  if (g.allied(p.id, o)) return 'That is an ally.';
  if (!g.structures.some(s => s.owner === p.id && s.type === 'rocket')) return 'Build a rocket site first.';
  if (p.gold < STRIKES[kind].cost) return 'Not enough gold.';
  return null;
}

export function launch(g: Game, p: Player, tile: number, kind: StrikeType): boolean {
  if (strikeProblem(g, p, tile, kind)) return false;
  let from = -1, bd = Infinity;
  for (const s of g.structures) if (s.owner === p.id && s.type === 'rocket') { const d = g.dist2(s.tile, tile); if (d < bd) { bd = d; from = s.tile; } }
  p.gold -= STRIKES[kind].cost;
  const dur = Math.max(15, Math.ceil(Math.sqrt(bd) / STRIKES[kind].speed) + 10);
  g.strikes.push({ id: g.nextId++, kind, owner: p.id, from, to: tile, t: 0, dur });
  const o = g.owner[tile];
  g.event('launch', `${p.name} launched a ${STRIKES[kind].name.toLowerCase()}${o ? ` at ${g.players[o].name}` : ''}!`, o ? [p.id, o] : [p.id], tile);
  return true;
}

function impact(g: Game, owner: number, kind: StrikeType, tile: number) {
  const R = STRIKES[kind].radius, cx = g.x(tile), cy = g.y(tile);
  const lost = new Map<number, number>();
  for (let y = Math.max(0, cy - R); y <= Math.min(g.H - 1, cy + R); y++) {
    for (let x = Math.max(0, cx - R); x <= Math.min(g.W - 1, cx + R); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > R * R) continue;
      const t = y * g.W + x, o = g.owner[t];
      if (!o) continue;
      lost.set(o, (lost.get(o) ?? 0) + 1);
      g.setOwner(t, 0); // also destroys any building on the tile
    }
  }
  // Ships caught in the blast sink.
  g.ships = g.ships.filter(s => {
    const sx = (s.cell % g.map.cw) * COARSE + COARSE / 2, sy = Math.floor(s.cell / g.map.cw) * COARSE + COARSE / 2;
    return (sx - cx) * (sx - cx) + (sy - cy) * (sy - cy) > R * R;
  });
  const by = g.players[owner];
  const hit: number[] = [];
  for (const [o, n] of lost) {
    const p = g.players[o];
    // Troops die in proportion to the land lost (more, since the blast hits where they stand).
    const share = n / Math.max(1, p.tiles + n);
    p.troops = Math.max(0, p.troops * (1 - Math.min(0.9, share * 1.5)));
    hit.push(o);
    if (p.tiles === 0 && p.alive) g.eliminate(p, o === owner ? null : by);
  }
  const names = hit.filter(o => o !== owner).map(o => g.players[o].name);
  g.event('impact', `${by.name}'s ${STRIKES[kind].name.toLowerCase()} struck${names.length ? ' ' + names.slice(0, 3).join(', ') : ' empty land'} r=${R}`, [owner, ...hit], tile);
}

Game.systems.push({
  name: 'strikes',
  tick(g) {
    for (const s of [...g.strikes]) {
      s.t++;
      const k = s.t / s.dur;
      // On the way down, enemy batteries in range get one shot each per reload.
      if (k > 0.5) {
        const px = g.x(s.from) + (g.x(s.to) - g.x(s.from)) * k, py = g.y(s.from) + (g.y(s.to) - g.y(s.from)) * k;
        let shotDown = false;
        for (const b of g.structures) {
          if (b.type !== 'battery' || b.owner === s.owner || g.allied(b.owner, s.owner) || b.reload > g.tick) continue;
          const dx = g.x(b.tile) - px, dy = g.y(b.tile) - py;
          if (dx * dx + dy * dy > BATTERY_RADIUS * BATTERY_RADIUS) continue;
          b.reload = g.tick + BATTERY_RELOAD;
          if (g.rng.chance(BATTERY_HIT)) {
            shotDown = true;
            g.event('intercept', `${g.players[b.owner].name} shot down a ${STRIKES[s.kind].name.toLowerCase()} from ${g.players[s.owner].name}`, [b.owner, s.owner], g.idx(Math.round(px), Math.round(py)));
            break;
          }
        }
        if (shotDown) { g.strikes.splice(g.strikes.indexOf(s), 1); continue; }
      }
      if (s.t >= s.dur) { g.strikes.splice(g.strikes.indexOf(s), 1); impact(g, s.owner, s.kind, s.to); }
    }
  },
  intent(g, it) {
    if (it.type !== 'strike') return undefined;
    return launch(g, g.players[it.pid], it.tile, it.kind);
  },
});

// Bots with a rocket site fire at the leader (or whoever is hurting them) when they can afford it.
botHooks.strikes = (g, p, contacts) => {
  if (!g.structures.some(s => s.owner === p.id && s.type === 'rocket')) return;
  const kind: StrikeType = p.gold > STRIKES.hammer.cost * 1.1 ? 'hammer' : 'shell';
  if (p.gold < STRIKES[kind].cost * 1.1 || !g.rng.chance(p.personality === 'raider' ? 0.3 : 0.15)) return;
  let target = 0, best = 0;
  for (let i = 1; i < g.players.length; i++) {
    const o = g.players[i];
    if (!o.alive || i === p.id || o.kind === 'tribe' || g.allied(p.id, i)) continue;
    const score = o.tiles * (contacts.has(i) ? 1.5 : 1) * (g.attacks.some(a => a.attacker === i && a.target === p.id) ? 2 : 1);
    if (score > best) { best = score; target = i; }
  }
  if (!target) return;
  // Aim at a building if there is one, otherwise at the middle of their land.
  const o = g.players[target];
  const bld = g.structures.filter(s => s.owner === target);
  let tile = bld.length ? bld[g.rng.int(bld.length)].tile : g.idx(Math.round(o.sumX / o.tiles), Math.round(o.sumY / o.tiles));
  if (g.owner[tile] !== target) tile = [...o.border][g.rng.int(o.border.size)];
  if (tile !== undefined) launch(g, p, tile, kind);
};
