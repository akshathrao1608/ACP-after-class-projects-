// Procedural map generation: fractal value noise shaped into continents and islands.
// Only +, -, *, / and Math.sqrt/floor are used, so the same seed gives the same map everywhere.
import { hash3 } from './rng.ts';
import { DEEP, SHALLOW, LOWLAND, HILLS, HIGHLAND, MOUNTAIN, COARSE } from './constants.ts';
import type { WorldData } from './world.ts';

export interface GameMap {
  width: number;
  height: number;
  terrain: Uint8Array; // terrain code per tile
  elev: Uint8Array; // 0–255: height above sea on land, depth below it at sea
  landTiles: number;
  // Coarse water grid for ship navigation (one cell per COARSE×COARSE tiles)
  cw: number;
  ch: number;
  water: Uint8Array; // 1 if the coarse cell is navigable
  body: Int32Array; // connected sea id per coarse cell (-1 for land)
}

const smooth = (t: number) => t * t * (3 - 2 * t);

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash3(ix, iy, seed), b = hash3(ix + 1, iy, seed), c = hash3(ix, iy + 1, seed), d = hash3(ix + 1, iy + 1, seed);
  const top = a + (b - a) * fx, bot = c + (d - c) * fx;
  return top + (bot - top) * fy;
}

function fbm(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * f, y * f, seed + o * 1013) * amp;
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

export function generateMap(width: number, height: number, seed: number): GameMap {
  const n = width * height;
  const h = new Float32Array(n);
  // Feature size scales with the map so small and huge maps look alike.
  const scale = 1 / (Math.min(width, height) / 4.2);
  // A handful of continent centres lift the land; the edges are pushed down to make an ocean rim.
  const blobs: { x: number; y: number; r: number }[] = [];
  const nb = 4 + Math.floor(hash3(1, 2, seed) * 4);
  for (let i = 0; i < nb; i++) {
    blobs.push({ x: (0.12 + hash3(i, 7, seed) * 0.76) * width, y: (0.15 + hash3(i, 9, seed) * 0.7) * height, r: (0.16 + hash3(i, 11, seed) * 0.2) * Math.min(width, height) * 1.6 });
  }
  const octaves = width >= 1500 ? 7 : 6;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = fbm(x * scale, y * scale, seed, octaves);
      let lift = 0;
      for (const b of blobs) {
        const dx = (x - b.x) / b.r, dy = (y - b.y) / b.r;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 1) lift += (1 - d) * (1 - d) * 0.5;
      }
      const ex = Math.min(x, width - 1 - x) / width, ey = Math.min(y, height - 1 - y) / height;
      const edge = Math.min(ex * 7, ey * 5, 1);
      v = v * 0.75 + lift * 0.45;
      v = v * (0.35 + 0.65 * edge);
      // Ridges: sharp lines of high ground inside continents
      const r = 1 - Math.abs(fbm(x * scale * 1.7, y * scale * 1.7, seed + 77, 4) * 2 - 1);
      v += r * r * r * r * 0.12;
      h[y * width + x] = v;
    }
  }
  // Sea level = the height that leaves about 42% of the map as land (histogram, so it is exact and deterministic)
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (h[i] < lo) lo = h[i]; if (h[i] > hi) hi = h[i]; }
  const BINS = 2048, hist = new Uint32Array(BINS), span = hi - lo || 1;
  for (let i = 0; i < n; i++) hist[Math.min(BINS - 1, Math.floor(((h[i] - lo) / span) * BINS))]++;
  let acc = 0, seaBin = 0;
  for (let b = 0; b < BINS; b++) { acc += hist[b]; if (acc >= n * 0.58) { seaBin = b; break; } }
  const sea = lo + (seaBin / BINS) * span;

  const terrain = new Uint8Array(n), elev = new Uint8Array(n);
  let landTiles = 0;
  for (let i = 0; i < n; i++) {
    const v = h[i];
    if (v <= sea) {
      const depth = (sea - v) / (sea - lo || 1);
      terrain[i] = depth < 0.12 ? SHALLOW : DEEP;
      elev[i] = Math.min(255, Math.floor(depth * 255));
    } else {
      const up = (v - sea) / (hi - sea || 1);
      terrain[i] = up < 0.22 ? LOWLAND : up < 0.42 ? HILLS : up < 0.62 ? HIGHLAND : MOUNTAIN;
      elev[i] = Math.min(255, Math.floor(up * 255));
      landTiles++;
    }
  }
  const map: GameMap = { width, height, terrain, elev, landTiles, cw: 0, ch: 0, water: new Uint8Array(0), body: new Int32Array(0) };
  buildWaterGrid(map);
  return map;
}

