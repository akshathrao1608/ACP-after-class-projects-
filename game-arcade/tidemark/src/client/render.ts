// Draws the game as a hand-inked sea chart: parchment land, contour lines, a sea with depth rings,
// watercolour territory washes with inked borders. Reads simulation state; never changes it.
import { Game, DEEP, SHALLOW, LOWLAND, HIGHLAND, MOUNTAIN, STRIKES, type Player } from '../sim/index.ts';
import { hash3 } from '../sim/rng.ts';

export interface Camera { x: number; y: number; zoom: number } // world tile at the screen's top-left, pixels per tile

export interface Fx { kind: 'blast' | 'splash' | 'ping'; x: number; y: number; r: number; t0: number; dur: number }

function hsl(h: number, s: number, l: number): [number, number, number] {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
export const inkColour = (p: Player, l = 34) => { const [r, g, b] = hsl(p.hue, 55, l); return `rgb(${r},${g},${b})`; };
const rgba32 = (r: number, g: number, b: number, a: number) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;

export class Renderer {
  g: Game;
  me: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  base: HTMLCanvasElement;
  terr: HTMLCanvasElement;
  terrCtx: CanvasRenderingContext2D;
  img: ImageData;
  px: Uint32Array;
  fill = new Uint32Array(0);
  edge = new Uint32Array(0);
  hatch = new Uint32Array(0);
  cam: Camera = { x: 0, y: 0, zoom: 1 };
  fx: Fx[] = [];
  mountains: number[] = [];
  hover = -1;
  /** Building being placed from the bar: drawn as a ghost at the hovered tile. */
  placing: { type: string; radius: number } | null = null;
  placeOk = false;
  /** Fraction of the way to the next tick, set by the game loop before each draw. */
  alpha = 0;
  dpr = 1;

  constructor(g: Game, me: number, canvas: HTMLCanvasElement) {
    this.g = g; this.me = me; this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.base = document.createElement('canvas');
    this.terr = document.createElement('canvas');
    this.base.width = this.terr.width = g.W;
    this.base.height = this.terr.height = g.H;
    this.terrCtx = this.terr.getContext('2d')!;
    this.img = this.terrCtx.createImageData(g.W, g.H);
    this.px = new Uint32Array(this.img.data.buffer);
    this.palette();
    this.drawBase();
    g.trackChanges = true;
    this.redrawAllTerritory();
  }

  /** Per-player colours: a light wash for the interior, a hatched stroke and a dark ink border. */
  palette() {
    const n = this.g.players.length;
    this.fill = new Uint32Array(n); this.edge = new Uint32Array(n); this.hatch = new Uint32Array(n);
    for (let i = 1; i < n; i++) {
      const p = this.g.players[i];
      const tribe = p.kind === 'tribe';
      const [r, gg, b] = hsl(p.hue, tribe ? 18 : 52, tribe ? 50 : 54);
      const [er, eg, eb] = hsl(p.hue, tribe ? 20 : 60, tribe ? 32 : 28);
      this.fill[i] = rgba32(r, gg, b, tribe ? 60 : 92);
      this.hatch[i] = rgba32(r, gg, b, tribe ? 90 : 150);
      this.edge[i] = rgba32(er, eg, eb, 235);
    }
  }

  // ---------- The chart itself (drawn once) ----------
  drawBase() {
    const g = this.g, W = g.W, H = g.H, T = g.map.terrain, E = g.map.elev;
    const bctx = this.base.getContext('2d')!;
    const im = bctx.createImageData(W, H), d = new Uint32Array(im.data.buffer);
    // distance from the coast at sea (up to 7 tiles), for the ringed shoreline of old charts
    const coastDist = new Uint8Array(W * H).fill(255);
    let q: number[] = [];
    for (let t = 0; t < W * H; t++) if (T[t] <= SHALLOW) { let c = false; g.nb(t, n => { if (T[n] >= LOWLAND) c = true; }); if (c) { coastDist[t] = 1; q.push(t); } }
    for (let r = 2; r <= 7 && q.length; r++) {
      const nq: number[] = [];
      for (const t of q) g.nb(t, n => { if (T[n] <= SHALLOW && coastDist[n] === 255) { coastDist[n] = r; nq.push(n); } });
      q = nq;
    }
    const band = (v: number) => v >> 5;
    for (let t = 0; t < W * H; t++) {
      const x = t % W, y = (t / W) | 0, tt = T[t], e = E[t];
      const grain = (hash3(x, y, 5) - 0.5) * 10;
      let r: number, gg: number, b: number;
      if (tt <= SHALLOW) {
        const k = Math.min(1, e / 200);
        r = 214 - k * 40 + grain * 0.4; gg = 224 - k * 30 + grain * 0.4; b = 214 - k * 14 + grain * 0.4;
        const cd = coastDist[t];
        if (cd === 1) { r -= 46; gg -= 40; b -= 34; }
        else if (cd === 3 || (cd === 6 && (x + y) % 2 === 0)) { r -= 22; gg -= 18; b -= 14; }
        // depth contours: dotted lines where the depth band changes
        let edge = false; g.nb(t, n => { if (T[n] <= SHALLOW && band(E[n]) > band(e)) edge = true; });
        if (edge && (x + y) % 3 !== 0) { r -= 26; gg -= 20; b -= 12; }
      } else {
        const k = e / 255;
        r = 236 - k * 46 + grain; gg = 224 - k * 56 + grain; b = 190 - k * 80 + grain;
        if (tt === MOUNTAIN) { r -= 8; gg -= 12; b -= 16; }
        let coast = false, contour = false;
        g.nb(t, n => { if (T[n] <= SHALLOW) coast = true; else if (band(E[n]) > band(e)) contour = true; });
        if (coast) { r = 58; gg = 46; b = 34; }
        else if (contour) { r -= 50; gg -= 62; b -= 70; }
      }
      d[t] = rgba32(clamp(r), clamp(gg), clamp(b), 255);
      if (tt === MOUNTAIN && hash3(x, y, 9) < 0.035) this.mountains.push(t);
      else if (tt === HIGHLAND && hash3(x, y, 11) < 0.006) this.mountains.push(t);
    }
    bctx.putImageData(im, 0, 0);
    // Rhumb lines and compass roses, faintly, out at sea
    bctx.save();
    bctx.globalAlpha = 0.16; bctx.strokeStyle = '#5a4630'; bctx.lineWidth = Math.max(0.6, W / 2400);
    const roses = this.roseSpots();
    for (const [rx, ry] of roses) for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      bctx.beginPath(); bctx.moveTo(rx, ry); bctx.lineTo(rx + Math.cos(ang) * W, ry + Math.sin(ang) * W); bctx.stroke();
    }
    bctx.restore();
    for (const [rx, ry] of roses) drawRose(bctx, rx, ry, Math.min(W, H) * 0.06);
    // Neat-line frame with degree ticks
    bctx.strokeStyle = '#3a2e22'; bctx.lineWidth = Math.max(1, W / 900);
    bctx.strokeRect(1, 1, W - 2, H - 2);
    for (let x = 0; x < W; x += W / 36) { bctx.beginPath(); bctx.moveTo(x, 0); bctx.lineTo(x, (x / (W / 36)) % 2 ? 4 : 8); bctx.moveTo(x, H); bctx.lineTo(x, H - ((x / (W / 36)) % 2 ? 4 : 8)); bctx.stroke(); }
  }
  roseSpots(): [number, number][] {
    const g = this.g, out: [number, number][] = [];
    for (let k = 0; k < 400 && out.length < 3; k++) {
      const x = Math.floor(hash3(k, 1, g.cfg.seed) * g.W * 0.8 + g.W * 0.1), y = Math.floor(hash3(k, 2, g.cfg.seed) * g.H * 0.8 + g.H * 0.1);
      const r = Math.floor(Math.min(g.W, g.H) * 0.06);
      let wet = true;
      for (let a = 0; a < 8 && wet; a++) { const xx = Math.round(x + Math.cos(a) * r), yy = Math.round(y + Math.sin(a) * r); if (!g.inBounds(xx, yy) || g.map.terrain[g.idx(xx, yy)] !== DEEP) wet = false; }
      if (wet && g.map.terrain[g.idx(x, y)] === DEEP && out.every(([ox, oy]) => (ox - x) ** 2 + (oy - y) ** 2 > (g.W / 4) ** 2)) out.push([x, y]);
    }
    return out;
  }

  // ---------- Territory ----------
  // The territory layer is uploaded to the GPU in 64×64 blocks: only blocks with a changed tile
  // are re-sent. (Uploading one rectangle around all changes meant re-sending most of the map
  // every frame once nations fought on several fronts at once.)
  private static readonly B = 64;
  private bw = 0;
  private blockDirty = new Uint8Array(0);
  private dirtyList: number[] = [];
  private block: ImageData | null = null;
  private paintTile(t: number) {
    const g = this.g, o = g.owner[t];
    if (!o) { this.px[t] = 0; return; }
    const W = g.W, x = t % W, y = (t - x) / W, own = g.owner;
    const edge = (x > 0 && own[t - 1] !== o) || (x < W - 1 && own[t + 1] !== o) || (y > 0 && own[t - W] !== o) || (y < g.H - 1 && own[t + W] !== o);
    this.px[t] = edge ? this.edge[o] : (x + y) % 5 === 0 ? this.hatch[o] : this.fill[o];
  }
  redrawAllTerritory() {
    for (let t = 0; t < this.px.length; t++) this.paintTile(t);
    this.terrCtx.putImageData(this.img, 0, 0);
    this.g.changed.length = 0;
    this.blockDirty.fill(0); this.dirtyList.length = 0;
  }
  private markBlock(x: number, y: number) {
    const b = ((y / Renderer.B) | 0) * this.bw + ((x / Renderer.B) | 0);
    if (!this.blockDirty[b]) { this.blockDirty[b] = 1; this.dirtyList.push(b); }
  }
  /** Repaints the tiles that changed hands (and their neighbours), then uploads only the touched blocks. */
  flushTerritory() {
    const g = this.g, ch = g.changed, W = g.W, H = g.H, B = Renderer.B;
    if (!ch.length) return;
    if (ch.length > this.px.length / 6) { this.redrawAllTerritory(); return; }
    if (!this.bw) {
      this.bw = Math.ceil(W / B);
      this.blockDirty = new Uint8Array(this.bw * Math.ceil(H / B));
      this.block = this.terrCtx.createImageData(B, B);
    }
    for (let i = 0; i < ch.length; i++) {
      const t = ch[i], x = t % W, y = (t - x) / W;
      this.paintTile(t);
      if (x > 0) this.paintTile(t - 1);
      if (x < W - 1) this.paintTile(t + 1);
      if (y > 0) this.paintTile(t - W);
      if (y < H - 1) this.paintTile(t + W);
      this.markBlock(x, y);
      // a neighbour across a block edge changed colour too
      if (x % B === 0 && x > 0) this.markBlock(x - 1, y);
      if (x % B === B - 1 && x < W - 1) this.markBlock(x + 1, y);
      if (y % B === 0 && y > 0) this.markBlock(x, y - 1);
      if (y % B === B - 1 && y < H - 1) this.markBlock(x, y + 1);
    }
    ch.length = 0;
    const blk = this.block!, out = new Uint32Array(blk.data.buffer), px = this.px;
    for (const b of this.dirtyList) {
      this.blockDirty[b] = 0;
      const bx = (b % this.bw) * B, by = ((b / this.bw) | 0) * B;
      const w = Math.min(B, W - bx), h = Math.min(B, H - by);
      for (let r = 0; r < h; r++) out.set(px.subarray((by + r) * W + bx, (by + r) * W + bx + w), r * B);
      this.terrCtx.putImageData(blk, bx, by, 0, 0, w, h);
    }
    this.dirtyList.length = 0;
  }

  // ---------- Camera ----------
  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
  }
  screenToTile(sx: number, sy: number): number {
    const x = Math.floor(this.cam.x + sx / this.cam.zoom), y = Math.floor(this.cam.y + sy / this.cam.zoom);
    return this.g.inBounds(x, y) ? this.g.idx(x, y) : -1;
  }
  fitWorld() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    this.cam.zoom = Math.min(w / this.g.W, h / this.g.H);
    this.cam.x = -(w / this.cam.zoom - this.g.W) / 2; this.cam.y = -(h / this.cam.zoom - this.g.H) / 2;
  }
  centreOn(tx: number, ty: number, zoom?: number) {
    if (zoom) this.cam.zoom = zoom;
    this.cam.x = tx - this.canvas.clientWidth / this.cam.zoom / 2;
    this.cam.y = ty - this.canvas.clientHeight / this.cam.zoom / 2;
  }
  zoomAt(sx: number, sy: number, factor: number) {
    const wx = this.cam.x + sx / this.cam.zoom, wy = this.cam.y + sy / this.cam.zoom;
    const min = Math.min(this.canvas.clientWidth / this.g.W, this.canvas.clientHeight / this.g.H) * 0.8;
    this.cam.zoom = Math.max(min, Math.min(40, this.cam.zoom * factor));
    this.cam.x = wx - sx / this.cam.zoom; this.cam.y = wy - sy / this.cam.zoom;
  }

  // ---------- Frame ----------
  draw(now: number) {
    this.flushTerritory();
    const { ctx, cam, g } = this, dpr = this.dpr;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#2b2219'; ctx.fillRect(0, 0, W, H);
    const z = cam.zoom * dpr;
    ctx.setTransform(z, 0, 0, z, -cam.x * z, -cam.y * z);
    ctx.imageSmoothingEnabled = cam.zoom < 1.5;
    ctx.drawImage(this.base, 0, 0);
    ctx.drawImage(this.terr, 0, 0);
    const view = { x0: cam.x, y0: cam.y, x1: cam.x + this.canvas.clientWidth / cam.zoom, y1: cam.y + this.canvas.clientHeight / cam.zoom };
    const inView = (x: number, y: number, m = 2) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;
    const lw = 1 / cam.zoom;

    // Mountain hachures (only when zoomed in enough to read them)
    if (cam.zoom >= 2.5) {
      ctx.strokeStyle = 'rgba(70,52,34,.75)'; ctx.lineWidth = 1.2 * lw; ctx.beginPath();
      for (const t of this.mountains) {
        const x = g.x(t) + 0.5, y = g.y(t) + 0.5;
        if (!inView(x, y)) continue;
        const s = g.map.terrain[t] === MOUNTAIN ? 2.2 : 1.4;
        ctx.moveTo(x - s, y + s * 0.6); ctx.lineTo(x, y - s * 0.7); ctx.lineTo(x + s, y + s * 0.6);
      }
      ctx.stroke();
    }

    // Rail links
    this.drawRails(ctx, lw);
    // Structures
    for (const s of g.structures) {
      const x = g.x(s.tile) + 0.5, y = g.y(s.tile) + 0.5;
      if (!inView(x, y, 6)) continue;
      drawStructure(ctx, s.type, x, y, Math.max(2.2, 7 / cam.zoom), inkColour(g.players[s.owner], 26), lw);
    }
    // Ships
    for (const sh of g.ships) {
      const x0 = (sh.cell % g.map.cw) * 4 + 2, y0 = Math.floor(sh.cell / g.map.cw) * 4 + 2;
      const next = sh.path[Math.min(sh.path.length - 1, sh.step + 1)] ?? sh.cell;
      const nx = (next % g.map.cw) * 4 + 2, ny = Math.floor(next / g.map.cw) * 4 + 2;
      // Ships move one sea cell per tick: glide between cells instead of hopping.
      const cx = x0 + (nx - x0) * this.alpha, cy = y0 + (ny - y0) * this.alpha;
      if (!inView(cx, cy, 6)) continue;
      const ang = Math.atan2(ny - y0, nx - x0);
      drawShip(ctx, sh.kind, cx, cy, ang, Math.max(2.5, 8 / cam.zoom), inkColour(g.players[sh.owner], 30), lw);
    }
    // Strikes in flight: a dashed arc and a shell on it
    for (const st of g.strikes) {
      const fx = g.x(st.from), fy = g.y(st.from), tx = g.x(st.to), ty = g.y(st.to);
      const mx = (fx + tx) / 2, my = (fy + ty) / 2 - Math.hypot(tx - fx, ty - fy) * 0.3;
      ctx.setLineDash([4 * lw, 4 * lw]); ctx.strokeStyle = 'rgba(140,30,20,.7)'; ctx.lineWidth = 1.5 * lw;
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke(); ctx.setLineDash([]);
      const k = Math.min(1, (st.t + this.alpha) / st.dur), px = (1 - k) * (1 - k) * fx + 2 * (1 - k) * k * mx + k * k * tx, py = (1 - k) * (1 - k) * fy + 2 * (1 - k) * k * my + k * k * ty;
      ctx.fillStyle = '#8c1e14'; ctx.beginPath(); ctx.arc(px, py, Math.max(1.5, 5 / cam.zoom), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(140,30,20,.5)'; ctx.beginPath(); ctx.arc(tx, ty, STRIKES[st.kind].radius, 0, Math.PI * 2); ctx.stroke();
    }
    // Effects
    this.fx = this.fx.filter(f => now - f.t0 < f.dur);
    for (const f of this.fx) {
      const k = Math.max(0, Math.min(1, (now - f.t0) / f.dur)); // clamped: a negative radius makes arc() throw
      if (f.kind === 'blast') {
        ctx.fillStyle = `rgba(160,50,20,${0.55 * (1 - k)})`; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.4 + k * 0.7), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(60,30,20,${1 - k})`; ctx.lineWidth = 2 * lw; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.5 + k), 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.strokeStyle = f.kind === 'splash' ? `rgba(30,60,90,${1 - k})` : `rgba(180,120,20,${1 - k})`; ctx.lineWidth = 2 * lw;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.3 + k), 0, Math.PI * 2); ctx.stroke();
      }
    }
    // Hover outline
    if (this.hover >= 0) {
      ctx.strokeStyle = 'rgba(30,20,10,.8)'; ctx.lineWidth = 1.5 * lw;
      ctx.strokeRect(g.x(this.hover), g.y(this.hover), 1, 1);
      if (this.placing) {
        const x = g.x(this.hover) + 0.5, y = g.y(this.hover) + 0.5, col = this.placeOk ? 'rgba(47,107,58,.9)' : 'rgba(140,30,20,.9)';
        if (this.placing.radius) {
          ctx.setLineDash([4 * lw, 3 * lw]); ctx.strokeStyle = col; ctx.lineWidth = 1.5 * lw;
          ctx.beginPath(); ctx.arc(x, y, this.placing.radius, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.globalAlpha = 0.75;
        if (this.placing.type === 'warship') { ctx.strokeStyle = col; ctx.lineWidth = 2 * lw; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.stroke(); }
        else drawStructure(ctx, this.placing.type, x, y, Math.max(2.2, 9 / cam.zoom), col, lw);
        ctx.globalAlpha = 1;
      }
    }
    // Nation names, sized to their land; skipped when too small to read
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 1; i < g.players.length; i++) {
      const p = g.players[i];
      if (!p.alive || p.tiles < 12) continue;
      const x = p.sumX / p.tiles + 0.5, y = p.sumY / p.tiles + 0.5;
      if (!inView(x, y, 30)) continue;
      const size = Math.min(60, Math.max(2, Math.sqrt(p.tiles) * 0.3));
      if (size * cam.zoom < (i === this.me ? 9 : 11)) continue;
      ctx.font = `${p.kind === 'tribe' ? 'italic ' : ''}600 ${size}px "Iowan Old Style", Palatino, Georgia, serif`;
      ctx.lineWidth = size * 0.22; ctx.strokeStyle = 'rgba(244,234,210,.85)'; ctx.fillStyle = '#2a2016';
      const label = p.name + (g.allied(this.me, i) ? ' ⚓' : '') + (p.traitorUntil > g.tick ? ' ✗' : '');
      ctx.strokeText(label, x, y); ctx.fillText(label, x, y);
      ctx.font = `${size * 0.6}px Georgia, serif`;
      const tr = fmt(p.troops);
      ctx.strokeText(tr, x, y + size * 0.85); ctx.fillText(tr, x, y + size * 0.85);
    }
  }

  private drawRails(ctx: CanvasRenderingContext2D, lw: number) {
    const g = this.g;
    const depots = g.structures.filter(s => s.type === 'depot');
    if (!depots.length) return;
    ctx.strokeStyle = 'rgba(40,30,20,.55)'; ctx.lineWidth = 1.4 * lw; ctx.setLineDash([3 * lw, 2 * lw]);
    ctx.beginPath();
    for (const d of depots) for (const s of g.structures) {
      if (s.type !== 'town' || s.owner !== d.owner || g.dist2(s.tile, d.tile) > 120 * 120) continue;
      ctx.moveTo(g.x(d.tile) + 0.5, g.y(d.tile) + 0.5); ctx.lineTo(g.x(s.tile) + 0.5, g.y(s.tile) + 0.5);
    }
    ctx.stroke(); ctx.setLineDash([]);
  }

  /** Small overview map (drawn on its own canvas a few times a second). */
  drawMinimap(mc: HTMLCanvasElement) {
    const c = mc.getContext('2d')!;
    c.imageSmoothingEnabled = true;
    c.drawImage(this.base, 0, 0, mc.width, mc.height);
    c.drawImage(this.terr, 0, 0, mc.width, mc.height);
    const sx = mc.width / this.g.W, sy = mc.height / this.g.H;
    c.strokeStyle = '#8c1e14'; c.lineWidth = 1.5;
    c.strokeRect(this.cam.x * sx, this.cam.y * sy, (this.canvas.clientWidth / this.cam.zoom) * sx, (this.canvas.clientHeight / this.cam.zoom) * sy);
  }
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
export function fmt(n: number): string {
  const a = Math.abs(n);
  const t = (v: number, s: string) => (v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100) + s;
  if (a >= 1e9) return t(n / 1e9, 'B');
  if (a >= 1e6) return t(n / 1e6, 'M');
  if (a >= 1e3) return t(n / 1e3, 'k');
  return String(Math.floor(n));
}

function drawRose(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.save(); c.translate(x, y);
  c.strokeStyle = '#4a3a28'; c.fillStyle = 'rgba(74,58,40,.75)'; c.lineWidth = Math.max(0.6, r / 60);
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(0, 0, r * 0.82, 0, Math.PI * 2); c.stroke();
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82); c.lineTo(Math.cos(a) * r * (i % 4 ? 0.9 : 1), Math.sin(a) * r * (i % 4 ? 0.9 : 1)); c.stroke(); }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2, long = i % 2 === 0 ? r * 0.95 : r * 0.55, w = r * 0.09;
    c.beginPath(); c.moveTo(Math.cos(a) * long, Math.sin(a) * long);
    c.lineTo(Math.cos(a + Math.PI / 2) * w, Math.sin(a + Math.PI / 2) * w); c.lineTo(0, 0);
    c.closePath(); c.fill();
    c.beginPath(); c.moveTo(Math.cos(a) * long, Math.sin(a) * long);
    c.lineTo(Math.cos(a - Math.PI / 2) * w, Math.sin(a - Math.PI / 2) * w); c.lineTo(0, 0); c.closePath(); c.stroke();
  }
  c.font = `bold ${r * 0.22}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('N', 0, -r * 1.15);
  c.restore();
}

export function drawStructure(c: CanvasRenderingContext2D, type: string, x: number, y: number, s: number, col: string, lw: number) {
  c.save(); c.translate(x, y);
  c.fillStyle = '#f2e8cf'; c.strokeStyle = col; c.lineWidth = Math.max(lw, s * 0.16);
  c.beginPath();
  switch (type) {
    case 'town': c.arc(0, 0, s * 0.55, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = col; c.beginPath(); c.arc(0, 0, s * 0.22, 0, Math.PI * 2); c.fill(); break;
    case 'harbor': c.arc(0, 0, s * 0.55, 0, Math.PI * 2); c.fill(); c.stroke(); c.beginPath(); c.moveTo(0, -s * 0.35); c.lineTo(0, s * 0.35); c.moveTo(-s * 0.3, s * 0.1); c.quadraticCurveTo(0, s * 0.5, s * 0.3, s * 0.1); c.moveTo(-s * 0.2, -s * 0.2); c.lineTo(s * 0.2, -s * 0.2); c.stroke(); break;
    case 'fort': c.rect(-s * 0.5, -s * 0.5, s, s); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-s * 0.5, -s * 0.5); c.lineTo(s * 0.5, s * 0.5); c.moveTo(s * 0.5, -s * 0.5); c.lineTo(-s * 0.5, s * 0.5); c.stroke(); break;
    case 'depot': c.rect(-s * 0.6, -s * 0.35, s * 1.2, s * 0.7); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-s * 0.6, 0); c.lineTo(s * 0.6, 0); for (let i = -2; i <= 2; i++) { c.moveTo(i * s * 0.22, -s * 0.2); c.lineTo(i * s * 0.22, s * 0.2); } c.stroke(); break;
    case 'rocket': c.moveTo(0, -s * 0.7); c.lineTo(s * 0.5, s * 0.5); c.lineTo(-s * 0.5, s * 0.5); c.closePath(); c.fill(); c.stroke(); break;
    case 'market': c.moveTo(0, -s * 0.6); c.lineTo(s * 0.6, 0); c.lineTo(0, s * 0.6); c.lineTo(-s * 0.6, 0); c.closePath(); c.fill(); c.stroke(); c.fillStyle = col; c.beginPath(); c.arc(0, 0, s * 0.18, 0, Math.PI * 2); c.fill(); break;
    case 'barracks': c.moveTo(0, -s * 0.6); c.lineTo(s * 0.6, s * 0.45); c.lineTo(-s * 0.6, s * 0.45); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.moveTo(0, -s * 0.1); c.lineTo(0, s * 0.45); c.stroke(); break;
    case 'battery': c.arc(0, 0, s * 0.55, 0, Math.PI * 2); c.fill(); c.stroke(); c.beginPath(); c.arc(0, 0, s * 0.28, 0, Math.PI * 2); c.moveTo(-s * 0.55, 0); c.lineTo(s * 0.55, 0); c.moveTo(0, -s * 0.55); c.lineTo(0, s * 0.55); c.stroke(); break;
  }
  c.restore();
}

function drawShip(c: CanvasRenderingContext2D, kind: string, x: number, y: number, ang: number, s: number, col: string, lw: number) {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.fillStyle = kind === 'trade' ? '#f2e8cf' : col; c.strokeStyle = kind === 'trade' ? col : '#2a2016'; c.lineWidth = Math.max(lw, s * 0.12);
  c.beginPath(); c.moveTo(s * 0.7, 0); c.lineTo(s * 0.2, -s * 0.35); c.lineTo(-s * 0.6, -s * 0.3); c.lineTo(-s * 0.6, s * 0.3); c.lineTo(s * 0.2, s * 0.35); c.closePath();
  c.fill(); c.stroke();
  if (kind === 'warship') { c.fillStyle = '#2a2016'; c.fillRect(-s * 0.2, -s * 0.12, s * 0.5, s * 0.24); }
  c.restore();
}

