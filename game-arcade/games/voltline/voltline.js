// Voltline client: three.js renderer, input, prediction/reconciliation, interpolation and HUD.
// The server is either the Node server (WebSocket) or the same Room class running inside this page.
import * as THREE from './vendor/three.module.js';

const S = window.VoltSim, N = window.VoltNet;
const $ = id => document.getElementById(id);
const STORE = 'arcadeshelf.voltline.v1';
const clock = { off: 0, now: () => performance.now() + clock.off };   // offset is only moved by the debug driver
const TEAM_COLORS = ['#2f7bff', '#ff7a2f'];
const INTERP_TICKS = 6;                       // draw other players 100 ms in the past
const sfx = name => { try { window.Sfx && window.Sfx.play(name); } catch (e) { /* no audio */ } };

// ---------------------------------------------------------------- settings
const store = (() => {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { s = {}; }
  return Object.assign({ sens: 1, fov: 90, gfx: 'high', cls: 'runner', name: '', server: '', opts: { mode: 'ffa', map: 'rotate', bots: '7', diff: 'normal', lat: '60' }, best: null, tab: 'bots' }, s);
})();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* private mode */ } };

// ---------------------------------------------------------------- transports
class LocalTransport {
  constructor(roomOpts, latency) {
    this.room = new N.Room(roomOpts);
    this.lat = latency; this.toRoom = []; this.toClient = []; this.lastIn = 0; this.lastOut = 0; this.paused = false;
    this.conn = { send: obj => { this.lastOut = Math.max(this.lastOut, clock.now() + this.delay()); this.toClient.push([this.lastOut, JSON.stringify(obj)]); } };
    this.last = clock.now();
    this.timer = setInterval(() => this.pump(), 4);
    setTimeout(() => this.onopen && this.onopen(), 0);
  }
  delay() { return this.lat / 2 * (0.85 + Math.random() * 0.3); }
  send(obj) { this.lastIn = Math.max(this.lastIn, clock.now() + this.delay()); this.toRoom.push([this.lastIn, JSON.stringify(obj)]); }
  pump() {
    const now = clock.now();
    if (this.paused) { this.last = now; return; }
    while (this.toRoom.length && this.toRoom[0][0] <= now) {
      const m = JSON.parse(this.toRoom.shift()[1]);
      if (m.t === 'hello') this.room.join(this.conn, m); else this.room.message(this.conn, m);
    }
    this.room.update((now - this.last) / 1000);
    this.last = now;
    while (this.toClient.length && this.toClient[0][0] <= now) { const m = JSON.parse(this.toClient.shift()[1]); if (this.onmessage) this.onmessage(m); }
  }
  close() { clearInterval(this.timer); this.room.leave(this.conn); }
}
class WsTransport {
  constructor(url) {
    this.q = []; this.paused = false;
    this.ws = new WebSocket(url);
    this.ws.onopen = () => { for (const s of this.q) this.ws.send(s); this.q = []; if (this.onopen) this.onopen(); };
    this.ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } if (this.onmessage) this.onmessage(m); };
    this.ws.onclose = () => { if (this.onclose) this.onclose(); };
    this.ws.onerror = () => { if (this.onerror) this.onerror(); };
  }
  send(obj) { const s = JSON.stringify(obj); if (this.ws.readyState === 1) this.ws.send(s); else if (this.ws.readyState === 0) this.q.push(s); }
  close() { this.ws.onclose = null; try { this.ws.close(); } catch (e) { /* closed */ } }
}

// ---------------------------------------------------------------- renderer
const wrap = $('wrap'), canvas = $('view');
let renderer = null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(store.fov, 16 / 9, 0.05, 500);
camera.rotation.order = 'YXZ';
scene.add(camera);
const hemi = new THREE.HemisphereLight(0xdfe9ff, 0x4a4036, 2.6);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(30, 60, 20);
scene.add(hemi, sun);
let mapGroup = null;
function makeRenderer() {
  if (renderer) renderer.dispose();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: store.gfx === 'high', powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, store.gfx === 'high' ? 2 : 1));
  resize();
}
function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!renderer || !w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(wrap);

const gridTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 1; g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 128); g.moveTo(0, 64); g.lineTo(128, 64); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
})();
/** Box geometry whose UVs are in metres (2 m per grid square), so floors read as distance at speed. */
function boxGeo(sx, sy, sz) {
  const g = new THREE.BoxGeometry(sx, sy, sz), uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const [w, h] = ax > 0.5 ? [sz, sy] : ay > 0.5 ? [sx, sz] : [sx, sy];
    uv.setXY(i, uv.getX(i) * w / 2, uv.getY(i) * h / 2);
  }
  return g;
}
const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
const view = { padMeshes: [], cpMeshes: [], gates: [], hazard: null };
function buildMap(map) {
  if (mapGroup) { scene.remove(mapGroup); mapGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  mapGroup = new THREE.Group();
  const th = map.theme;
  scene.background = new THREE.Color(th.sky);
  scene.fog = new THREE.Fog(th.fog, 30, 140);
  const mats = {};
  const matFor = k => {
    if (mats[k]) return mats[k];
    const col = { floor: th.floor, step: shade(th.floor, 1.15), plat: shade(th.floor, 1.25), wall: th.wall, roof: shade(th.wall, 0.8), cover: shade(th.wall, 1.25), tower: th.accent, reactor: th.accent }[k] || th.wall;
    const glow = k === 'tower' || k === 'reactor';
    return (mats[k] = new THREE.MeshStandardMaterial({ color: glow ? shade(th.wall, 0.6) : col, map: gridTex, roughness: 0.85, metalness: 0.05, emissive: glow ? new THREE.Color(th.accent) : 0x000000, emissiveIntensity: glow ? 0.35 : 0 }));
  };
  const edgeMat = new THREE.LineBasicMaterial({ color: th.accent, transparent: true, opacity: 0.35 });
  for (const b of map.boxes) {
    const sx = b.max[0] - b.min[0], sy = b.max[1] - b.min[1], sz = b.max[2] - b.min[2];
    const geo = boxGeo(sx, sy, sz);
    const m = new THREE.Mesh(geo, matFor(b.k));
    m.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    mapGroup.add(m);
    if (b.k !== 'wall' || sy < 6) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat); e.position.copy(m.position); mapGroup.add(e); }
  }
  // the fall hazard: a glowing sea far below
  const hz = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshBasicMaterial({ color: th.hazard, transparent: true, opacity: 0.55, fog: true }));
  hz.rotation.x = -Math.PI / 2; hz.position.y = map.hazardY; mapGroup.add(hz); view.hazard = hz;
  const grid = new THREE.GridHelper(600, 120, th.hazard, th.hazard); grid.position.y = map.hazardY + 0.05; grid.material.transparent = true; grid.material.opacity = 0.5; mapGroup.add(grid);
  view.padMeshes = map.pads.map(p => { const m = padMesh(th.accent, p.r); m.position.set(p.x, p.y + 0.03, p.z); mapGroup.add(m); return m; });
  view.cpMeshes = (map.cps || []).map(c => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(c.x, c.y + 0.04, c.z);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 6, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.set(c.x, c.y + 3, c.z);
    mapGroup.add(ring, beam);
    return { ring, beam };
  });
  view.gates = [];
  if (map.checkpoints) map.checkpoints.forEach((c, i) => {
    if (!i) return;
    const last = i === map.checkpoints.length - 1, col = last ? '#ffd23f' : th.accent;
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 });
    const g = new THREE.Group(), w = c.max[0] - c.min[0], h = 3.2, y0 = c.min[1];
    for (const x of [c.min[0] + 0.1, c.max[0] - 0.1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, h, 0.15), mat); post.position.set(x, y0 + h / 2, c.min[2]); g.add(post); }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, 0.15), mat); bar.position.set((c.min[0] + c.max[0]) / 2, y0 + h, c.min[2]); g.add(bar);
    mapGroup.add(g); view.gates.push({ g, mat, i });
  });
  scene.add(mapGroup);
}
function padMesh(color, r) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.06, 32), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(color), emissiveIntensity: 0.9 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.7, 0.05, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.12;
  g.add(disc, ring); g.userData.ring = ring;
  return g;
}