/** Coarse navigation grid: a cell is water if most of its tiles are water. Seas are labelled by flood fill. */
export function buildWaterGrid(map: GameMap) {
  const cw = Math.ceil(map.width / COARSE), ch = Math.ceil(map.height / COARSE);
  const water = new Uint8Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    let wet = 0, all = 0;
    for (let y = cy * COARSE; y < Math.min(map.height, cy * COARSE + COARSE); y++)
      for (let x = cx * COARSE; x < Math.min(map.width, cx * COARSE + COARSE); x++) { all++; if (map.terrain[y * map.width + x] <= SHALLOW) wet++; }
    water[cy * cw + cx] = wet * 2 > all ? 1 : 0;
  }
  const body = new Int32Array(cw * ch).fill(-1);
  const q = new Int32Array(cw * ch);
  let id = 0;
  for (let s = 0; s < water.length; s++) {
    if (!water[s] || body[s] >= 0) continue;
    let qh = 0, qt = 0; q[qt++] = s; body[s] = id;
    while (qh < qt) {
      const c = q[qh++], x = c % cw, y = (c / cw) | 0;
      if (x > 0 && water[c - 1] && body[c - 1] < 0) { body[c - 1] = id; q[qt++] = c - 1; }
      if (x < cw - 1 && water[c + 1] && body[c + 1] < 0) { body[c + 1] = id; q[qt++] = c + 1; }
      if (y > 0 && water[c - cw] && body[c - cw] < 0) { body[c - cw] = id; q[qt++] = c - cw; }
      if (y < ch - 1 && water[c + cw] && body[c + cw] < 0) { body[c + cw] = id; q[qt++] = c + cw; }
    }
    id++;
  }
  map.cw = cw; map.ch = ch; map.water = water; map.body = body;
}

// ---------- The World chart: real continents ----------
// Projection: a polynomial fit of the Miller projection (within 0.002 of it from 62°S to 86°N).
// Polynomials, not Math.log/Math.tan, so every machine computes exactly the same map.
const M0 = 0.9983836155621909, M1 = 0.11671845694783771, M2 = 0.0013228023346499385, M3 = 0.011055892864086887;
const DEG = 0.017453292519943295;
const millerY = (lat: number) => { const l = lat * DEG, l2 = l * l; return l * (M0 + l2 * (M1 + l2 * (M2 + l2 * M3))); };
const Y_TOP = millerY(84), Y_BOT = millerY(-58);

/** Longitude/latitude to fractional tile coordinates on a W×H world chart. */
export function lonLatToTile(lon: number, lat: number, W: number, H: number): [number, number] {
  if (lon < -169) lon += 360;
  return [((lon + 169) / 360) * W, ((Y_TOP - millerY(lat)) / (Y_TOP - Y_BOT)) * H];
}

function fillPolygons(polys: [number, number][][], W: number, H: number, mask: Uint8Array, value: number) {
  const xs: number[] = [];
  for (const poly of polys) {
    const pts = poly.map(([lon, lat]) => lonLatToTile(lon, lat, W, H));
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
    for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++) {
      const yc = y + 0.5;
      xs.length = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [x0, y0] = pts[j], [x1, y1] = pts[i];
        if ((y0 <= yc) !== (y1 <= yc)) xs.push(x0 + ((yc - y0) / (y1 - y0)) * (x1 - x0));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.round(xs[k])), b = Math.min(W, Math.round(xs[k + 1]));
        for (let x = a; x < b; x++) mask[y * W + x] = value;
      }
    }
  }
}

