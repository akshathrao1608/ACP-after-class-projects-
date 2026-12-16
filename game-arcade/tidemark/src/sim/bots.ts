// Computer players. Tribes are passive: they settle empty land and never attack anyone.
// Bot nations each have a personality that sets how bold they are and what they spend on.
// Bots decide through the simulation's own functions using its seeded RNG, so they stay deterministic.
import { Game, type Player } from './game.ts';
import type { Personality } from './constants.ts';

export interface BotHooks {
  economy?: (g: Game, p: Player) => void;
  naval?: (g: Game, p: Player, landlocked: boolean) => void;
  diplomacy?: (g: Game, p: Player, neighbours: Map<number, number>) => void;
  strikes?: (g: Game, p: Player, neighbours: Map<number, number>) => void;
}
export const botHooks: BotHooks = {};

/** How much stronger than a neighbour a bot wants to be before attacking, and how much it commits. */
const STYLE: Record<Personality, { edge: number; commit: number; reserve: number }> = {
  raider: { edge: 0.9, commit: 0.55, reserve: 0.35 },
  builder: { edge: 2.0, commit: 0.4, reserve: 0.5 },
  turtle: { edge: 3.0, commit: 0.35, reserve: 0.6 },
  mariner: { edge: 1.5, commit: 0.45, reserve: 0.45 },
  opportunist: { edge: 1.1, commit: 0.5, reserve: 0.4 },
};

/** Who touches p's border, as owner -> one contact tile of theirs (0 = unclaimed land). */
export function contacts(g: Game, p: Player, limit = 4000): Map<number, number> {
  const out = new Map<number, number>();
  let k = 0;
  for (const b of p.border) {
    if (k++ > limit) break;
    g.nb(b, n => { const o = g.owner[n]; if (o !== p.id && g.land(n) && !out.has(o)) out.set(o, n); });
  }
  return out;
}

function think(g: Game, p: Player) {
  const cap = g.cap(p);
  const hard = g.cfg.difficulty === 'hard', easy = g.cfg.difficulty === 'easy';
  if (p.kind === 'tribe') {
    p.nextThink = g.tick + 20 + g.rng.int(20);
    if (p.tiles >= p.tribeLimit || p.troops < cap * 0.45) return;
    const c = contacts(g, p, 400);
    const empty = c.get(0);
    if (empty !== undefined) g.startAttack(p.id, empty, p.troops * 0.25);
    return;
  }
  p.nextThink = g.tick + (hard ? 6 : easy ? 16 : 10) + g.rng.int(6);
  const style = STYLE[p.personality ?? 'raider'];
  const c = contacts(g, p);
  if (botHooks.economy) botHooks.economy(g, p);
  if (botHooks.diplomacy) botHooks.diplomacy(g, p, c);
  if (botHooks.strikes) botHooks.strikes(g, p, c);
  const busy = g.attacks.filter(a => a.attacker === p.id).length;
  if (busy >= 3 || p.troops < cap * style.reserve * (easy ? 1.2 : 1)) return;

  // 1. Free land first.
  const empty = c.get(0);
  if (empty !== undefined) { g.startAttack(p.id, empty, p.troops * (style.commit * 0.7)); return; }

  // 2. Otherwise pick a neighbour worth fighting.
  let best = -1, bestScore = 0;
  for (const [o, tile] of c) {
    if (!o || g.allied(p.id, o)) continue;
    const d = g.players[o];
    const theirs = d.troops / Math.max(1, d.tiles) * Math.min(d.tiles, 400) + 1; // troops they can bring to one front
    let edge = style.edge * (hard ? 0.8 : easy ? 1.4 : 1);
    if (d.kind === 'tribe') edge *= 0.5;
    if (p.personality === 'opportunist' && (d.traitorUntil > g.tick || g.attacks.some(a => a.target === o))) edge *= 0.6;
    const ratio = (p.troops * style.commit) / theirs;
    if (ratio < edge) continue;
    const score = ratio + (d.kind === 'human' && hard ? 0.5 : 0) + g.rng.next() * 0.3;
    if (score > bestScore) { bestScore = score; best = tile; }
  }
  if (best >= 0) { g.startAttack(p.id, best, p.troops * style.commit); return; }
  // Nothing worth taking on land: boxed-in nations (and now and then anyone) look across the water.
  const boxed = [...c.keys()].every(o => o !== 0 && g.allied(p.id, o));
  if (botHooks.naval) botHooks.naval(g, p, boxed || g.rng.chance(0.15));
}

Game.systems.push({
  name: 'bots',
  tick(g) {
    for (let i = 1; i < g.players.length; i++) {
      const p = g.players[i];
      if (p.kind === 'human' || !p.alive || !p.spawned || p.nextThink > g.tick) continue;
      think(g, p);
    }
  },
});
