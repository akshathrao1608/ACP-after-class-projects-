// Diplomacy: alliance requests (which expire), alliances that expire unless both sides renew,
// betrayal with a traitor penalty, donations between allies, trade embargoes and quick-chat.
import { Game, type Player } from './game.ts';
import { botHooks } from './bots.ts';
import { ALLIANCE_TICKS, RENEW_WINDOW, REQUEST_TICKS, TRAITOR_TICKS, CHAT } from './constants.ts';

export const allyKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

function nation(g: Game, id: number) {
  const p = g.players[id];
  return p && p.alive && p.kind !== 'tribe' ? p : null;
}

export function requestAlliance(g: Game, p: Player, to: number): boolean {
  const o = nation(g, to);
  if (!o || o === p || !p.alive || g.allied(p.id, to) || p.traitorUntil > g.tick) return false;
  if (g.requests.has(`${to}>${p.id}`)) {
    // They asked first: accepting forms the alliance.
    g.requests.delete(`${to}>${p.id}`); g.requests.delete(`${p.id}>${to}`);
    g.alliances.set(allyKey(p.id, to), g.tick + ALLIANCE_TICKS);
    g.event('ally', `${p.name} and ${o.name} are now allies`, [p.id, to]);
    return true;
  }
  if (g.requests.has(`${p.id}>${to}`)) return false;
  g.requests.set(`${p.id}>${to}`, g.tick + REQUEST_TICKS);
  g.event('request', `${p.name} asks ${o.name} for an alliance`, [p.id, to]);
  return true;
}

export function renewAlliance(g: Game, p: Player, to: number): boolean {
  const k = allyKey(p.id, to), exp = g.alliances.get(k);
  if (exp === undefined || exp - g.tick > RENEW_WINDOW || g.renewals.has(`${p.id}>${to}`)) return false;
  if (g.renewals.has(`${to}>${p.id}`)) {
    g.renewals.delete(`${to}>${p.id}`);
    g.alliances.set(k, exp + ALLIANCE_TICKS);
    g.event('ally', `${p.name} and ${g.players[to].name} renewed their alliance`, [p.id, to]);
  } else {
    g.renewals.add(`${p.id}>${to}`);
    g.event('request', `${p.name} wants to renew the alliance with ${g.players[to].name}`, [p.id, to]);
  }
  return true;
}

export function breakAlliance(g: Game, p: Player, to: number): boolean {
  const k = allyKey(p.id, to);
  if (!g.alliances.has(k)) return false;
  g.alliances.delete(k);
  g.renewals.delete(`${p.id}>${to}`); g.renewals.delete(`${to}>${p.id}`);
  p.traitorUntil = g.tick + TRAITOR_TICKS;
  g.event('betray', `${p.name} betrayed ${g.players[to].name}!`, [p.id, to]);
  return true;
}

export function donate(g: Game, p: Player, to: number, troops: number, gold: number): boolean {
  const o = g.players[to];
  if (!o || !o.alive || !g.allied(p.id, to)) return false;
  troops = Math.floor(Math.max(0, Math.min(troops, p.troops - 1)));
  gold = Math.floor(Math.max(0, Math.min(gold, p.gold)));
  if (troops <= 0 && gold <= 0) return false;
  p.troops -= troops; o.troops += troops;
  p.gold -= gold; o.gold += gold;
  const what = [troops ? `${troops.toLocaleString('en-US')} troops` : '', gold ? `${gold.toLocaleString('en-US')} gold` : ''].filter(Boolean).join(' and ');
  g.event('donate', `${p.name} sent ${what} to ${o.name}`, [p.id, to]);
  return true;
}

export function setEmbargo(g: Game, p: Player, to: number, on: boolean): boolean {
  if (!g.players[to] || to === p.id) return false;
  const has = p.embargo.includes(to);
  if (on === has) return false;
  p.embargo = on ? [...p.embargo, to] : p.embargo.filter(x => x !== to);
  g.event('embargo', on ? `${p.name} placed an embargo on ${g.players[to].name}` : `${p.name} lifted the embargo on ${g.players[to].name}`, [p.id, to]);
  return true;
}