// player models
const playerMeshes = new Map();
function makePlayerMesh(cls, team, teams) {
  const g = new THREE.Group();
  const col = new THREE.Color(S.CLASSES[cls].color);
  const bodyMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, transparent: true });
  const accent = new THREE.MeshStandardMaterial({ color: teams ? TEAM_COLORS[team] : '#ff3d6e', emissive: new THREE.Color(teams ? TEAM_COLORS[team] : '#ff3d6e'), emissiveIntensity: 0.6, transparent: true });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.7, 4, 10), bodyMat); body.position.y = 0.78;
  const head = new THREE.Mesh(new THREE.SphereGeometry(S.C.HEAD_R, 14, 10), bodyMat); head.position.y = S.C.EYE;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.12), accent); visor.position.set(0, S.C.EYE + 0.02, -0.2);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 6, 20), accent); band.rotation.x = Math.PI / 2; band.position.y = 1.15;
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.6), new THREE.MeshStandardMaterial({ color: 0x222831 })); gun.position.set(0.3, 1.2, -0.35);
  const upper = new THREE.Group(); upper.add(head, visor, gun);
  g.add(body, band, upper);
  g.userData = { body, upper, bodyMat, accent, cls, team };
  return g;
}
function playerMesh(id, cls, team) {
  let m = playerMeshes.get(id);
  const teams = S.MODES[net.mode] && S.MODES[net.mode].teams;
  if (m && (m.userData.cls !== cls || m.userData.team !== team)) { scene.remove(m); m = null; }
  if (!m) { m = makePlayerMesh(cls, team, teams); playerMeshes.set(id, m); scene.add(m); }
  return m;
}

// view model
const vm = new THREE.Group();
camera.add(vm);
vm.position.set(0.26, -0.24, -0.48);
let vmGun = null, vmKick = 0;
function buildViewModel(cls) {
  if (vmGun) vm.remove(vmGun);
  const c = S.CLASSES[cls], g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b2030, roughness: 0.6, metalness: 0.3 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color(c.color), emissiveIntensity: 1.2 });
  const len = { lancer: 0.8, breaker: 0.55, warden: 0.6, sparker: 0.5, ghost: 0.34, runner: 0.42 }[cls];
  const w = cls === 'sparker' || cls === 'breaker' ? 0.13 : 0.08;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, 0.11, len), dark); body.position.z = -len / 2 + 0.1;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, 0.025, len * 0.8), glow); stripe.position.set(0, 0.04, -len / 2 + 0.1);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.07), dark); grip.position.set(0, -0.11, 0.06);
  g.add(body, stripe, grip);
  g.userData.muzzle = new THREE.Vector3(0, 0.02, -len + 0.1);
  vm.add(g); vmGun = g;
}

// effects
const effects = [];
function addEffect(obj, life, update) { scene.add(obj); effects.push({ obj, t: 0, life, update }); }
function tracer(from, to, color) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
  addEffect(new THREE.Line(geo, mat), 0.14, (o, k) => { o.material.opacity = 0.9 * (1 - k); });
}
function burst(pos, radius, color) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
  m.position.copy(pos);
  addEffect(m, 0.4, (o, k) => { const s = radius * (0.3 + 0.7 * k); o.scale.set(s, s, s); o.material.opacity = 0.6 * (1 - k); });
}
function ringFx(pos, radius, color) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.copy(pos); m.position.y += 0.08;
  addEffect(m, 0.45, (o, k) => { const s = radius * (0.2 + 0.8 * k); o.scale.set(s, s, s); o.material.opacity = 0.8 * (1 - k); });
}
function stepEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i]; e.t += dt;
    const k = Math.min(1, e.t / e.life);
    e.update(e.obj, k);
    if (k >= 1) { scene.remove(e.obj); e.obj.geometry.dispose(); e.obj.material.dispose(); effects.splice(i, 1); }
  }
}
const objMeshes = { proj: new Map(), sh: new Map(), pads: new Map() };
const grappleLines = new Map();
function syncObjects(kind, list, make, place) {
  const seen = new Set();
  for (const a of list) {
    seen.add(a[0]);
    let m = objMeshes[kind].get(a[0]);
    if (!m) { m = make(a); objMeshes[kind].set(a[0], m); scene.add(m); }
    place(m, a);
  }
  for (const [id, m] of objMeshes[kind]) if (!seen.has(id)) { scene.remove(m); objMeshes[kind].delete(id); }
}
function clearScene() {
  for (const m of playerMeshes.values()) scene.remove(m);
  playerMeshes.clear();
  for (const k of Object.keys(objMeshes)) { for (const m of objMeshes[k].values()) scene.remove(m); objMeshes[k].clear(); }
  for (const l of grappleLines.values()) scene.remove(l);
  grappleLines.clear();
  for (const e of effects) scene.remove(e.obj);
  effects.length = 0;
}

