// The authoritative simulation. Deterministic: given the same config and the same intents on the same ticks,
// every copy (browser, server, tests) ends in exactly the same state. Rendering and networking live elsewhere.
import { Rng, fnv } from './rng.ts';
import { generateMap, generateWorldMap, lonLatToTile, type GameMap } from './mapgen.ts';
import { WORLD } from './world.ts';
import {
  type GameConfig, type PlayerKind, type Personality, type StructureType, type StrikeType,
  isLand, TERRAIN_COST, TERRAIN_STEPS, SPAWN_TICKS, SPAWN_RADIUS, START_TROOPS, nationNames, TRIBE_WORD, TRIBE_NAMES, BARRACKS_BONUS, BONUS_MAX, PERSONALITIES,
  FOCUS_DEFAULT, troopRate,
} from './constants.ts';
import type { Intent } from './intents.ts';

export interface Player {
  id: number;
  name: string;
  kind: PlayerKind;
  personality: Personality | null;
  hue: number; // 0–359
  alive: boolean;
  spawned: boolean;
  troops: number;
  gold: number;
  tiles: number;
  sumX: number; // running sums for the label position
  sumY: number;
  border: Set<number>;
  traitorUntil: number;
  nextThink: number; // bots: next tick to make decisions
  tribeLimit: number; // tribes stop growing at this size
  embargo: number[]; // player ids this player refuses to trade with
  income: number; // gold per tick, for the HUD
  rail: number; // linked town pairs, refreshed every second
  focus: number; // 0–100: share of people working as soldiers rather than earning gold
  growth: number; // troops gained last tick, for the HUD
}

export interface Attack {
  id: number;
  attacker: number;
  target: number; // 0 = unclaimed land
  troops: number;
  cand: number[];
  candSet: Set<number>;
  progress: number;
}

export interface GameEvent { kind: string; text: string; players: number[]; tile?: number }

export interface Structure { id: number; type: StructureType; owner: number; tile: number; reload: number }
export interface Ship {
  id: number; kind: 'transport' | 'trade' | 'warship'; owner: number; path: number[]; step: number; cell: number;
  troops: number; dest: number; toHarbor: number; fromHarbor: number; hp: number; home: number;
}
export interface Strike { id: number; kind: StrikeType; owner: number; from: number; to: number; t: number; dur: number }

// Bots lean towards their style: builders and turtles want gold, raiders want troops.
const BOT_FOCUS: Record<Personality, number> = { raider: 65, builder: 40, turtle: 50, mariner: 45, opportunist: 55 };

export class Game {
  cfg: GameConfig;
  map: GameMap;
  W: number;
  H: number;
  owner: Uint16Array;
  players: Player[] = [null as unknown as Player]; // index = pid; 0 is "nobody"
  attacks: Attack[] = [];
  structures: Structure[] = [];
  structAt = new Map<number, number>(); // tile -> structure id
  ships: Ship[] = [];
  strikes: Strike[] = [];
  alliances = new Map<string, number>(); // "a:b" (a<b) -> expiry tick
  requests = new Map<string, number>(); // "from>to" -> expiry tick
  renewals = new Set<string>(); // "from>to" renewal votes
  tick = 0;
  rng: Rng;
  nextId = 1;
  winner = 0;
  spawnEnds = SPAWN_TICKS;
  events: GameEvent[] = [];
  /** Tiles whose owner changed since the renderer last asked (only if trackChanges). */
  changed: number[] = [];
  trackChanges = false;
  // Extension points filled in by the systems modules (economy, ships, diplomacy, bots)
  static systems: { name: string; tick?: (g: Game) => void; intent?: (g: Game, i: Intent) => boolean | undefined }[] = [];

