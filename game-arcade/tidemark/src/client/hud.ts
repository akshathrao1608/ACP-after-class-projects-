// Everything around the map: top bar, attack slider, leaderboard, event log, minimap,
// the action wheel (Actions button or E), and mouse/keyboard input.
import {
  STRUCTURES, STRUCTURE_TYPES, STRIKES, CHAT, structureCost, WARSHIP_COST, BOAT_MAX, RENEW_WINDOW, buildProblem,
  FORT_RADIUS, DEPOT_RADIUS, BATTERY_RADIUS, troopRate, goldRate,
  type StructureType, type StrikeType,
} from '../sim/index.ts';
import type { Runner, IntentBody } from './runner.ts';
import { Renderer, fmt, inkColour } from './render.ts';
import { cycleFps, fpsLabel } from './fps.ts';

const SPEED_KEY = 'arcadeshelf.tidemark.speed';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const sfx = (n: string) => { try { (window as unknown as { Sfx?: { play(n: string): void } }).Sfx?.play(n); } catch { /* sound is optional */ } };
const TERRAIN_NAME = ['Deep sea', 'Shallows', 'Lowland', 'Hills', 'Highland', 'Mountains'];

type Placeable = StructureType | 'warship';
const ICONS: Record<Placeable, string> = { town: '◉', harbor: '⚓', fort: '⛨', depot: '⊟', rocket: '▲', battery: '⊕', market: '◈', barracks: '⛺', warship: '⛴' };
const RADIUS: Partial<Record<Placeable, number>> = { fort: FORT_RADIUS, depot: DEPOT_RADIUS, battery: BATTERY_RADIUS };

interface WheelItem { label: string; icon: string; disabled?: string; run?: () => void; sub?: () => WheelItem[] }

export class Hud {
  r: Runner;
  view: Renderer;
  ratio = 0.3;
  private lastDom = 0;
  private lastMini = 0;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  private keys = new Set<string>();
  private logEl = $('log');
  onExit: () => void = () => {};
  private ac = new AbortController();
  /** The building picked on the bar, waiting for a click on the map (null when not placing). */
  placing: Placeable | null = null;
  private focusDrag = false;
  destroy() { this.ac.abort(); this.closeWheel(); this.setPlacing(null); }

  constructor(r: Runner, view: Renderer) {
    this.r = r; this.view = view;
    this.bind();
    this.buildBar();
    const slider = $<HTMLInputElement>('ratio');
    slider.value = String(this.ratio * 100);
    $('ratioVal').textContent = `${Math.round(this.ratio * 100)}%`;
  }

  get g() { return this.r.game; }
  get me() { return this.g.players[this.r.me]; }
  send(i: IntentBody) { this.r.send(i); }