// ---------------------------------------------------------------- network state
const net = {
  transport: null, myId: 0, mode: 'ffa', mapId: null, map: null, online: false,
  snaps: [], you: null, roster: [], teamScore: [0, 0], cp: null, phase: 'play', time: 0,
  baseTick: 0, baseTime: 0, pingMs: 0, pingSent: 0, lastSnapAt: 0,
};
const me = S.newPlayer(0, 'me', store.cls, 0, false);
me.alive = false;
let seq = 0, pending = [], outbox = [], visOff = new THREE.Vector3();
const lw = { fireCd: 0, prevFire: false, burstLeft: 0, burstT: 0, charge: 0 };   // local weapon feel only
const input = { keys: new Set(), fire: false, alt: false, yaw: 0, pitch: 0, locked: false };
let inMatch = false, paused = true, course = null;

function serverTick(now = clock.now()) { return net.baseTick + (now - net.baseTime) * S.TICK_RATE / 1000; }
function renderTick(now) { return serverTick(now) - INTERP_TICKS; }

function connect(kind) {
  leaveMatch(true);
  let t;
  const errEl = $('netErr');
  errEl.textContent = '';
  if (kind === 'online') {
    let url = $('optServer').value.trim() || 'ws://localhost:8787/voltline';
    if (url === 'auto') url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/voltline';
    if (!/^wss?:\/\//.test(url)) url = 'ws://' + url;
    try { t = new WsTransport(url); } catch (e) { errEl.textContent = 'That address is not a WebSocket URL.'; return; }
    t.onerror = () => { errEl.textContent = 'Could not reach ' + url + '. Is the server running?'; };
    t.onclose = () => { if (inMatch) { toast('Disconnected from the server'); leaveMatch(); } };
    net.online = true;
    store.server = $('optServer').value.trim(); store.name = $('optName').value.trim(); save();
  } else if (kind === 'course') {
    t = new LocalTransport({ mode: 'course', bots: 0, rotate: false }, 0);
    net.online = false;
  } else {
    const o = store.opts, map = o.map === 'rotate' ? S.ARENA_IDS[Math.floor(Math.random() * S.ARENA_IDS.length)] : o.map;
    t = new LocalTransport({ mode: o.mode, map, bots: +o.bots, difficulty: o.diff, rotate: o.map === 'rotate' }, +o.lat);
    net.online = false;
  }
  net.transport = t;
  t.onmessage = onMessage;
  t.send({ t: 'hello', name: (kind === 'online' && store.name) || 'You', cls: store.cls });
  course = kind === 'course' ? { splits: [], start: null, done: false, time: null } : null;
}
function leaveMatch(silent) {
  if (net.transport) { net.transport.onclose = null; net.transport.close(); }
  net.transport = null; inMatch = false; net.myId = 0; me.alive = false;
  clearScene();
  $('hud').hidden = true; $('results').hidden = true;
  if (!silent) showMenu(false);
}

function onMessage(m) {
  const now = clock.now();
  if (m.t === 'welcome') {
    net.myId = m.id; net.mode = m.mode; net.phase = 'play';
    net.baseTick = m.tick; net.baseTime = now;
    if (net.mapId !== m.map || !mapGroup) { net.mapId = m.map; net.map = S.MAPS[m.map]; buildMap(net.map); }
    clearScene();
    net.snaps = []; pending = []; me.alive = false; inMatch = true;
    $('results').hidden = true; $('hud').hidden = false;
    $('coursePanel').hidden = m.mode !== 'course';
    if (m.mode === 'course') { course = { splits: [], start: null, done: false, time: null }; renderCourse(); }
    toast(m.mode === 'course' ? 'Movement course: go through the gates' : `${S.MODES[m.mode].name} on ${net.map.name}`);
    if (paused && document.pointerLockElement !== canvas) showMenu(true);
  } else if (m.t === 'snap') onSnap(m, now);
  else if (m.t === 'roster') { net.roster = m.players; net.teamScore = m.teamScore; net.cp = m.cp; }
  else if (m.t === 'pong') { net.pingMs = Math.round(now - m.c); }
  else if (m.t === 'full') { $('netErr').textContent = 'That server is full.'; leaveMatch(); }
}

function onSnap(m, now) {
  // clock: drift toward the server's tick, snap if far off
  const est = serverTick(now), err = m.tick - est;
  if (Math.abs(err) > 12) { net.baseTick = m.tick; net.baseTime = now; }
  else net.baseTick += err * 0.08;
  net.time = m.time; net.phase = m.phase;
  const pl = new Map(); for (const a of m.pl) pl.set(a[0], a);
  net.snaps.push({ tick: m.tick, pl, proj: m.proj });
  while (net.snaps.length > 30) net.snaps.shift();
  net.pads = m.pads; net.sh = m.sh;
  net.you = m.you;
  for (const e of m.ev) onEvent(e);
  reconcile(m.you);
  net.lastSnapAt = now;
}

function predict(p, inp) {
  const pads = net.map.pads.concat((net.pads || []).map(a => ({ x: a[1], y: a[2], z: a[3], vx: 0, vy: 15, vz: 0, r: 1.1 })));
  S.useAbility(p, inp, net.map);
  S.move(p, inp, net.map, pads);
}
function reconcile(you) {
  if (!you) return;
  me.hp = you.hp; me.cloakT = you.cloakT; me.respawnT = you.respawnT; me.nextCls = you.nextCls; me.team = you.team;
  if (!you.alive) { me.alive = false; pending = []; return; }
  if (!me.alive) {      // first snapshot after spawning
    S.copyMove(me, you); me.alive = true; input.yaw = you.yaw; input.pitch = 0; pending = []; visOff.set(0, 0, 0);
    buildViewModel(me.cls); return;
  }
  const ox = me.x, oy = me.y, oz = me.z;
  const cls = me.cls;
  S.copyMove(me, you);
  pending = pending.filter(i => i.seq > you.seq);
  for (const inp of pending) predict(me, inp);
  const ex = ox - me.x, ey = oy - me.y, ez = oz - me.z;
  if (ex * ex + ey * ey + ez * ez > 9) visOff.set(0, 0, 0);
  else visOff.add(new THREE.Vector3(ex, ey, ez));
  if (cls !== me.cls) buildViewModel(me.cls);
}

// ---------------------------------------------------------------- events
function nameOf(id) { if (!id) return 'The void'; const r = net.roster.find(p => p.id === id); return r ? r.name : '#' + id; }
const WEAPON_LABEL = { runner: 'SMG', lancer: 'rail', breaker: 'shotgun', warden: 'rifle', sparker: 'arc', ghost: 'pistol', fall: 'fall', slam: 'slam' };
let lastShotSfx = 0;
function onEvent(e) {
  const mine = id => id === net.myId;
  switch (e.k) {
    case 'shot': {
      if (mine(e.id)) break;           // own tracers are drawn when firing
      const a = interpPlayer(e.id);
      if (!a) break;
      const from = new THREE.Vector3(a.x, a.y + 1.35, a.z);
      tracer(from, new THREE.Vector3(e.x, e.y, e.z), S.CLASSES[e.w] ? S.CLASSES[e.w].color : '#fff');
      const now = clock.now();
      if (now - lastShotSfx > 70 && camera.position.distanceTo(from) < 30) { sfx('shoot'); lastShotSfx = now; }
      break;
    }
    case 'blocked':
      if (mine(e.a) && performance.now() - (onEvent.lastBlock || 0) > 600) { popup('Spawn protected'); onEvent.lastBlock = performance.now(); }
      break;
    case 'hit':
      if (mine(e.a) && !mine(e.v)) { hitMark(e.h ? 'head' : ''); sfx('hit'); }
      if (mine(e.v)) { flashDamage(); sfx('hurt'); }
      break;
    case 'kill': {
      addFeed(e);
      if (mine(e.a) && !mine(e.v)) {
        hitMark('kill'); sfx('kill');
        popup(`+${e.pts}`, true);
        for (const b of e.b) popup(b);
      }
      if (mine(e.v)) {
        $('deadTitle').textContent = e.a && !mine(e.a) ? `Eliminated by ${nameOf(e.a)}` : e.w === 'fall' ? 'You fell' : 'Eliminated';
        sfx('lose');
      }
      const v = interpPlayer(e.v);
      if (v) burst(new THREE.Vector3(v.x, v.y + 1, v.z), 1.4, '#ffffff');
      break;
    }
    case 'boom': burst(new THREE.Vector3(e.x, e.y, e.z), e.r, '#ffd23f'); if (camera.position.distanceTo(new THREE.Vector3(e.x, e.y, e.z)) < 35) sfx('brick'); break;
    case 'slam': ringFx(new THREE.Vector3(e.x, e.y, e.z), e.r, '#ff7a45'); sfx('harddrop'); break;
    case 'ability': if (mine(e.id)) sfx(e.a === 'runner' || e.a === 'lancer' ? 'jump' : 'power'); break;
    case 'lob': if (!mine(e.id)) break; break;
    case 'spawn':
      if (mine(e.id)) {
        me.alive = false;              // the next snapshot carries the full state
        $('dead').hidden = true;
        input.yaw = e.yaw; input.pitch = 0;
      }
      break;
    case 'cpmove': popup('The control point moved'); sfx('tick'); break;
    case 'join': addFeedText(`${e.name} joined`); break;
    case 'leave': addFeedText(`${e.name} left`); break;
    case 'cstart': if (mine(e.id) && course) { course.start = clock.now(); course.splits = []; course.done = false; renderCourse(); } break;
    case 'checkpoint': if (mine(e.id) && course) { course.splits.push({ name: e.name, time: e.time }); renderCourse(); sfx('check'); } break;
    case 'fell': if (mine(e.id)) { popup('Back to the checkpoint'); sfx('bad'); } break;
    case 'finish': if (mine(e.id) && course) finishCourse(e.time); break;
    case 'end': showResults(e.result); break;
  }
}

// ---------------------------------------------------------------- interpolation
function interpPlayer(id, rt = renderTick(clock.now())) {
  const snaps = net.snaps;
  if (!snaps.length) return null;
  let a = null, b = null;
  for (let i = snaps.length - 1; i >= 0; i--) { if (snaps[i].tick <= rt) { a = snaps[i]; b = snaps[i + 1] || null; break; } }
  if (!a) a = snaps[0];
  const pa = a.pl.get(id);
  if (!pa) { const last = snaps[snaps.length - 1].pl.get(id); return last ? unpack(last) : null; }
  const pb = b && b.pl.get(id);
  if (!pb || !pa[7] || !pb[7]) return unpack(pa);
  const k = Math.max(0, Math.min(1, (rt - a.tick) / (b.tick - a.tick)));
  const u = unpack(pa);
  u.x += (pb[1] - pa[1]) * k; u.y += (pb[2] - pa[2]) * k; u.z += (pb[3] - pa[3]) * k;
  u.yaw += S.angDiff(pb[4], pa[4]) * k; u.pitch += (pb[5] - pa[5]) * k;
  if (Math.hypot(pb[1] - pa[1], pb[3] - pa[3]) > 6) { u.x = pb[1]; u.y = pb[2]; u.z = pb[3]; }   // respawn: no sliding across the map
  return u;
}
const unpack = a => ({ id: a[0], x: a[1], y: a[2], z: a[3], yaw: a[4], pitch: a[5], low: !!a[6], alive: !!a[7], cls: a[8], team: a[9], cloak: !!a[10], hp: a[11], grapple: a[12], slide: !!a[13], ground: !!a[14], protect: !!a[15] });

// ---------------------------------------------------------------- input
const KEYMAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'jump', ShiftLeft: 'slide', ShiftRight: 'slide', KeyC: 'slide', ControlLeft: 'slide', KeyE: 'ability', KeyQ: 'ability' };
addEventListener('keydown', e => {
  if (!inMatch || paused) return;
  const k = KEYMAP[e.code];
  if (k) { input.keys.add(k); e.preventDefault(); }
  if (e.code === 'Tab') { e.preventDefault(); $('board').hidden = false; renderBoard(); }
  if (/^Digit[1-6]$/.test(e.code)) pickClass(S.CLASS_IDS[+e.code.slice(5) - 1]);
  if (e.code === 'KeyR' && net.mode === 'course') { net.transport.send({ t: 'reset' }); }
});
addEventListener('keyup', e => {
  const k = KEYMAP[e.code];
  if (k) input.keys.delete(k);
  if (e.code === 'Tab') $('board').hidden = true;
});
addEventListener('blur', () => { input.keys.clear(); input.fire = input.alt = false; });
canvas.addEventListener('mousedown', e => {
  if (!inMatch) return;
  if (document.pointerLockElement !== canvas) { lockPointer(); return; }
  if (e.button === 0) input.fire = true;
  if (e.button === 2) input.alt = true;
});
addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; if (e.button === 2) input.alt = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas || paused) return;
  const k = 0.0022 * store.sens;
  input.yaw -= e.movementX * k;
  input.pitch = Math.max(-1.5, Math.min(1.5, input.pitch - e.movementY * k));
});
function lockPointer() {
  try { const r = canvas.requestPointerLock({ unadjustedMovement: true }); if (r && r.catch) r.catch(() => canvas.requestPointerLock()); }
  catch (e) { canvas.requestPointerLock(); }
}
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  input.locked = locked;
  if (locked) { paused = false; $('menu').hidden = true; if (net.transport) net.transport.paused = false; }
  else if (inMatch && $('results').hidden) showMenu(true);
});
document.addEventListener('visibilitychange', () => { if (document.hidden && inMatch && !net.online && net.transport) { net.transport.paused = true; if (!paused) showMenu(true); } });