  constructor(cfg: GameConfig, map?: GameMap) {
    this.cfg = cfg;
    const world = cfg.map === 'world';
    this.map = map ?? (world ? generateWorldMap(cfg.width, cfg.height, cfg.seed, WORLD) : generateMap(cfg.width, cfg.height, cfg.seed));
    this.W = this.map.width; this.H = this.map.height;
    this.owner = new Uint16Array(this.W * this.H);
    this.rng = new Rng(cfg.seed ^ 0x9e3779b9);
    const hues = this.spreadHues(cfg.humans.length + cfg.bots + cfg.tribes);
    let k = 0;
    for (const name of cfg.humans) this.addPlayer(name, 'human', null, hues[k++]);
    const names = [...nationNames(cfg.era)];
    const homes = new Map<Player, number>(); // World chart: bots start at their real capitals
    for (let i = 0; i < cfg.bots; i++) {
      const real = world && i < WORLD.nations.length ? WORLD.nations[i] : null;
      const name = real ? real[0] : names.length ? names.splice(this.rng.int(names.length), 1)[0] : `Nation ${i + 1}`;
      const p = this.addPlayer(name, 'bot', PERSONALITIES[i % PERSONALITIES.length], hues[k++]);
      if (real) { const [x, y] = lonLatToTile(real[1], real[2], this.W, this.H); homes.set(p, this.idx(Math.min(this.W - 1, Math.floor(x)), Math.min(this.H - 1, Math.floor(y)))); }
    }
    for (let i = 0; i < cfg.tribes; i++) {
      const p = this.addPlayer(`${TRIBE_NAMES[i % TRIBE_NAMES.length]} ${TRIBE_WORD[cfg.era ?? 'classic']}${i >= TRIBE_NAMES.length ? ' ' + (1 + Math.floor(i / TRIBE_NAMES.length)) : ''}`, 'tribe', null, hues[k++]);
      p.tribeLimit = 150 + this.rng.int(900) * (this.map.landTiles > 400_000 ? 3 : 1);
    }
    // Computer players choose their spots at once; humans have until spawnEnds.
    for (const [p, t] of homes) this.spawnNear(p, t);
    for (const p of this.players) if (p && p.kind !== 'human' && !p.spawned) this.randomSpawn(p);
  }