/** Chamfer distance (in tiles, ×3 internally) from every tile to the nearest tile where `target(i)` holds. */
function distanceTo(W: number, H: number, target: (i: number) => boolean): Float32Array {
  const BIG = 1e9, d = new Float32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = target(i) ? 0 : BIG;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 3);
    if (y > 0) { v = Math.min(v, d[i - W] + 3); if (x > 0) v = Math.min(v, d[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4); }
    d[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; let v = d[i];
    if (x < W - 1) v = Math.min(v, d[i + 1] + 3);
    if (y < H - 1) { v = Math.min(v, d[i + W] + 3); if (x < W - 1) v = Math.min(v, d[i + W + 1] + 4); if (x > 0) v = Math.min(v, d[i + W - 1] + 4); }
    d[i] = v;
  }
  for (let i = 0; i < d.length; i++) d[i] /= 3;
  return d;
}

export function generateWorldMap(width: number, height: number, seed: number, world: WorldData): GameMap {
  const W = width, H = height, n = W * H;
  const mask = new Uint8Array(n);
  fillPolygons(world.land, W, H, mask, 1);
  fillPolygons(world.holes, W, H, mask, 0);
  const toSea = distanceTo(W, H, i => !mask[i]);
  const toLand = distanceTo(W, H, i => mask[i] === 1);
  // Roughen the hand-drawn outlines a little so coasts look natural, not like polygons.
  const amp = Math.max(1.5, W / 420), ns = 1 / Math.max(8, W / 110);
  const land = new Uint8Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const sd = mask[i] ? toSea[i] : -toLand[i];
    if (sd > amp + 1 || sd < -amp - 1) { land[i] = sd > 0 ? 1 : 0; continue; }
    land[i] = sd + (fbm(x * ns, y * ns, seed + 5, 4) * 2 - 1) * amp > 0 ? 1 : 0;
  }
  // Height: rises inland, plus the listed mountain ranges and some rolling noise.
  const h = new Float32Array(n);
  const inland = W / 45;
  const ridge = new Float32Array(n);
  const s = 1 / (Math.min(W, H) / 6);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!land[i]) continue;
    const r = 1 - Math.abs(fbm(x * s * 1.7, y * s * 1.7, seed + 77, 4) * 2 - 1);
    h[i] = Math.min(1, toSea[i] / inland) * 0.1 + fbm(x * s, y * s, seed, 5) * 0.14 + r * r * r * r * 0.12;
    ridge[i] = r;
  }
  for (const [lon, lat, rDeg, height] of world.mountains) {
    const [cx, cy] = lonLatToTile(lon, lat, W, H);
    const R = (rDeg / 360) * W;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, Math.ceil(cy + R)); y++)
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) {
        const i = y * W + x;
        if (!land[i]) continue;
        const dx = (x - cx) / R, dy = (y - cy) / R, q = dx * dx + dy * dy;
        if (q < 1) h[i] += (1 - q) * (1 - q) * height * (0.15 + 0.6 * ridge[i] * ridge[i]); // ranges, not discs
      }
  }
  const terrain = new Uint8Array(n), elev = new Uint8Array(n);
  let landTiles = 0;
  const shallow = Math.max(2, W / 300), deep = W / 50;
  for (let i = 0; i < n; i++) {
    if (land[i]) {
      const up = Math.min(1, h[i]);
      terrain[i] = up < 0.22 ? LOWLAND : up < 0.42 ? HILLS : up < 0.62 ? HIGHLAND : MOUNTAIN;
      elev[i] = Math.min(255, Math.floor(up * 255));
      landTiles++;
    } else {
      const d = toLand[i];
      terrain[i] = d <= shallow ? SHALLOW : DEEP;
      elev[i] = Math.min(255, Math.floor(Math.min(1, d / deep) * 255));
    }
  }
  const map: GameMap = { width, height, terrain, elev, landTiles, cw: 0, ch: 0, water: new Uint8Array(0), body: new Int32Array(0) };
  buildWaterGrid(map);
  return map;
}