Game.systems.push({
  name: 'diplomacy',
  tick(g) {
    for (const [k, exp] of g.requests) {
      const [a, b] = k.split('>').map(Number);
      if (exp <= g.tick || !g.players[a].alive || !g.players[b].alive) g.requests.delete(k);
    }
    for (const [k, exp] of g.alliances) {
      const [a, b] = k.split(':').map(Number);
      const dead = !g.players[a].alive || !g.players[b].alive;
      if (exp > g.tick && !dead) continue;
      g.alliances.delete(k);
      g.renewals.delete(`${a}>${b}`); g.renewals.delete(`${b}>${a}`);
      if (!dead) g.event('expire', `The alliance between ${g.players[a].name} and ${g.players[b].name} has expired`, [a, b]);
    }
  },
  intent(g, it) {
    const p = g.players[it.pid];
    switch (it.type) {
      case 'ally': return requestAlliance(g, p, it.to);
      case 'renew': return renewAlliance(g, p, it.to);
      case 'breakAlly': return breakAlliance(g, p, it.to);
      case 'donate': return donate(g, p, it.to, it.troops, it.gold);
      case 'embargo': return setEmbargo(g, p, it.to, it.on);
      case 'chat': {
        const o = g.players[it.to];
        if (!o || it.to === p.id) return false;
        g.event('chat', `${p.name} → ${o.name}: “${CHAT[it.msg]}”`, [p.id, it.to]);
        return true;
      }
    }
    return undefined;
  },
});

// ---------- Bot diplomacy ----------
const WARMTH: Record<string, number> = { builder: 0.7, turtle: 0.8, mariner: 0.55, raider: 0.25, opportunist: 0.4 };

botHooks.diplomacy = (g, p, contacts) => {
  const warmth = WARMTH[p.personality ?? 'raider'] ?? 0.4;
  // Answer requests: friendlier personalities say yes more often; nobody trusts a traitor,
  // and a bot that clearly outguns a neighbour would rather eat it.
  for (const k of [...g.requests.keys()]) {
    if (!k.endsWith(`>${p.id}`)) continue;
    const from = Number(k.split('>')[0]), o = g.players[from];
    const strong = p.troops > o.troops * 2.5 && contacts.has(from);
    const yes = o.traitorUntil <= g.tick && !strong && g.rng.chance(warmth);
    if (yes) requestAlliance(g, p, from); else g.requests.delete(k);
  }
  for (const [k, exp] of g.alliances) {
    const [a, b] = k.split(':').map(Number);
    if (a !== p.id && b !== p.id) continue;
    const o = a === p.id ? b : a, them = g.players[o];
    // Opportunists stab weak allies in the back; everyone else renews if it is still worth it.
    if (p.personality === 'opportunist' && contacts.has(o) && p.troops > them.troops * 3 && g.rng.chance(0.1)) { breakAlliance(g, p, o); continue; }
    if (exp - g.tick <= RENEW_WINDOW && !g.renewals.has(`${p.id}>${o}`) && g.rng.chance(0.3 + warmth * 0.6)) renewAlliance(g, p, o);
  }
  // Ask a strong neighbour for peace now and then.
  if (p.traitorUntil <= g.tick && g.rng.chance(0.04 * warmth)) {
    let best = 0, bt = 0;
    for (const o of contacts.keys()) {
      const them = g.players[o];
      if (!o || them.kind === 'tribe' || g.allied(p.id, o) || g.requests.has(`${p.id}>${o}`)) continue;
      if (them.troops > bt) { bt = them.troops; best = o; }
    }
    if (best && bt > p.troops * 0.8) requestAlliance(g, p, best);
  }
};