function sampleInput(rt) {
  const k = input.keys, active = !paused && input.locked;
  return {
    seq: ++seq,
    mx: active ? (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0) : 0,
    mz: active ? (k.has('f') ? 1 : 0) - (k.has('b') ? 1 : 0) : 0,
    yaw: input.yaw, pitch: input.pitch,
    jump: active && k.has('jump'), slide: active && k.has('slide'),
    fire: active && input.fire, ability: active && (k.has('ability') || input.alt),
    vt: Math.round(rt * 10) / 10,
  };
}

// local weapon feel: muzzle flash, tracer and sound as soon as the button is pressed
function localWeapon(inp) {
  const w = S.CLASSES[me.cls].weapon, fire = inp.fire, edge = fire && !lw.prevFire;
  lw.prevFire = fire; lw.fireCd = Math.max(0, lw.fireCd - S.DT);
  let shots = 0;
  if (w.kind === 'auto' || w.kind === 'pellets') { if (fire && lw.fireCd <= 0) { shots = w.kind === 'pellets' ? 3 : 1; lw.fireCd = w.cooldown; } }
  else if (w.kind === 'semi') { if (edge && lw.fireCd <= 0) { shots = 1; lw.fireCd = w.cooldown; } }
  else if (w.kind === 'burst') {
    if (edge && lw.fireCd <= 0 && lw.burstLeft === 0) { lw.burstLeft = w.burst; lw.burstT = 0; }
    if (lw.burstLeft > 0) { lw.burstT -= S.DT; if (lw.burstT <= 0) { shots = 1; lw.burstLeft--; lw.burstT = w.gap; if (!lw.burstLeft) lw.fireCd = w.cooldown; } }
  } else if (w.kind === 'charge') {
    if (fire && lw.fireCd <= 0) lw.charge = Math.min(1, lw.charge + S.DT / w.charge);
    else if (!fire && lw.charge > 0) { if (lw.charge >= 0.15) { shots = 1; lw.fireCd = w.cooldown; } lw.charge = 0; }
  } else if (w.kind === 'grenade') { if (fire && lw.fireCd <= 0) { lw.fireCd = w.cooldown; vmKick = 1; sfx('bounce'); } }
  if (!shots) return;
  vmKick = Math.min(1.4, vmKick + (w.kind === 'charge' || w.kind === 'pellets' ? 1.3 : 0.5));
  const now = clock.now();
  if (now - lastShotSfx > 45) { sfx(w.kind === 'charge' ? 'power' : 'shoot'); lastShotSfx = now; }
  const o = S.eyeOf(me), d = S.lookDir(inp.yaw, inp.pitch);
  for (let i = 0; i < shots; i++) {
    const dir = shots > 1 ? jitter(d, w.spread) : d;
    const t = S.rayMap(net.map, o, dir, w.range || 100);
    const from = vmGun ? vmGun.localToWorld(vmGun.userData.muzzle.clone()) : new THREE.Vector3(o[0], o[1] - 0.2, o[2]);
    tracer(from, new THREE.Vector3(o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t), S.CLASSES[me.cls].color);
  }
}
const jitter = (d, s) => { const r = () => (Math.random() * 2 - 1) * s; const v = [d[0] + r(), d[1] + r(), d[2] + r()], l = Math.hypot(...v); return v.map(x => x / l); };