  // ---------- Input ----------
  private bind() {
    const c = this.view.canvas, signal = this.ac.signal;
    // No right-click menu anywhere in the game: the action wheel opens from the Actions button or the E key.
    document.getElementById('game')?.addEventListener('contextmenu', e => e.preventDefault(), { signal });
    c.addEventListener('pointerdown', e => {
      this.closeWheel();
      if (e.button === 2) { if (this.placing) this.setPlacing(null); return; }
      this.drag = { x: e.clientX, y: e.clientY, cx: this.view.cam.x, cy: this.view.cam.y, moved: false };
      c.setPointerCapture(e.pointerId);
    }, { signal });
    c.addEventListener('pointermove', e => {
      const rect = c.getBoundingClientRect();
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.view.hover = this.view.screenToTile(e.clientX - rect.left, e.clientY - rect.top);
      this.tooltip(e.clientX, e.clientY);
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) this.drag.moved = true;
      if (this.drag.moved) { this.lastInteract = performance.now(); this.view.cam.x = this.drag.cx - dx / this.view.cam.zoom; this.view.cam.y = this.drag.cy - dy / this.view.cam.zoom; }
    }, { signal });
    c.addEventListener('pointerup', e => {
      const d = this.drag; this.drag = null;
      if (!d || d.moved || e.button !== 0) return;
      const rect = c.getBoundingClientRect();
      this.primary(this.view.screenToTile(e.clientX - rect.left, e.clientY - rect.top));
    }, { signal });
    c.addEventListener('pointerleave', () => { this.view.hover = -1; $('tip').hidden = true; }, { signal });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.lastInteract = performance.now();
      const rect = c.getBoundingClientRect();
      this.view.zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false, signal });
    window.addEventListener('keydown', e => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      this.keys.add(e.key.toLowerCase());
      if (e.key === ' ') { e.preventDefault(); this.centreOnMe(); }
      if (e.key === 'Escape') { this.closeWheel(); this.setPlacing(null); this.setActionMode(false); }
      if (e.key === 'e' && this.view.hover >= 0) this.openWheel(this.lastPointer.x, this.lastPointer.y);
      if (e.key === '[' || e.key === ']') this.setFocus(this.me.focus + (e.key === ']' ? 10 : -10));
      if (e.key === 'p' && this.r.setPaused) this.r.setPaused(!this.r.paused);
      if (e.key === 'f' && this.r.speed) this.setSpeed(this.r.speed >= 4 ? 1 : this.r.speed * 2);
      if (e.key >= '1' && e.key <= '9') this.setRatio(Number(e.key) / 10);
      if (e.key === '0') this.setRatio(1);
      if (e.key === '+' || e.key === '=') this.view.zoomAt(this.view.canvas.clientWidth / 2, this.view.canvas.clientHeight / 2, 1.25);
      if (e.key === '-') this.view.zoomAt(this.view.canvas.clientWidth / 2, this.view.canvas.clientHeight / 2, 0.8);
    }, { signal });
    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()), { signal });
    window.addEventListener('blur', () => this.keys.clear(), { signal });
    $<HTMLInputElement>('ratio').addEventListener('input', e => this.setRatio(Number((e.target as HTMLInputElement).value) / 100), { signal });
    const focus = $<HTMLInputElement>('focus');
    focus.addEventListener('input', () => { this.focusDrag = true; this.showRates(Number(focus.value)); }, { signal });
    focus.addEventListener('change', () => { this.focusDrag = false; this.setFocus(Number(focus.value)); }, { signal });
    $('buildBar').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.what) this.setPlacing(this.placing === b.dataset.what ? null : b.dataset.what as Placeable);
    }, { signal });
    $('minimap').addEventListener('pointerdown', e => {
      const m = $('minimap'), rect = m.getBoundingClientRect();
      this.view.centreOn(((e.clientX - rect.left) / rect.width) * this.g.W, ((e.clientY - rect.top) / rect.height) * this.g.H);
    }, { signal });
    $('pauseBtn').addEventListener('click', () => this.r.setPaused?.(!this.r.paused), { signal });
    $('speedSeg').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.speed) this.setSpeed(Number(b.dataset.speed));
    }, { signal });
    $('fpsBtn').addEventListener('click', () => { cycleFps(); $('fpsBtn').textContent = fpsLabel(); }, { signal });
    $('fpsBtn').textContent = fpsLabel();
    const savedSpeed = Number(localStorage.getItem(SPEED_KEY));
    if (savedSpeed === 2 || savedSpeed === 4) this.setSpeed(savedSpeed);
    $('homeBtn').addEventListener('click', () => this.centreOnMe(), { signal });
    $('actBtn').addEventListener('click', () => this.setActionMode(!this.actionMode), { signal });
    $('quitBtn').addEventListener('click', () => { if (confirm('Leave this game?')) this.onExit(); }, { signal });
    this.logEl.addEventListener('click', e => {
      const li = (e.target as HTMLElement).closest('li');
      if (li?.dataset.tile) { const t = Number(li.dataset.tile); this.view.centreOn(this.g.x(t), this.g.y(t), Math.max(this.view.cam.zoom, 3)); }
    }, { signal });
    $('attacks').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.cancel) this.send({ type: 'cancel', attack: Number(b.dataset.cancel) });
    }, { signal });
  }
  setSpeed(v: number) {
    if (this.r.speed === undefined) return;
    this.r.speed = v;
    localStorage.setItem(SPEED_KEY, String(v));
    for (const b of $('speedSeg').querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.speed) === v);
  }
  setRatio(v: number) {
    this.ratio = Math.max(0.01, Math.min(1, v));
    $<HTMLInputElement>('ratio').value = String(Math.round(this.ratio * 100));
    $('ratioVal').textContent = `${Math.round(this.ratio * 100)}%`;
  }
  centreOnMe() {
    const p = this.me;
    if (p.tiles) this.view.centreOn(p.sumX / p.tiles, p.sumY / p.tiles, Math.max(this.view.cam.zoom, 3));
  }

  // ---------- Main bar: buildings and the troops/gold focus ----------
  private buildBar() {
    const types: Placeable[] = [...STRUCTURE_TYPES, 'warship'];
    $('buildBar').innerHTML = types.map(k => {
      const name = k === 'warship' ? 'Warship' : STRUCTURES[k].name;
      const info = k === 'warship' ? 'Patrols near a harbor and sinks enemy ships' : STRUCTURES[k].info;
      return `<button type="button" data-what="${k}" title="${esc(name)}: ${esc(info)}"><span class="ic">${ICONS[k]}</span><span class="nm">${esc(name)}</span><span class="co"></span></button>`;
    }).join('');
  }
  costOf(k: Placeable) {
    if (k === 'warship') return WARSHIP_COST;
    return structureCost(k, this.g.structures.filter(s => s.owner === this.r.me && s.type === k).length);
  }
  private refreshBuildBar() {
    for (const b of $('buildBar').querySelectorAll('button')) {
      const k = b.dataset.what as Placeable, cost = this.costOf(k);
      b.querySelector('.co')!.textContent = fmt(cost);
      b.classList.toggle('poor', this.me.gold < cost);
      b.classList.toggle('on', this.placing === k);
    }
  }
  setPlacing(k: Placeable | null) {
    if (k && this.g.spawning) { this.toast('Pick your starting spot first.'); k = null; }
    this.placing = k;
    this.view.placing = k ? { type: k, radius: RADIUS[k] ?? 0 } : null;
    document.querySelector('.tm-game')?.classList.toggle('placing', !!k);
    if (k) this.toast(`Click your land to place a ${k === 'warship' ? 'warship next to one of your harbors' : STRUCTURES[k].name.toLowerCase()}. Hold Shift to place several. Esc to cancel.`);
    this.refreshBuildBar();
  }
  /** Why the picked building can't go on tile t (null if it can). For warships, also finds the harbor. */
  placeProblem(t: number): { problem: string | null; harbor?: number } {
    const k = this.placing!, g = this.g;
    if (k !== 'warship') return { problem: buildProblem(g, this.me, t, k) };
    let best = -1, bd = 12 * 12;
    for (const s of g.structures) if (s.owner === this.r.me && s.type === 'harbor') { const d = g.dist2(s.tile, t); if (d <= bd) { bd = d; best = s.tile; } }
    if (best < 0) return { problem: g.structures.some(s => s.owner === this.r.me && s.type === 'harbor') ? 'Click closer to one of your harbors.' : 'Build a harbor first.' };
    return { problem: this.me.gold < WARSHIP_COST ? 'Not enough gold.' : null, harbor: best };
  }
  private place(t: number) {
    const k = this.placing!;
    const { problem, harbor } = this.placeProblem(t);
    if (problem) { this.toast(problem === 'Not enough gold.' ? `Not enough gold: this costs ${fmt(this.costOf(k))}.` : problem); return; }
    if (k === 'warship') this.send({ type: 'warship', tile: harbor! });
    else this.send({ type: 'build', tile: t, what: k });
    sfx('click');
    if (!this.keys.has('shift')) this.setPlacing(null);
  }
  setFocus(v: number) {
    v = Math.max(0, Math.min(100, Math.round(v / 5) * 5));
    $<HTMLInputElement>('focus').value = String(v);
    this.showRates(v);
    if (v !== this.me.focus) this.send({ type: 'focus', value: v });
  }
  /** Gold and troops per second, as they would be at focus v. */
  private showRates(v: number) {
    const p = this.me, f = p.focus;
    const gold = (p.income / goldRate(f)) * goldRate(v) * 10;
    const troops = (p.growth / troopRate(f)) * troopRate(v) * 10;
    $('goldRate').textContent = `+${fmt(Math.max(0, gold))}/s`;
    $('troopRate').textContent = `${troops < 0 ? '−' : '+'}${fmt(Math.abs(troops))}/s`;
  }

  /** Left click: start here during the spawn phase, otherwise attack (or sail, if the land isn't next to you). */
  primary(t: number) {
    if (t < 0) return;
    const g = this.g;
    if (this.placing && !g.spawning) { this.place(t); return; }
    if (this.actionMode) { this.setActionMode(false); const p = this.lastPointer; this.wheelTile = t; this.renderWheel(p.x, p.y, this.wheelItems(t), null); return; }
    if (g.spawning) { if (g.land(t)) { this.send({ type: 'spawn', tile: t }); sfx('click'); } return; }
    if (!this.me.alive) return;
    const o = g.owner[t];
    if (!g.land(t) || o === this.r.me) return;
    if (g.allied(this.r.me, o)) return this.toast(`${g.players[o].name} is your ally.`);
    if (this.borders(o)) { this.send({ type: 'attack', tile: t, ratio: this.ratio }); sfx('attack'); }
    else if (g.coastal(t)) { this.send({ type: 'boat', tile: t, ratio: this.ratio }); sfx('click'); this.toast('Transport boat launched.'); }
    else this.toast('You have no border there. Press Actions (or E) for more options.');
  }
  borders(o: number) {
    const g = this.g;
    for (const b of this.me.border) { let hit = false; g.nb(b, n => { if (g.owner[n] === o && g.land(n)) hit = true; }); if (hit) return true; }
    return false;
  }

  // ---------- Action wheel ----------
  private wheelTile = -1;
  private lastPointer = { x: 0, y: 0 };
  /** Actions button pressed: the next click on the map opens the action wheel there. */
  actionMode = false;
  setActionMode(on: boolean) {
    this.actionMode = on;
    $('actBtn').classList.toggle('on', on);
    if (on) { this.setPlacing(null); this.toast('Click a nation, land or sea for actions (ally, boat, donate, strike…). Esc cancels.'); }
  }
  openWheel(x: number, y: number) {
    const rect = this.view.canvas.getBoundingClientRect();
    const t = this.view.screenToTile(x - rect.left, y - rect.top);
    if (t < 0) return;
    this.wheelTile = t;
    this.renderWheel(x, y, this.wheelItems(t), null);
  }
  closeWheel() { $('wheel').hidden = true; }
  private renderWheel(x: number, y: number, items: WheelItem[], back: WheelItem[] | null) {
    const w = $('wheel');
    w.hidden = false;
    w.style.left = `${Math.max(110, Math.min(innerWidth - 110, x))}px`;
    w.style.top = `${Math.max(110, Math.min(innerHeight - 110, y))}px`;
    const R = items.length > 8 ? 96 : 82;
    const t = this.wheelTile, o = this.g.owner[t];
    const title = this.g.spawning ? 'Choose a start' : o ? this.g.players[o].name : this.g.land(t) ? 'Unclaimed land' : 'Open sea';
    w.innerHTML = `<button class="wc" data-i="back" title="${back ? 'Back' : 'Close'}">${back ? '↩' : '✕'}<small>${esc(title)}</small></button>` + items.map((it, i) => {
      const a = (i / items.length) * Math.PI * 2 - Math.PI / 2;
      return `<button class="wi${it.disabled ? ' off' : ''}" data-i="${i}" style="transform:translate(${Math.cos(a) * R}px,${Math.sin(a) * R}px)" title="${esc(it.disabled ?? it.label)}"><span>${it.icon}</span><em>${esc(it.label)}</em></button>`;
    }).join('');
    w.onclick = e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      if (b.dataset.i === 'back') { if (back) this.renderWheel(x, y, back, null); else this.closeWheel(); return; }
      const it = items[Number(b.dataset.i)];
      if (it.disabled) { this.toast(it.disabled); return; }
      if (it.sub) return this.renderWheel(x, y, it.sub(), items);
      it.run?.(); sfx('click'); this.closeWheel();
    };
  }
  private wheelItems(t: number): WheelItem[] {
    const g = this.g, me = this.r.me, p = this.me, o = g.owner[t];
    if (g.spawning) return g.land(t) ? [{ label: 'Start here', icon: '⚑', run: () => this.send({ type: 'spawn', tile: t }) }] : [{ label: 'Pick land', icon: '⚑', disabled: 'You must start on land.' }];
    if (!p.alive) return [{ label: 'Spectating', icon: '👁', disabled: 'You have been defeated.' }];
    const items: WheelItem[] = [];
    const hasRocket = g.structures.some(s => s.owner === me && s.type === 'rocket');
    if (o === me) {
      items.push({ label: 'Build', icon: '⌂', sub: () => STRUCTURE_TYPES.map(type => this.buildItem(t, type)) });
      const harbor = g.structures.find(s => s.owner === me && s.type === 'harbor' && g.dist2(s.tile, t) < 30 * 30);
      items.push(harbor ? { label: `Warship (${fmt(WARSHIP_COST)})`, icon: '⛴', disabled: p.gold < WARSHIP_COST ? 'Not enough gold.' : undefined, run: () => this.send({ type: 'warship', tile: harbor.tile }) }
        : { label: 'Warship', icon: '⛴', disabled: 'Open Actions near one of your harbors to build warships.' });
    } else if (g.land(t)) {
      const ally = g.allied(me, o);
      items.push({ label: `Attack (${Math.round(this.ratio * 100)}%)`, icon: '⚔', disabled: ally ? 'You cannot attack an ally.' : !this.borders(o) ? 'No shared border: send a boat instead.' : undefined, run: () => this.send({ type: 'attack', tile: t, ratio: this.ratio }) });
      const boats = g.ships.filter(s => s.owner === me && s.kind === 'transport').length;
      items.push({ label: 'Send boat', icon: '⛵', disabled: ally ? 'You cannot land on an ally.' : !g.coastal(t) ? 'Boats can only land on a coast.' : boats >= BOAT_MAX ? `At most ${BOAT_MAX} boats at a time.` : undefined, run: () => this.send({ type: 'boat', tile: t, ratio: this.ratio }) });
    }
    if (o && o !== me && g.players[o].kind !== 'tribe') items.push(...this.diplomacyItems(o));
    if (o !== me || hasRocket) items.push({
      label: 'Strike', icon: '☄', disabled: !hasRocket ? 'Build a rocket site first.' : undefined,
      sub: () => (['shell', 'hammer'] as StrikeType[]).map(k => ({
        label: `${STRIKES[k].name} (${fmt(STRIKES[k].cost)})`, icon: k === 'shell' ? '•' : '✸',
        disabled: p.gold < STRIKES[k].cost ? 'Not enough gold.' : o === me ? 'That is your own land.' : g.allied(me, o) ? 'That is an ally.' : undefined,
        run: () => this.send({ type: 'strike', tile: t, kind: k }),
      })),
    });
    if (!items.length) items.push({ label: 'Open sea', icon: '≈', disabled: 'Nothing to do here.' });
    return items;
  }
  private buildItem(t: number, type: StructureType): WheelItem {
    const g = this.g, me = this.r.me;
    const owned = g.structures.filter(s => s.owner === me && s.type === type).length;
    const cost = structureCost(type, owned), info = STRUCTURES[type];
    const icons = ICONS;
    const problem = buildProblem(g, this.me, t, type);
    const disabled = problem === 'Not enough gold.' ? `Not enough gold (${fmt(cost)}).` : problem ?? undefined;
    return { label: `${info.name} ${fmt(cost)}`, icon: icons[type], disabled: disabled ? `${disabled} ${info.info}.` : undefined, run: () => this.send({ type: 'build', tile: t, what: type }) };
  }
  private diplomacyItems(o: number): WheelItem[] {
    const g = this.g, me = this.r.me, them = g.players[o];
    const key = me < o ? `${me}:${o}` : `${o}:${me}`;
    const exp = g.alliances.get(key);
    const items: WheelItem[] = [];
    if (exp !== undefined) {
      const left = exp - g.tick;
      items.push({ label: left <= RENEW_WINDOW ? 'Renew alliance' : `Allied (${Math.ceil(left / 600)} min)`, icon: '🤝', disabled: left > RENEW_WINDOW ? `You can renew in the last ${RENEW_WINDOW / 10} s.` : g.renewals.has(`${me}>${o}`) ? 'Renewal already offered.' : undefined, run: () => this.send({ type: 'renew', to: o }) });
      items.push({ label: 'Break alliance', icon: '✂', run: () => { if (confirm(`Break your alliance with ${them.name}? You will be marked a traitor for 2 minutes.`)) this.send({ type: 'breakAlly', to: o }); } });
      items.push({ label: 'Donate troops', icon: '⚑', run: () => this.send({ type: 'donate', to: o, troops: Math.floor(this.me.troops * this.ratio), gold: 0 }) });
      items.push({ label: 'Donate gold', icon: '◎', run: () => this.send({ type: 'donate', to: o, troops: 0, gold: Math.floor(this.me.gold * this.ratio) }) });
    } else {
      const pending = g.requests.has(`${me}>${o}`), incoming = g.requests.has(`${o}>${me}`);
      items.push({ label: incoming ? 'Accept alliance' : 'Ask to ally', icon: '🤝', disabled: pending ? 'Request already sent.' : this.me.traitorUntil > g.tick ? 'Nobody trusts a traitor right now.' : undefined, run: () => this.send({ type: 'ally', to: o }) });
    }
    const embargoed = this.me.embargo.includes(o);
    items.push({ label: embargoed ? 'Lift embargo' : 'Embargo', icon: '⛔', run: () => this.send({ type: 'embargo', to: o, on: !embargoed }) });
    items.push({ label: 'Chat', icon: '✉', sub: () => CHAT.map((m, i) => ({ label: m, icon: '“', run: () => this.send({ type: 'chat', to: o, msg: i }) })) });
    return items;
  }

  // ---------- Per-frame ----------
  private lastFrame = 0;
  private lastInteract = 0;
  /** True while the player is moving the camera, so Auto frame pacing can draw every refresh. */
  interacting(now: number) {
    return now - this.lastInteract < 250 || ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].some(k => this.keys.has(k));
  }
  frame(now: number) {
    // keyboard panning, scaled by frame time so it moves at the same speed at any frame-rate cap
    const dt = this.lastFrame ? Math.min(100, now - this.lastFrame) : 16.7;
    this.lastFrame = now;
    const sp = (12 * dt / 16.7) / this.view.cam.zoom;
    if (this.keys.has('w') || this.keys.has('arrowup')) this.view.cam.y -= sp;
    if (this.keys.has('s') || this.keys.has('arrowdown')) this.view.cam.y += sp;
    if (this.keys.has('a') || this.keys.has('arrowleft')) this.view.cam.x -= sp;
    if (this.keys.has('d') || this.keys.has('arrowright')) this.view.cam.x += sp;
    this.consumeEvents(now);
    if (now - this.lastDom > 200) { this.lastDom = now; this.dom(); }
    if (now - this.lastMini > 500) { this.lastMini = now; this.view.drawMinimap($<HTMLCanvasElement>('minimap')); }
  }

  private consumeEvents(now: number) {
    const ev = this.r.events.splice(0);
    const me = this.r.me, g = this.g;
    for (const e of ev) {
      if (e.tile !== undefined) {
        const x = g.x(e.tile) + 0.5, y = g.y(e.tile) + 0.5;
        if (e.kind === 'impact') this.view.fx.push({ kind: 'blast', x, y, r: Number(e.text.match(/r=(\d+)/)?.[1] ?? 20), t0: now, dur: 1600 });
        if (e.kind === 'intercept') this.view.fx.push({ kind: 'ping', x, y, r: 14, t0: now, dur: 900 });
        if (e.kind === 'sunk') this.view.fx.push({ kind: 'splash', x, y, r: 8, t0: now, dur: 900 });
      }
      const mine = e.players.includes(me);
      const global = e.kind === 'win' || e.kind === 'elim' || e.kind === 'betray' || e.kind === 'impact';
      if (!mine && !global) continue;
      if (e.kind === 'impact' || e.kind === 'intercept') sfx(e.kind === 'impact' ? 'kill' : 'hit');
      else if (mine && (e.kind === 'chat' || e.kind === 'request')) sfx('pop');
      else if (mine && e.kind === 'elim') sfx(e.players[0] === me ? 'lose' : 'win');
      this.log(youText(e.text.replace(/ r=\d+/, '')), e.kind, e.tile);
      if (e.kind === 'win') this.end(e.players[0] === me);
    }
  }
  log(text: string, kind: string, tile?: number) {
    const li = document.createElement('li');
    li.className = `ev-${kind}`;
    li.textContent = `${fmtClock(this.g.tick)}  ${text}`;
    if (tile !== undefined) li.dataset.tile = String(tile);
    this.logEl.prepend(li);
    while (this.logEl.children.length > 60) this.logEl.lastChild!.remove();
  }

  private dom() {
    const g = this.g, p = this.me, cap = g.cap(p);
    $('troops').textContent = fmt(p.troops);
    $('troopCap').textContent = fmt(cap);
    $('troopFill').style.width = `${Math.min(100, (p.troops / cap) * 100)}%`;
    $('troopSweet').style.left = '42%';
    $('gold').textContent = fmt(p.gold);
    $('income').textContent = `+${fmt(p.income * 10)}/s`;
    this.refreshBuildBar();
    if (!this.focusDrag) { $<HTMLInputElement>('focus').value = String(p.focus); this.showRates(p.focus); }
    $('buildBar').hidden = g.spawning || !p.alive;
    $('land').textContent = `${((p.tiles / g.map.landTiles) * 100).toFixed(1)}%`;
    $('clock').textContent = fmtClock(g.tick);
    $('simMs').textContent = `${this.r.simMs.toFixed(1)} ms/tick · ${this.r.status}`;
    $('pauseBtn').textContent = this.r.paused ? '▶ Resume' : '❚❚ Pause';
    $('pauseBtn').hidden = !this.r.setPaused;
    $('speedSeg').hidden = this.r.speed === undefined;
    $('paused').hidden = !this.r.paused;
    const spawnLeft = Math.max(0, g.spawnEnds - g.tick);
    $('spawnBanner').hidden = !g.spawning;
    if (g.spawning) $('spawnBanner').innerHTML = `<b>Choose where to start.</b> Click any free land. ${p.spawned ? 'You can still move it.' : ''} Starting in ${Math.ceil(spawnLeft / 10)} s`;
    // my attacks
    const mine = g.attacks.filter(a => a.attacker === this.r.me);
    $('attacks').innerHTML = mine.map(a => `<div class="atk"><span>⚔ ${a.target ? esc(g.players[a.target].name) : 'Wild land'} · ${fmt(a.troops)}</span><button data-cancel="${a.id}" title="Call back">✕</button></div>`).join('');
    // leaderboard
    const ranked = g.players.slice(1).filter(q => q.alive && q.kind !== 'tribe').sort((a, b) => b.tiles - a.tiles);
    const myRank = ranked.indexOf(p);
    const rows = ranked.slice(0, 10);
    if (myRank >= 10) rows.push(p);
    $('leader').innerHTML = `<tr><th>#</th><th>Nation</th><th>Land</th><th>Troops</th><th>Gold</th></tr>` + rows.map(q =>
      `<tr class="${q.id === this.r.me ? 'me' : ''}${g.allied(this.r.me, q.id) ? ' ally' : ''}"><td>${ranked.indexOf(q) + 1}</td><td><i style="background:${inkColour(q, 48)}"></i>${esc(q.name)}${q.traitorUntil > g.tick ? ' <b title="Traitor">✗</b>' : ''}</td><td>${((q.tiles / g.map.landTiles) * 100).toFixed(1)}%</td><td>${fmt(q.troops)}</td><td>${fmt(q.gold)}</td></tr>`).join('');
    // incoming alliance requests as quick buttons
    const reqs = [...g.requests.keys()].filter(k => k.endsWith(`>${this.r.me}`)).map(k => Number(k.split('>')[0]));
    $('requests').innerHTML = reqs.map(o => `<div class="req">🤝 ${esc(g.players[o].name)} asks to ally <button data-acc="${o}">Accept</button></div>`).join('');
    $('requests').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b?.dataset.acc) this.send({ type: 'ally', to: Number(b.dataset.acc) }); };
  }

  private tooltip(x: number, y: number) {
    const t = this.view.hover, tip = $('tip');
    if (t < 0) { tip.hidden = true; return; }
    const g = this.g, o = g.owner[t];
    const terr = TERRAIN_NAME[g.map.terrain[t]];
    const s = g.structAt.get(t), st = s !== undefined ? g.structures.find(q => q.id === s) : undefined;
    tip.hidden = false;
    tip.style.left = `${x + 14}px`; tip.style.top = `${y + 14}px`;
    tip.innerHTML = `${o ? `<b>${esc(g.players[o].name)}</b>${g.allied(this.r.me, o) ? ' (ally)' : ''}<br>` : ''}${terr}${st ? ` · ${STRUCTURES[st.type].name}` : ''}`;
    if (this.placing) {
      const { problem } = this.placeProblem(t);
      this.view.placeOk = !problem;
      tip.innerHTML += `<br>${problem ? `<span class="bad">✕ ${esc(problem)}</span>` : `<span class="ok">✓ Click to build (${fmt(this.costOf(this.placing))})</span>`}`;
    }
  }

  toast(msg: string) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout((this as unknown as { tt: number }).tt);
    (this as unknown as { tt: number }).tt = window.setTimeout(() => t.classList.remove('show'), 2200);
  }

  end(won: boolean) {
    const o = $('endScreen');
    o.hidden = false;
    $('endTitle').textContent = won ? 'Victory' : 'The chart is redrawn';
    $('endText').textContent = won ? `You hold the seas after ${fmtClock(this.g.tick)}.` : `${this.g.players[this.g.winner]?.name ?? 'Another nation'} has won after ${fmtClock(this.g.tick)}.`;
  }
}

export const fmtClock = (tick: number) => { const s = Math.floor(tick / 10); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Event texts use the player's name; the local player is called "You", so fix the grammar. */
export function youText(t: string) {
  return t
    .replace(/\bYou's\b/g, 'Your').replace(/(?<=\S )You(r?)\b/g, 'you$1').replace(/^You (asks|wants|is)\b/, (_m, v: string) => `You ${({ asks: 'ask', wants: 'want', is: 'are' } as Record<string, string>)[v]}`);
}