  /** Spawn as close to tile t as the spacing rules allow (spiral search), else anywhere. */
  spawnNear(p: Player, t: number) {
    const cx = this.x(t), cy = this.y(t);
    for (let r = 0; r <= 60; r += 2) for (let dy = -r; dy <= r; dy += 2) for (let dx = -r; dx <= r; dx += 2) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (this.inBounds(x, y) && this.canSpawnAt(this.idx(x, y))) { this.spawn(p, this.idx(x, y)); return true; }
    }
    return this.randomSpawn(p);
  }

  private spreadHues(n: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < n; i++) out.push(Math.floor((i * 137.508 + 20) % 360));
    return out;
  }

  addPlayer(name: string, kind: PlayerKind, personality: Personality | null, hue: number): Player {
    const p: Player = {
      id: this.players.length, name, kind, personality, hue, alive: true, spawned: false, troops: START_TROOPS, gold: 0, tiles: 0,
      sumX: 0, sumY: 0, border: new Set(), traitorUntil: 0, nextThink: 0, tribeLimit: 0, embargo: [], income: 0, rail: 0, focus: FOCUS_DEFAULT, growth: 0,
    };
    if (kind === 'tribe') p.troops = START_TROOPS * 0.6;
    if (personality) p.focus = BOT_FOCUS[personality];
    this.players.push(p);
    return p;
  }

  // ---------- Geometry helpers ----------
  x(t: number) { return t % this.W; }
  y(t: number) { return (t / this.W) | 0; }
  idx(x: number, y: number) { return y * this.W + x; }
  inBounds(x: number, y: number) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
  land(t: number) { return isLand(this.map.terrain[t]); }
  /** Calls fn for each of the 4 neighbours of t. */
  nb(t: number, fn: (n: number) => void) {
    const x = t % this.W;
    if (x > 0) fn(t - 1);
    if (x < this.W - 1) fn(t + 1);
    if (t >= this.W) fn(t - this.W);
    if (t < this.W * (this.H - 1)) fn(t + this.W);
  }
  coastal(t: number) { let c = false; this.nb(t, n => { if (!this.land(n)) c = true; }); return c && this.land(t); }
  dist2(a: number, b: number) { const dx = this.x(a) - this.x(b), dy = this.y(a) - this.y(b); return dx * dx + dy * dy; }

  get spawning() { return this.tick < this.spawnEnds; }
  allied(a: number, b: number) { return a !== b && a > 0 && b > 0 && this.alliances.has(a < b ? `${a}:${b}` : `${b}:${a}`); }
  /** Troop cap: a base, plus land, plus towns. */
  cap(p: Player) {
    let towns = 0;
    for (const s of this.structures) if (s.owner === p.id && s.type === 'town') towns++;
    return 2000 + p.tiles * 25 + towns * 60_000;
  }

  // ---------- Ownership ----------
  setOwner(t: number, pid: number) {
    const old = this.owner[t];
    if (old === pid) return;
    const W = this.W, x = t % W, y = (t / W) | 0;
    if (old) { const o = this.players[old]; o.tiles--; o.sumX -= x; o.sumY -= y; o.border.delete(t); }
    if (pid) { const p = this.players[pid]; p.tiles++; p.sumX += x; p.sumY += y; }
    this.owner[t] = pid;
    this.refreshBorder(t);
    this.nb(t, n => this.refreshBorder(n));
    // A building on captured land changes hands; on cleared land it is destroyed.
    const sid = this.structAt.get(t);
    if (sid !== undefined) {
      const s = this.structures.find(q => q.id === sid);
      if (s) { if (pid) s.owner = pid; else this.removeStructure(s); }
    }
    if (this.trackChanges) this.changed.push(t);
  }
  private refreshBorder(t: number) {
    const o = this.owner[t];
    if (!o) return;
    let edge = false;
    this.nb(t, n => { if (this.owner[n] !== o) edge = true; });
    const set = this.players[o].border;
    if (edge) set.add(t); else set.delete(t);
    // Tiles on the map edge are not borders unless they touch someone else
  }
  removeStructure(s: Structure) {
    this.structures.splice(this.structures.indexOf(s), 1);
    this.structAt.delete(s.tile);
  }

  // ---------- Spawning ----------
  canSpawnAt(t: number) {
    if (t < 0 || t >= this.owner.length || !this.land(t) || this.owner[t]) return false;
    // keep a little distance from everyone else
    const x = this.x(t), y = this.y(t), r = SPAWN_RADIUS * 3;
    for (let yy = Math.max(0, y - r); yy <= Math.min(this.H - 1, y + r); yy += 2)
      for (let xx = Math.max(0, x - r); xx <= Math.min(this.W - 1, x + r); xx += 2) if (this.owner[yy * this.W + xx]) return false;
    return true;
  }
  spawn(p: Player, t: number) {
    if (p.spawned) for (const tile of [...this.tilesOf(p)]) this.setOwner(tile, 0); // moving the start during the spawn phase
    const x = this.x(t), y = this.y(t), r = SPAWN_RADIUS;
    for (let yy = y - r; yy <= y + r; yy++) for (let xx = x - r; xx <= x + r; xx++) {
      if (!this.inBounds(xx, yy) || (xx - x) * (xx - x) + (yy - y) * (yy - y) > r * r) continue;
      const tt = this.idx(xx, yy);
      if (this.land(tt) && !this.owner[tt]) this.setOwner(tt, p.id);
    }
    p.spawned = true;
  }
  randomSpawn(p: Player) {
    for (let k = 0; k < 4000; k++) {
      const t = this.rng.int(this.owner.length);
      if (this.canSpawnAt(t)) { this.spawn(p, t); return true; }
    }
    return false;
  }
  /** All tiles of a player (slow: scans the map; only used for rare operations). */
  *tilesOf(p: Player) { for (let t = 0; t < this.owner.length; t++) if (this.owner[t] === p.id) yield t; }

  // ---------- Attacks ----------
  /** Start (or reinforce) an attack from attacker into the owner of tile t. Returns false if impossible. */
  startAttack(attacker: number, t: number, troops: number): boolean {
    const a = this.players[attacker];
    if (!a || !a.alive || !a.spawned || this.spawning || t < 0 || t >= this.owner.length || !this.land(t)) return false;
    const target = this.owner[t];
    if (target === attacker || this.allied(attacker, target)) return false;
    if (target && !this.players[target].alive) return false;
    troops = Math.min(troops, a.troops);
    if (troops < 1) return false;
    const existing = this.attacks.find(q => q.attacker === attacker && q.target === target);
    // Candidate tiles: target-owned land touching the attacker
    const cand: number[] = [], candSet = new Set<number>();
    for (const b of a.border) this.nb(b, n => { if (this.owner[n] === target && this.land(n) && !candSet.has(n)) { candSet.add(n); cand.push(n); } });
    if (!cand.length) return false;
    a.troops -= troops;
    if (existing) { existing.troops += troops; for (const c of cand) if (!existing.candSet.has(c)) { existing.candSet.add(c); existing.cand.push(c); } return true; }
    // Attacking a player breaks any pending alliance request between you
    this.attacks.push({ id: this.nextId++, attacker, target, troops, cand, candSet, progress: 0 });
    if (target && this.players[target].kind !== 'tribe') this.event('attack', `${a.name} attacks ${this.players[target].name}`, [attacker, target], t);
    return true;
  }
  /** Start an attack from a beachhead tile already owned by attacker (used by landings). */
  attackFrom(attacker: number, beach: number, target: number, troops: number) {
    const cand: number[] = [], candSet = new Set<number>();
    this.nb(beach, n => { if (this.owner[n] === target && this.land(n)) { candSet.add(n); cand.push(n); } });
    const existing = this.attacks.find(q => q.attacker === attacker && q.target === target);
    if (existing) { existing.troops += troops; for (const c of cand) if (!existing.candSet.has(c)) { existing.candSet.add(c); existing.cand.push(c); } return; }
    this.attacks.push({ id: this.nextId++, attacker, target, troops, cand, candSet, progress: 0 });
  }
  /** Troops it costs attacker to take tile t from its current owner. */
  tileCost(attacker: Player, t: number): number {
    const target = this.owner[t];
    const terr = TERRAIN_COST[this.map.terrain[t]];
    let cost: number;
    if (!target) cost = terr * (4 + Math.sqrt(attacker.tiles) * 0.12);
    else {
      const d = this.players[target];
      const density = d.troops / Math.max(1, d.tiles);
      cost = terr * (density * 1.1 + 6);
      if (d.traitorUntil > this.tick) cost *= 0.8; // traitors are easier to hit back
    }
    return cost * this.fortFactor(t, attacker.id);
  }
  fortFactor(_t: number, _attacker: number): number { return 1; } // replaced by the economy module

  private runAttack(at: Attack) {
    const a = this.players[at.attacker];
    const d = at.target ? this.players[at.target] : null;
    if (!a.alive || (d && !d.alive) || this.allied(at.attacker, at.target)) return this.endAttack(at);
    if (a.kind === 'tribe' && a.tiles >= a.tribeLimit) return this.endAttack(at); // tribes settle, then stop
    const L = at.cand.length;
    if (!L) return this.endAttack(at);
    let budget: number;
    if (!d) budget = 3 + L * 0.08;
    else {
      const frontDef = d.troops * Math.min(1, L / Math.max(1, d.border.size)) + 1;
      const ratio = at.troops / frontDef;
      budget = (2 + L * 0.05) * Math.max(0.2, Math.min(1.5, ratio / 3));
    }
    at.progress += Math.min(budget, 4000);
    let guard = 0;
    while (at.progress >= 1 && at.cand.length && guard++ < 6000) {
      // Look at a few random candidates and take the best: tiles surrounded by the attacker and easy terrain go first.
      let best = -1, bestScore = -1e9, bestIdx = -1;
      for (let k = 0; k < 3 && at.cand.length; k++) {
        const i = this.rng.int(at.cand.length), t = at.cand[i];
        if (this.owner[t] !== at.target || !this.touches(t, at.attacker)) { this.dropCand(at, i); k--; continue; }
        let around = 0; this.nb(t, n => { if (this.owner[n] === at.attacker) around++; });
        const score = around * 2 - TERRAIN_STEPS[this.map.terrain[t]] + this.rng.next();
        if (score > bestScore) { bestScore = score; best = t; bestIdx = i; }
      }
      if (best < 0) break;
      const cost = this.tileCost(a, best);
      if (at.troops < cost) { at.troops = 0; break; }
      at.troops -= cost;
      at.progress -= TERRAIN_STEPS[this.map.terrain[best]];
      if (d) d.troops = Math.max(0, d.troops - (d.troops / Math.max(1, d.tiles)) * 0.6);
      this.dropCand(at, bestIdx);
      this.setOwner(best, at.attacker);
      this.nb(best, n => { if (this.owner[n] === at.target && this.land(n) && !at.candSet.has(n)) { at.candSet.add(n); at.cand.push(n); } });
    }
    if (at.troops < 1 || !at.cand.length) this.endAttack(at);
    if (d && d.tiles === 0) this.eliminate(d, a);
  }
  private touches(t: number, pid: number) { let ok = false; this.nb(t, n => { if (this.owner[n] === pid) ok = true; }); return ok; }
  private dropCand(at: Attack, i: number) {
    const t = at.cand[i];
    at.cand[i] = at.cand[at.cand.length - 1]; at.cand.pop();
    at.candSet.delete(t);
  }
  endAttack(at: Attack) {
    const i = this.attacks.indexOf(at);
    if (i < 0) return;
    this.attacks.splice(i, 1);
    const a = this.players[at.attacker];
    if (a.alive) a.troops += at.troops;
  }
  eliminate(p: Player, by: Player | null) {
    if (!p.alive) return;
    p.alive = false;
    for (const at of [...this.attacks]) if (at.attacker === p.id) this.endAttack(at);
    if (by && p.kind !== 'tribe') { by.gold += p.gold; this.event('elim', `${by.name} conquered ${p.name}`, [p.id, by.id]); }
    else if (p.kind !== 'tribe') this.event('elim', `${p.name} has fallen`, [p.id]);
    p.gold = 0; p.troops = 0;
  }

  // ---------- Growth ----------
  private grow(p: Player) {
    const cap = this.cap(p);
    const x = Math.min(1, p.troops / cap);
    // Peak growth at a middle fill level: hoarding near the cap or spending to zero both slow you down.
    let g = 4 + cap * 0.0045 * 4 * x * (1 - x) + cap * 0.0004;
    if (p.kind === 'bot') g *= this.cfg.difficulty === 'easy' ? 0.8 : this.cfg.difficulty === 'hard' ? 1.25 : 1;
    if (p.traitorUntil > this.tick) g *= 0.5;
    g *= troopRate(p.focus);
    let barracks = 0;
    for (const s of this.structures) if (s.owner === p.id && s.type === 'barracks') barracks++;
    g *= 1 + BARRACKS_BONUS * Math.min(BONUS_MAX, barracks);
    const before = p.troops;
    if (p.troops < cap) p.troops = Math.min(cap, p.troops + g);
    else p.troops -= (p.troops - cap) * 0.01;
    p.growth = p.troops - before;
  }

  // ---------- Tick ----------
  event(kind: string, text: string, players: number[], tile?: number) { this.events.push({ kind, text, players, tile }); }

  step(intents: Intent[]) {
    this.events = [];
    for (const it of intents) this.apply(it);
    if (this.spawning) {
      // The spawn phase ends early once every human has picked a spot.
      const humans = this.players.filter(p => p && p.kind === 'human');
      if (humans.length && humans.every(p => p.spawned) && this.spawnEnds > this.tick + 10) this.spawnEnds = this.tick + 10;
      this.tick++;
      if (!this.spawning) for (const p of humans) if (!p.spawned) this.randomSpawn(p);
      return;
    }
    for (const s of Game.systems) if (s.tick) s.tick(this);
    for (const at of [...this.attacks]) this.runAttack(at);
    for (let i = 1; i < this.players.length; i++) {
      const p = this.players[i];
      if (!p.alive) continue;
      if (p.spawned && p.tiles === 0) { this.eliminate(p, null); continue; }
      this.grow(p);
    }
    if (!this.winner) this.checkWin();
    this.tick++;
  }

  checkWin() {
    const need = this.map.landTiles * this.cfg.winPct;
    let aliveNations = 0, last = 0;
    for (let i = 1; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.kind === 'tribe' || !p.alive) continue;
      aliveNations++; last = i;
      if (p.tiles >= need) { this.winner = i; this.event('win', `${p.name} holds ${Math.round(this.cfg.winPct * 100)}% of the land and wins!`, [i]); return; }
    }
    if (aliveNations === 1 && this.players.length > 2) { this.winner = last; this.event('win', `${this.players[last].name} is the last nation standing!`, [last]); }
  }

  // ---------- Intents ----------
  /** Applies an intent if it is valid for the current state; returns whether it was accepted. */
  apply(it: Intent): boolean {
    const p = this.players[it.pid];
    if (!p || p.kind !== 'human' || this.winner) return false;
    if (it.type === 'spawn') {
      if (!this.spawning || !this.canSpawnAtFor(p, it.tile)) return false;
      this.spawn(p, it.tile); return true;
    }
    if (!p.alive || !p.spawned) return false;
    if (it.type === 'attack') return this.startAttack(p.id, it.tile, p.troops * clamp01(it.ratio));
    if (it.type === 'focus') { p.focus = Math.max(0, Math.min(100, Math.round(it.value))); return true; }
    if (it.type === 'cancel') {
      const at = this.attacks.find(q => q.id === it.attack && q.attacker === p.id);
      if (!at) return false;
      this.endAttack(at); return true;
    }
    for (const s of Game.systems) if (s.intent) { const r = s.intent(this, it); if (r !== undefined) return r; }
    return false;
  }
  /** Validity check without changing anything (the server uses this to drop bad intents before broadcasting). */
  validate(it: Intent): boolean {
    const p = this.players[it.pid];
    if (!p || p.kind !== 'human') return false;
    if (it.type === 'spawn') return this.spawning && this.canSpawnAtFor(p, it.tile);
    return p.alive && (p.spawned || this.spawning);
  }
  private canSpawnAtFor(p: Player, t: number) {
    if (!Number.isInteger(t) || t < 0 || t >= this.owner.length) return false;
    if (this.owner[t] === p.id) return true;
    return this.canSpawnAt(t);
  }

  // ---------- Hash (desync check) ----------
  hash(): number {
    let h = fnv(new Uint8Array(this.owner.buffer, this.owner.byteOffset, this.owner.byteLength));
    const nums = new Float64Array(this.players.length * 3 + 4);
    let k = 0;
    for (let i = 1; i < this.players.length; i++) { const p = this.players[i]; nums[k++] = Math.floor(p.troops); nums[k++] = Math.floor(p.gold); nums[k++] = p.tiles; }
    nums[k++] = this.tick; nums[k++] = this.attacks.length; nums[k++] = this.structures.length; nums[k++] = this.ships.length;
    h = fnv(new Uint8Array(nums.buffer), h);
    return h;
  }
}

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