// ---------------------------------------------------------------- main loop
let acc = 0, lastFrame = clock.now(), lastPing = 0, bob = 0;
let skipRender = false;
function frame() {
  const now = clock.now();
  if (!skipRender) requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  if (!renderer) return;
  if (inMatch && net.transport && net.map) {
    const offlinePaused = !net.online && paused;
    if (!offlinePaused) {
      acc += dt;
      const rt = renderTick(now);
      let n = 0;
      while (acc >= S.DT && n < 6) {
        acc -= S.DT; n++;
        const inp = sampleInput(rt);
        if (me.alive && net.phase === 'play') { predict(me, inp); pending.push(inp); localWeapon(inp); }
        if (me.alive) outbox.push(inp);
        if (pending.length > 120) pending.shift();
      }
      if (acc > S.DT * 6) acc = 0;
      if (outbox.length) { net.transport.send({ t: 'in', i: outbox }); outbox = []; }
      if (now - lastPing > 2000) { net.transport.send({ t: 'ping', c: now }); lastPing = now; }
    }
    draw(now, dt);
    hud(now);
  } else {
    // idle: slow fly-by of the menu map
    if (!mapGroup) { net.map = S.MAPS.kiln; net.mapId = 'kiln'; buildMap(net.map); }
    const t = now / 1000 * 0.08;
    camera.position.set(Math.sin(t) * 34, 16, Math.cos(t) * 34);
    camera.lookAt(0, 2, 0);
    vm.visible = false;
  }
  stepEffects(dt);
  if (!skipRender) renderer.render(scene, camera);
}

