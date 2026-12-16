// Canvas effects: the star (with one thin orbit per kind of generator owned), click particles
// and floating numbers. All of it is skipped or simplified under reduced motion.
import { GENERATORS } from '../config/generators.ts';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; hue: string; len: number }
interface Floater { x: number; y: number; text: string; life: number; max: number; colour: string; size: number }

export class Fx {
  private star: HTMLCanvasElement; private sctx: CanvasRenderingContext2D;
  private fx: HTMLCanvasElement; private fctx: CanvasRenderingContext2D;
  private parts: Particle[] = []; private floats: Floater[] = [];
  private press = 0; private dpr = 1;
  calm = false;      // reduced motion
  particles = true;

  constructor(star: HTMLCanvasElement, fx: HTMLCanvasElement) {
    this.star = star; this.sctx = star.getContext('2d')!;
    this.fx = fx; this.fctx = fx.getContext('2d')!;
    this.resize();
  }
  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.star, this.fx]) { c.width = Math.round(c.clientWidth * this.dpr); c.height = Math.round(c.clientHeight * this.dpr); }
  }

  /** A click on the star at page position (x, y). */
  burst(x: number, y: number, text: string) {
    this.press = 1;
    this.float(x, y - 10, text, '#ffd796', 18);
    if (this.calm || !this.particles) return;
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 160;
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.5 + Math.random() * 0.4, hue: Math.random() < 0.7 ? '#ffb547' : '#ffe9c2', len: 6 + Math.random() * 8 });
    }
    if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
  }
  float(x: number, y: number, text: string, colour = '#ffd796', size = 16) {
    this.floats.push({ x: x + (Math.random() - 0.5) * 30, y, text, life: 0, max: this.calm ? 0.8 : 1.2, colour, size });
    if (this.floats.length > 60) this.floats.shift();
  }
  sparkle(x: number, y: number, colour: string, n = 24) {
    if (this.calm || !this.particles) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 220;
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.6 + Math.random() * 0.6, hue: colour, len: 4 + Math.random() * 10 });
    }
  }

  /** Draws one frame. t: seconds; dt: seconds since the last frame; gens: owned counts; heat: 0–1 brightness from buffs. */
  draw(t: number, dt: number, gens: number[], heat: number, dimmed: boolean) {
    this.drawStar(t, gens, heat, dimmed);
    this.drawFx(dt);
    this.press = Math.max(0, this.press - dt * 6);
  }

  private drawStar(t: number, gens: number[], heat: number, dimmed: boolean) {
    const c = this.sctx, W = this.star.width, H = this.star.height, d = this.dpr;
    c.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.2;
    const pulse = this.calm ? 0 : Math.sin(t * 1.6) * 0.03;
    const r = R * (1 + pulse - this.press * 0.05);

    // orbits: one ellipse per generator kind owned, with dots for how many
    c.lineWidth = 1 * d;
    let ring = 0;
    for (let i = 0; i < gens.length; i++) {
      if (!gens[i]) continue;
      const rx = R * (1.45 + ring * 0.16), ry = rx * 0.34, tilt = -0.32 + (ring % 3) * 0.08;
      c.save(); c.translate(cx, cy); c.rotate(tilt);
      c.strokeStyle = `rgba(150,140,255,${0.32 - ring * 0.012})`;
      c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); c.stroke();
      const dots = Math.min(12, gens[i]), speed = 0.25 / (1 + ring * 0.25);
      c.fillStyle = ring % 2 ? '#7ee6ff' : '#ffd796';
      for (let k = 0; k < dots; k++) {
        const a = (this.calm ? 0 : t * speed) + (k / dots) * Math.PI * 2 + i;
        const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
        if (y < 0 && Math.abs(x) < r * 0.9) continue; // behind the star
        c.beginPath(); c.arc(x, y, 1.6 * d, 0, Math.PI * 2); c.fill();
      }
      c.font = `${10 * d}px ${getComputedStyle(document.body).fontFamily}`;
      c.restore();
      ring++;
    }

    // corona rays (thin line art)
    c.save(); c.translate(cx, cy);
    const rays = 36;
    c.strokeStyle = dimmed ? 'rgba(180,120,255,.35)' : `rgba(255,181,71,${0.25 + heat * 0.35})`;
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * Math.PI * 2 + (this.calm ? 0 : t * 0.05);
      const wob = this.calm ? 0 : Math.sin(t * 2 + k * 1.7) * 0.08;
      c.beginPath(); c.moveTo(Math.cos(a) * r * 1.08, Math.sin(a) * r * 1.08);
      c.lineTo(Math.cos(a) * r * (1.28 + wob + (k % 3 === 0 ? 0.12 : 0) + heat * 0.15), Math.sin(a) * r * (1.28 + wob + (k % 3 === 0 ? 0.12 : 0) + heat * 0.15));
      c.stroke();
    }
    c.restore();

    // the star itself
    const glow = c.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 2.4);
    glow.addColorStop(0, `rgba(255,190,90,${0.35 + heat * 0.25})`); glow.addColorStop(1, 'rgba(255,120,40,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(cx, cy, r * 2.4, 0, Math.PI * 2); c.fill();
    const body = c.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.05, cx, cy, r);
    body.addColorStop(0, '#fffaf0'); body.addColorStop(0.35, dimmed ? '#d9b7ff' : '#ffd58a'); body.addColorStop(0.8, dimmed ? '#7a4dc0' : '#ff8a3d'); body.addColorStop(1, dimmed ? '#3d1f6e' : '#b8381c');
    c.fillStyle = body; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    // surface granules
    if (!this.calm) {
      c.strokeStyle = 'rgba(255,240,210,.18)'; c.lineWidth = 1 * d;
      for (let k = 0; k < 5; k++) {
        const a = t * 0.2 + k * 1.3, rr = r * (0.35 + 0.12 * k);
        c.beginPath(); c.arc(cx, cy, rr, a, a + 0.9); c.stroke();
      }
    }
    c.strokeStyle = 'rgba(255,230,190,.6)'; c.lineWidth = 1 * d;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
    void GENERATORS;
  }

  private drawFx(dt: number) {
    const c = this.fctx, d = this.dpr;
    c.clearRect(0, 0, this.fx.width, this.fx.height);
    if (!this.parts.length && !this.floats.length) return;
    c.lineCap = 'round';
    this.parts = this.parts.filter(p => (p.life += dt) < p.max);
    for (const p of this.parts) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy = p.vy * 0.94 + 30 * dt;
      const k = 1 - p.life / p.max, sp = Math.hypot(p.vx, p.vy) || 1;
      c.strokeStyle = p.hue; c.globalAlpha = k; c.lineWidth = 1.4 * d;
      c.beginPath(); c.moveTo(p.x * d, p.y * d); c.lineTo((p.x - (p.vx / sp) * p.len * k) * d, (p.y - (p.vy / sp) * p.len * k) * d); c.stroke();
    }
    this.floats = this.floats.filter(f => (f.life += dt) < f.max);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const f of this.floats) {
      const k = f.life / f.max;
      c.globalAlpha = 1 - k * k;
      c.font = `600 ${f.size * d}px "Avenir Next", system-ui, sans-serif`;
      c.fillStyle = f.colour; c.shadowColor = 'rgba(255,181,71,.6)'; c.shadowBlur = 8 * d;
      c.fillText(f.text, f.x * d, (f.y - k * (this.calm ? 20 : 60)) * d);
    }
    c.shadowBlur = 0; c.globalAlpha = 1;
  }
}
