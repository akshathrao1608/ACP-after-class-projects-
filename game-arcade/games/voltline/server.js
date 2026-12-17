#!/usr/bin/env node
// Voltline multiplayer server. No dependencies: Node's http + crypto, with the WebSocket handshake and
// framing written out here. Authoritative at 60 ticks/s using the same simulation as the browser.
//
//   node games/voltline/server.js [--port 8787] [--mode ffa|tdm|cp] [--map kiln] [--bots 7] [--difficulty normal]
//
// It also serves the site's static files, so http://localhost:8787/games/voltline/?server=auto joins it.
'use strict';
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Room } = require('./net.js');
const S = require('./sim.js');

function parseArgs(argv) {
  const o = { port: 8787, mode: 'ffa', map: 'kiln', bots: 7, difficulty: 'normal', time: S.C.MATCH_TIME };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, ''), v = argv[i + 1];
    if (k in o) { o[k] = typeof o[k] === 'number' ? Number(v) : v; i++; }
  }
  return o;
}

// ---- WebSocket framing (RFC 6455): text frames, ping/pong, close; client frames are masked ----
function encodeFrame(str, opcode = 1) {
  const data = Buffer.from(str);
  const len = data.length;
  let head;
  if (len < 126) head = Buffer.from([0x80 | opcode, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([head, data]);
}
/** Pull whole frames off the front of `buf`. Returns { frames, rest } or throws on a protocol error. */
function decodeFrames(buf, maxLen = 1 << 16) {
  const frames = [];
  let off = 0;
  for (;;) {
    if (buf.length - off < 2) break;
    const b0 = buf[off], b1 = buf[off + 1];
    const fin = (b0 & 0x80) !== 0, opcode = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f, p = off + 2;
    if (len === 126) { if (buf.length - p < 2) break; len = buf.readUInt16BE(p); p += 2; }
    else if (len === 127) { if (buf.length - p < 8) break; const big = buf.readBigUInt64BE(p); if (big > BigInt(maxLen)) throw new Error('frame too large'); len = Number(big); p += 8; }
    if (len > maxLen) throw new Error('frame too large');
    if (!masked) throw new Error('client frames must be masked');
    if (buf.length - p < 4 + len) break;
    const mask = buf.subarray(p, p + 4); p += 4;
    const data = Buffer.alloc(len);
    for (let i = 0; i < len; i++) data[i] = buf[p + i] ^ mask[i & 3];
    frames.push({ fin, opcode, data });
    off = p + len;
  }
  return { frames, rest: buf.subarray(off) };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };

function createServer(opts = {}) {
  const o = { ...parseArgs([]), ...opts };
  const room = new Room({ mode: o.mode, map: o.map, bots: o.bots, difficulty: o.difficulty, time: o.time });
  const siteRoot = path.resolve(__dirname, '..', '..');
  const stats = { connections: 0, messages: 0, badFrames: 0 };

  const server = http.createServer((req, res) => {
    // static files from the site root (read-only, no directory listing outside it)
    let url = decodeURIComponent((req.url || '/').split('?')[0]);
    if (url.endsWith('/')) url += 'index.html';
    const file = path.resolve(siteRoot, '.' + url);
    if (!file.startsWith(siteRoot + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(data);
    });
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket' || !(req.url || '').startsWith('/voltline')) { socket.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    socket.setNoDelay(true);
    stats.connections++;
    let buf = Buffer.alloc(0), joined = false, closed = false, msgCount = 0, msgWindow = Date.now();
    const conn = {
      send(obj) { if (!closed && socket.writable) socket.write(encodeFrame(JSON.stringify(obj))); },
      close() { if (closed) return; closed = true; try { socket.end(encodeFrame('', 8)); } catch (e) { /* gone */ } room.leave(conn); },
    };
    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > 1 << 18) { conn.close(); return; }
      let out;
      try { out = decodeFrames(buf); } catch (e) { stats.badFrames++; conn.close(); socket.destroy(); return; }
      buf = Buffer.from(out.rest);
      for (const f of out.frames) {
        if (f.opcode === 8) { conn.close(); return; }
        if (f.opcode === 9) { socket.write(encodeFrame(f.data.toString(), 10)); continue; }
        if (f.opcode !== 1 || !f.fin) continue;
        // flood check: more than 240 messages a second closes the connection
        const now = Date.now();
        if (now - msgWindow > 1000) { msgWindow = now; msgCount = 0; }
        if (++msgCount > 240) { conn.close(); socket.destroy(); return; }
        let msg;
        try { msg = JSON.parse(f.data.toString()); } catch (e) { continue; }
        stats.messages++;
        if (!joined) { if (msg.t === 'hello') joined = room.join(conn, msg); if (!joined) { conn.close(); } continue; }
        room.message(conn, msg);
      }
    });
    socket.on('close', () => { closed = true; room.leave(conn); });
    socket.on('error', () => { closed = true; room.leave(conn); });
  });

  // fixed 60 Hz loop driven by a coarse timer; the room catches up whole ticks from real elapsed time
  let last = process.hrtime.bigint(), timer = null;
  function loop() {
    const now = process.hrtime.bigint();
    room.update(Number(now - last) / 1e9);
    last = now;
  }
  return {
    server, room, stats,
    listen(port = o.port, cb) { timer = setInterval(loop, 1000 / 120); server.listen(port, cb); return this; },
    close(cb) { clearInterval(timer); for (const c of [...room.conns]) c.close(); server.close(cb); },
  };
}

if (require.main === module) {
  const o = parseArgs(process.argv.slice(2));
  const s = createServer(o);
  s.listen(o.port, () => {
    console.log(`Voltline server on http://localhost:${o.port}  (mode ${o.mode}, map ${o.map}, ${o.bots} bots, ${o.difficulty})`);
    console.log(`Play: http://localhost:${o.port}/games/voltline/?server=auto`);
  });
}
module.exports = { createServer, encodeFrame, decodeFrames };