function draw(now, dt) {
  const rt = renderTick(now);
  visOff.multiplyScalar(Math.exp(-dt * 14));
  if (me.alive) {
    const eye = me.low ? S.C.LOW_EYE : S.C.EYE;
    camera.position.set(me.x + visOff.x, me.y + eye + visOff.y, me.z + visOff.z);
    const sp = Math.hypot(me.vx, me.vz);
    if (me.onGround && sp > 1 && !me.low) bob += dt * sp * 1.6;
    camera.rotation.set(input.pitch, input.yaw, 0);
    vm.visible = true;
    vmKick = Math.max(0, vmKick - dt * 8);
    vm.position.set(0.26 + Math.sin(bob) * 0.012, -0.24 - Math.abs(Math.cos(bob)) * 0.012 - vmKick * 0.01, -0.48 + vmKick * 0.05);
    vm.rotation.x = vmKick * 0.12;
    const fovKick = Math.min(12, Math.max(0, sp - S.C.GROUND_SPEED) * 1.2);
    const targetFov = store.fov + fovKick;
    if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
  } else {
    vm.visible = false;
    const a = interpPlayer(net.myId, rt);
    if (a) { camera.position.lerp(new THREE.Vector3(a.x, a.y + 6, a.z + 5), Math.min(1, dt * 2)); camera.lookAt(a.x, a.y + 0.5, a.z); }
  }
  // other players
  const seen = new Set();
  const latest = net.snaps[net.snaps.length - 1];
  if (latest) for (const id of latest.pl.keys()) {
    if (id === net.myId) continue;
    const p = interpPlayer(id, rt);
    if (!p) continue;
    seen.add(id);
    const m = playerMesh(id, p.cls, p.team);
    m.visible = p.alive;
    m.position.set(p.x, p.y, p.z);
    m.rotation.y = p.yaw;
    m.userData.upper.rotation.x = 0;
    m.scale.y = p.low ? 0.6 : 1;
    const op = p.cloak ? 0.08 : p.protect ? 0.45 + 0.2 * Math.sin(now / 90) : 1;
    m.userData.bodyMat.opacity = op; m.userData.accent.opacity = p.cloak ? 0.15 : 1;
    m.userData.bodyMat.emissive.set(p.protect ? '#5fd8ff' : '#000000'); m.userData.bodyMat.emissiveIntensity = p.protect ? 0.5 : 0;
    // grapple line
    let gl = grappleLines.get(id);
    if (p.grapple && p.alive) {
      if (!gl) { gl = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: S.CLASSES.lancer.color })); grappleLines.set(id, gl); scene.add(gl); }
      gl.geometry.setFromPoints([new THREE.Vector3(p.x, p.y + 1.2, p.z), new THREE.Vector3(...p.grapple)]);
    } else if (gl) { scene.remove(gl); grappleLines.delete(id); }
  }
  for (const [id, m] of playerMeshes) if (!seen.has(id)) { scene.remove(m); playerMeshes.delete(id); }
  // own grapple
  let mg = grappleLines.get(net.myId);
  if (me.alive && me.grappleT > 0) {
    if (!mg) { mg = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: S.CLASSES.lancer.color })); grappleLines.set(net.myId, mg); scene.add(mg); }
    const from = vmGun ? vmGun.localToWorld(vmGun.userData.muzzle.clone()) : camera.position.clone();
    mg.geometry.setFromPoints([from, new THREE.Vector3(me.gx, me.gy, me.gz)]);
  } else if (mg) { scene.remove(mg); grappleLines.delete(net.myId); }
  // grenades, shields, deployed pads
  if (latest) syncObjects('proj', latest.proj || [], () => new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: S.CLASSES.sparker.color })), (m, a) => m.position.set(a[1], a[2], a[3]));
  syncObjects('sh', net.sh || [], a => new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 0.3), new THREE.MeshStandardMaterial({ color: S.MODES[net.mode].teams ? TEAM_COLORS[a[5]] : S.CLASSES.warden.color, emissive: new THREE.Color(S.CLASSES.warden.color), emissiveIntensity: 0.4, transparent: true, opacity: 0.35, depthWrite: false })),
    (m, a) => { m.position.set(a[1], a[2] + 1.1, a[3]); m.rotation.y = a[4]; m.material.opacity = 0.15 + 0.3 * a[6] / S.CLASSES.warden.ability.hp; });
  syncObjects('pads', net.pads || [], () => padMesh(S.CLASSES.sparker.color, 1.1), (m, a) => m.position.set(a[1], a[2] + 0.03, a[3]));
  const pulse = 0.5 + 0.5 * Math.sin(now / 200);
  for (const pm of view.padMeshes.concat([...objMeshes.pads.values()])) pm.userData.ring.position.y = 0.1 + pulse * 0.5;
  // control point
  if (net.mode === 'cp' && net.cp) view.cpMeshes.forEach((c, i) => {
    const active = i === net.cp.active, h = net.cp.holder;
    const col = !active ? '#ffffff' : h === 0 || h === 1 ? TEAM_COLORS[h] : h === 2 ? '#ff3d6e' : '#ffffff';
    c.ring.material.color.set(col); c.beam.material.color.set(col);
    c.ring.material.opacity = active ? 0.7 : 0.08; c.beam.material.opacity = active ? 0.12 + 0.06 * pulse : 0;
  }); else view.cpMeshes.forEach(c => { c.ring.visible = c.beam.visible = false; });
  if (course) view.gates.forEach(g => { g.mat.opacity = g.i <= course.splits.length ? 0.25 : 0.85; });
  if (view.hazard) view.hazard.material.opacity = 0.45 + 0.15 * pulse;
}

