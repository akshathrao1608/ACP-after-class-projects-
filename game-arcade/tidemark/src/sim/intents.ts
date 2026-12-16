// Everything a human player can ask the simulation to do. Bots act through the same functions directly.
import type { StructureType, StrikeType } from './constants.ts';
import { STRUCTURE_TYPES, CHAT } from './constants.ts';

export type Intent =
  | { pid: number; type: 'spawn'; tile: number }
  | { pid: number; type: 'attack'; tile: number; ratio: number }
  | { pid: number; type: 'cancel'; attack: number }
  | { pid: number; type: 'focus'; value: number }
  | { pid: number; type: 'build'; tile: number; what: StructureType }
  | { pid: number; type: 'boat'; tile: number; ratio: number }
  | { pid: number; type: 'warship'; tile: number }
  | { pid: number; type: 'ally'; to: number }
  | { pid: number; type: 'renew'; to: number }
  | { pid: number; type: 'breakAlly'; to: number }
  | { pid: number; type: 'donate'; to: number; troops: number; gold: number }
  | { pid: number; type: 'embargo'; to: number; on: boolean }
  | { pid: number; type: 'chat'; to: number; msg: number }
  | { pid: number; type: 'strike'; tile: number; kind: StrikeType };

const int = (v: unknown, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < max;
const ratio = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const amount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e12;

/**
 * Shape check for intents arriving over the network: right fields, right types, in range.
 * Whether the move is legal right now (enough gold, owns the tile, …) is checked by the simulation itself.
 */
export function sanitize(raw: unknown, pid: number, tiles: number, players: number): Intent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  switch (r.type) {
    case 'spawn': return int(r.tile, tiles) ? { pid, type: 'spawn', tile: r.tile as number } : null;
    case 'attack': return int(r.tile, tiles) && ratio(r.ratio) ? { pid, type: 'attack', tile: r.tile as number, ratio: r.ratio as number } : null;
    case 'focus': return int(r.value, 101) ? { pid, type: 'focus', value: r.value as number } : null;
    case 'cancel': return int(r.attack, 1e9) ? { pid, type: 'cancel', attack: r.attack as number } : null;
    case 'build': return int(r.tile, tiles) && STRUCTURE_TYPES.includes(r.what as StructureType) ? { pid, type: 'build', tile: r.tile as number, what: r.what as StructureType } : null;
    case 'boat': return int(r.tile, tiles) && ratio(r.ratio) ? { pid, type: 'boat', tile: r.tile as number, ratio: r.ratio as number } : null;
    case 'warship': return int(r.tile, tiles) ? { pid, type: 'warship', tile: r.tile as number } : null;
    case 'ally': case 'renew': case 'breakAlly':
      return int(r.to, players) && r.to !== pid ? { pid, type: r.type, to: r.to as number } as Intent : null;
    case 'donate': return int(r.to, players) && amount(r.troops) && amount(r.gold) ? { pid, type: 'donate', to: r.to as number, troops: r.troops as number, gold: r.gold as number } : null;
    case 'embargo': return int(r.to, players) && typeof r.on === 'boolean' ? { pid, type: 'embargo', to: r.to as number, on: r.on } : null;
    case 'chat': return int(r.to, players) && int(r.msg, CHAT.length) ? { pid, type: 'chat', to: r.to as number, msg: r.msg as number } : null;
    case 'strike': return int(r.tile, tiles) && (r.kind === 'shell' || r.kind === 'hammer') ? { pid, type: 'strike', tile: r.tile as number, kind: r.kind } : null;
    default: return null;
  }
}