// ---------------------------------------------------------------- HUD
let hitTimer = 0;
function hitMark(kind) {
  const el = $('hitmark');
  el.className = 'vl-hitmark on ' + kind;
  clearTimeout(hitTimer); hitTimer = setTimeout(() => { el.className = 'vl-hitmark ' + kind; }, 90);
}
function flashDamage() { const v = $('vignette'); v.style.transition = 'none'; v.style.opacity = '1'; requestAnimationFrame(() => { v.style.transition = ''; v.style.opacity = '0'; }); }
function popup(text, big) {
  const d = document.createElement('div'); d.textContent = text; if (big) d.className = 'big';
  $('popups').appendChild(d); setTimeout(() => d.remove(), 1700);
}
function addFeed(e) {
  const li = document.createElement('li');
  if (e.a === net.myId || e.v === net.myId) li.className = 'me';
  li.textContent = e.a && e.a !== e.v ? `${nameOf(e.a)} [${WEAPON_LABEL[e.w] || e.w}] ${nameOf(e.v)}` : `${nameOf(e.v)} ${e.w === 'fall' ? 'fell' : 'was eliminated'}`;
  if (e.b && e.b.length) { const s = document.createElement('small'); s.textContent = e.b.join(' · '); li.appendChild(s); }
  pushFeed(li);
}
function addFeedText(t) { const li = document.createElement('li'); li.textContent = t; pushFeed(li); }
function pushFeed(li) { const f = $('feed'); f.appendChild(li); while (f.children.length > 6) f.firstChild.remove(); setTimeout(() => li.remove(), 6000); }
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function hud(now) {
  const y = net.you, c = S.CLASSES[me.cls];
  if (net.mode === 'course') $('clock').textContent = '';
  else $('clock').textContent = fmt(Math.ceil(net.time || 0));
  $('ping').textContent = net.online ? `Ping ${net.pingMs} ms` : `Offline · simulated ping ${store.opts.lat} ms`;
  if (net.mode === 'course') $('ping').textContent = 'Movement course';
  const hp = y ? Math.max(0, y.hp) : 100;
  $('hpNum').textContent = Math.ceil(hp);
  const bar = $('hpBar'); bar.style.width = hp + '%'; bar.classList.toggle('low', hp <= 35);
  $('clsName').textContent = c.name + (me.nextCls && me.nextCls !== me.cls ? ` → ${S.CLASSES[me.nextCls].name} next life` : '');
  $('wpnName').textContent = c.weapon.name;
  const charging = c.weapon.kind === 'charge';
  $('chargeWrap').hidden = !charging;
  if (charging) $('chargeBar').style.width = Math.round(lw.charge * 100) + '%';
  const cd = me.abilityCd, ab = $('ability');
  $('abName').textContent = `${c.ability.name}`;
  $('abCd').textContent = me.cloakT > 0 ? 'Cloaked' : cd > 0 ? cd.toFixed(1) + 's' : 'Ready';
  ab.classList.toggle('cd', cd > 0);
  $('abBar').style.width = (cd > 0 ? (1 - cd / c.ability.cd) * 100 : 100) + '%';
  $('speed').textContent = Math.hypot(me.vx, me.vz).toFixed(1);
  // dead overlay
  const dead = y && !y.alive && net.phase === 'play';
  $('dead').hidden = !dead;
  if (dead) { $('deadText').textContent = `Back in ${Math.max(0, y.respawnT).toFixed(1)} s. Pick a class:`; markPick($('deadPick'), me.nextCls || me.cls); }
  // mode bar
  const mb = $('modebar');
  const myTeam = y ? y.team : 0;
  if (net.mode === 'tdm') mb.innerHTML = `<span class="team t0 ${myTeam === 0 ? 'mine' : ''}">${net.teamScore[0]}</span><small>kills</small><span class="team t1 ${myTeam === 1 ? 'mine' : ''}">${net.teamScore[1]}</span>`;
  else if (net.mode === 'cp' && net.cp) mb.innerHTML = [0, 1].map(t => `<span class="team t${t} ${myTeam === t ? 'mine' : ''}">${net.cp.progress[t]}</span><span class="cpbar"><i style="width:${net.cp.progress[t]}%;background:${TEAM_COLORS[t]}"></i></span>`).join('') + `<small>moves in ${net.cp.t}s</small>`;
  else if (net.mode === 'ffa') {
    const sorted = net.roster.slice().sort((a, b) => b.s - a.s), i = sorted.findIndex(p => p.id === net.myId);
    mb.textContent = i >= 0 ? `${ordinal(i + 1)} of ${sorted.length} · ${sorted[i].s} pts${sorted[0] && i > 0 ? ` · leader ${sorted[0].s}` : ''}` : '';
  } else mb.textContent = '';
  if (course) {
    const t = course.done ? course.time : course.start ? (now - course.start) / 1000 : 0;
    $('cTime').textContent = t.toFixed(2);
    let hint = '';
    if (me.alive && net.map.signs) for (const s of net.map.signs) if (Math.abs(me.z - s.z) < 3.5) hint = s.text;
    $('hint').textContent = hint;
  } else $('hint').textContent = y && y.alive && y.protectT > 0 ? `Spawn protection ${y.protectT.toFixed(1)} s` : '';
  if (!$('board').hidden && Math.floor(now / 500) !== hud.lastBoard) { hud.lastBoard = Math.floor(now / 500); renderBoard(); }
}
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
function renderBoard() {
  const rows = net.roster.slice().sort((a, b) => b.s - a.s);
  const teams = S.MODES[net.mode].teams;
  const table = list => `<table><tr><th>Player</th><th>Class</th><th>K</th><th>D</th><th>Score</th></tr>${list.map(p => `<tr class="${p.id === net.myId ? 'me' : ''}"><td><span class="tag" style="background:${teams ? TEAM_COLORS[p.team] : S.CLASSES[p.cls].color}"></span>${esc(p.name)}${p.bot ? ' <small>bot</small>' : ''}</td><td>${S.CLASSES[p.cls].name}</td><td>${p.k}</td><td>${p.d}</td><td>${p.s}</td></tr>`).join('')}</table>`;
  $('board').innerHTML = `<h3>${S.MODES[net.mode].name} · ${net.map.name}</h3>` + (teams ? [0, 1].map(t => `<h3 style="color:${TEAM_COLORS[t]}">${t ? 'Orange' : 'Blue'} team</h3>` + table(rows.filter(p => p.team === t))).join('') : table(rows));
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function showResults(r) {
  if (document.pointerLockElement) document.exitPointerLock();
  const teams = S.MODES[r.mode].teams;
  let title;
  if (teams) { const my = net.you ? net.you.team : 0; title = r.winner === -1 ? 'Draw' : r.winner === my ? 'Your team wins' : 'Your team lost'; }
  else title = r.winner === net.myId ? 'You win' : `${esc(nameOf(r.winner))} wins`;
  $('resTitle').textContent = title;
  sfx(title.includes('win') && !title.includes(nameOf(r.winner)) || title === 'Your team wins' ? 'win' : 'lose');
  const extra = r.mode === 'tdm' ? `<p>Kills: <b style="color:${TEAM_COLORS[0]}">${r.teamScore[0]}</b> to <b style="color:${TEAM_COLORS[1]}">${r.teamScore[1]}</b></p>` : r.mode === 'cp' ? `<p>Control: <b style="color:${TEAM_COLORS[0]}">${r.cp[0]}</b> to <b style="color:${TEAM_COLORS[1]}">${r.cp[1]}</b></p>` : '';
  $('resBody').innerHTML = extra + `<table><tr><th>Player</th><th>K</th><th>D</th><th>Score</th></tr>${r.players.map(p => `<tr class="${p.id === net.myId ? 'me' : ''}"><td>${teams ? `<span style="color:${TEAM_COLORS[p.team]}">●</span> ` : ''}${esc(p.name)}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${p.score}</td></tr>`).join('')}</table>`;
  $('resNext').textContent = 'The next match starts in 10 seconds. Click the view to rejoin when it does.';
  $('results').hidden = false;
  $('menu').hidden = true;
  paused = true;
}

// ---------------------------------------------------------------- course
function renderCourse() {
  const best = store.best;
  $('cBest').textContent = best ? `Best ${best.time.toFixed(2)} s` : 'No best time yet';
  $('cSplits').innerHTML = (course ? course.splits : []).map((s, i) => {
    const b = best && best.splits[i];
    const d = b != null ? s.time - b : null;
    return `<li><span>${esc(s.name)}</span><span>${s.time.toFixed(2)}${d != null ? ` <b class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}</b>` : ''}</span></li>`;
  }).join('');
}
function finishCourse(time) {
  course.done = true; course.time = time;
  const splits = course.splits.map(s => s.time);
  const prev = store.best;
  if (!prev || time < prev.time) { store.best = { time, splits }; save(); popup(prev ? `New best: ${time.toFixed(2)} s` : `${time.toFixed(2)} s`, true); sfx('win'); }
  else { popup(`${time.toFixed(2)} s · best ${prev.time.toFixed(2)} s`, true); sfx('good'); }
  course.splits.push({ name: 'Finish', time });
  renderCourse();
  setCourseBest();
  setTimeout(() => { if (course && course.done && net.transport) net.transport.send({ t: 'reset' }); }, 3500);
}
function setCourseBest() { $('courseBest').textContent = store.best ? `Your best: ${store.best.time.toFixed(2)} s` : 'No best time yet.'; }

// ---------------------------------------------------------------- menu
function classButtons(el, onPick) {
  el.innerHTML = S.CLASS_IDS.map((id, i) => { const c = S.CLASSES[id]; return `<button type="button" data-cls="${id}" style="--c:${c.color}"><kbd>${i + 1}</kbd><b style="color:${c.color}">${c.name}</b>${c.weapon.name}<br>${c.ability.name} · ${c.ability.cd}s</button>`; }).join('');
  el.addEventListener('click', e => { const b = e.target.closest('button[data-cls]'); if (b) onPick(b.dataset.cls); });
}
function markPick(el, cls) { for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.cls === cls)); }
function pickClass(cls) {
  store.cls = cls; save();
  markPick($('classPick'), cls); markPick($('deadPick'), cls);
  if (inMatch && net.transport) { net.transport.send({ t: 'cls', cls }); me.nextCls = cls; if (net.mode === 'course') { me.cls = cls; buildViewModel(cls); } else toast(`${S.CLASSES[cls].name} from your next life`); }
}
classButtons($('classPick'), pickClass);
classButtons($('deadPick'), pickClass);
markPick($('classPick'), store.cls);

function showTab(tab) {
  store.tab = tab; save();
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const p of document.querySelectorAll('[data-panel]')) p.hidden = p.dataset.panel !== tab;
  $('playBtn').textContent = tab === 'online' ? 'Join server' : tab === 'course' ? 'Run the course' : 'Play';
  $('playBtn').hidden = tab === 'settings' && inMatch;
  if (tab === 'course') setCourseBest();
}
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
function showMenu(inGame) {
  paused = true;
  input.keys.clear(); input.fire = input.alt = false;
  if (net.transport && !net.online) net.transport.paused = true;
  $('menu').hidden = false;
  $('resumeBtn').hidden = !inGame; $('leaveBtn').hidden = !inGame;
  $('playBtn').textContent = inGame ? 'New match' : $('playBtn').textContent;
  showTab(store.tab);
  if (inGame) $('playBtn').textContent = 'Start a new match';
}
$('optMap').innerHTML = `<option value="rotate">Rotation</option>` + S.ARENA_IDS.map(id => `<option value="${id}">${S.MAPS[id].name}</option>`).join('');
const bind = (id, key) => { const el = $(id); el.value = store.opts[key]; el.addEventListener('change', () => { store.opts[key] = el.value; save(); }); };
bind('optMode', 'mode'); bind('optMap', 'map'); bind('optBots', 'bots'); bind('optDiff', 'diff'); bind('optLat', 'lat');
const params = new URLSearchParams(location.search);
$('optServer').value = params.get('server') || store.server || '';
$('optName').value = store.name || '';
if (params.get('server')) store.tab = 'online';
$('optSens').value = store.sens; $('sensVal').textContent = (+store.sens).toFixed(2);
$('optSens').addEventListener('input', e => { store.sens = +e.target.value; $('sensVal').textContent = store.sens.toFixed(2); save(); });
$('optFov').value = store.fov; $('fovVal').textContent = store.fov + '°';
$('optFov').addEventListener('input', e => { store.fov = +e.target.value; $('fovVal').textContent = store.fov + '°'; camera.fov = store.fov; camera.updateProjectionMatrix(); save(); });
$('optGfx').value = store.gfx;
$('optGfx').addEventListener('change', e => { store.gfx = e.target.value; save(); makeRenderer(); });
$('playBtn').addEventListener('click', () => {
  sfx('click');
  connect(store.tab === 'settings' ? 'bots' : store.tab);
  $('menu').hidden = true;
  lockPointer();
});
$('resumeBtn').addEventListener('click', () => { sfx('click'); lockPointer(); });
$('leaveBtn').addEventListener('click', () => { sfx('click'); leaveMatch(); });
$('resMenu').addEventListener('click', () => { leaveMatch(); });
$('results').addEventListener('click', e => { if (e.target === $('results')) return; });
canvas.addEventListener('click', () => { if (inMatch && $('results').hidden && document.pointerLockElement !== canvas && $('menu').hidden) lockPointer(); });
// a new match after results: hide the results card once the server says so (welcome), then a click relocks
const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
$('touchNote').hidden = !coarse;

function toast(text) { const t = $('toast'); if (!t) return; t.textContent = text; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); }

showMenu(false);
makeRenderer();
requestAnimationFrame(frame);

// debug hook for automated checks
window.__volt = { net, me, input, store, S, THREE, connect, leaveMatch, pickClass,
  /** Run the client and the in-page server for `sec` seconds of virtual time (the pane may be hidden). */
  drive(sec, each) {
    skipRender = true;
    try {
      for (let i = 0; i < sec * 120; i++) {
        clock.off += 1000 / 120;
        if (net.transport && net.transport.pump) net.transport.pump();
        if (i % 2 === 1) { frame(); if (each) each(i); }
      }
    } finally { skipRender = false; }
    renderer.render(scene, camera);
  },
  unpause() { paused = false; input.locked = true; $('menu').hidden = true; if (net.transport) net.transport.paused = false; }, get pending() { return pending; }, get visOff() { return visOff; }, get course() { return course; }, scene, camera };
