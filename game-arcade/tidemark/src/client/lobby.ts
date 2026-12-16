// Multiplayer menu: connect to a Tidemark server, create or join a lobby by code, and start.
import type { Runner } from './runner.ts';
import { Connection, NetRunner } from './net.ts';
import type { GameConfig, Snapshot } from '../sim/index.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function initLobby(start: (r: Runner) => void) {
  const panel = $('mpPanel');
  const defaultUrl = location.protocol.startsWith('http') && location.port === '8787' ? `ws://${location.host}` : 'ws://localhost:8787';
  panel.innerHTML = `
    <h2>Multiplayer</h2>
    <div id="mpConnect">
      <label>Server <input id="mpUrl" value="${defaultUrl}"></label>
      <button class="tm-btn alt" id="mpConnectBtn" type="button">Connect</button>
      <p class="tm-note">Up to 16 captains per game, plus bots. Someone runs the server: in the <code>tidemark</code> folder, <code>npm install</code> then <code>npm run server</code>, and friends open <code>http://&lt;their-ip&gt;:8787</code>.</p>
    </div>
    <div id="mpRoom" hidden>
      <div class="tm-row"><button class="tm-btn" id="mpCreate" type="button">Create a lobby</button></div>
      <label>Or join with a code <input id="mpCode" maxlength="4" placeholder="ABCD" style="text-transform:uppercase"></label>
      <button class="tm-btn alt" id="mpJoin" type="button">Join</button>
    </div>
    <div id="mpLobby" hidden>
      <p class="tm-note">Share this code:</p>
      <div class="tm-code" id="mpCodeShow"></div>
      <ul class="tm-lobby-list" id="mpMembers"></ul>
      <div id="mpHost">
        <label>Chart <select id="mpMap"><option value="continents">Uncharted isles</option><option value="world">The World</option></select></label>
        <label>Size <select id="mpSize"><option value="small">Small</option><option value="medium">Medium</option><option value="large">Huge</option></select></label>
        <label>Bots <select id="mpBots"><option>0</option><option>8</option><option>16</option><option>32</option><option>60</option></select></label>
        <label>Tribes <select id="mpTribes"><option>0</option><option>10</option><option>20</option><option>40</option></select></label>
        <label>Difficulty <select id="mpDiff"><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></label>
        <label>Win at <select id="mpWin"><option value="0.4">40%</option><option value="0.6">60%</option><option value="0.8">80%</option></select></label>
        <button class="tm-btn" id="mpStart" type="button">Start game</button>
      </div>
      <p class="tm-note" id="mpWait">Waiting for the host to start…</p>
      <button class="tm-btn alt" id="mpLeave" type="button">Leave</button>
    </div>
    <p class="tm-note" id="mpNote"></p>`;

  let conn: Connection | null = null;
  let runner: NetRunner | null = null;
  let myId = '';
  const note = (s: string) => { $('mpNote').textContent = s; };
  const show = (which: 'connect' | 'room' | 'lobby') => {
    $('mpConnect').hidden = which !== 'connect';
    $('mpRoom').hidden = which !== 'room';
    $('mpLobby').hidden = which !== 'lobby';
  };

  const launch = (r: NetRunner) => {
    runner = r;
    r.onReset = rr => start(rr);
    start(r);
  };

  $('mpConnectBtn').onclick = () => {
    conn?.close();
    const name = ($('playerName') as HTMLInputElement).value.trim() || 'Captain';
    conn = new Connection(($('mpUrl') as HTMLInputElement).value.trim(), name);
    conn.onState = s => {
      note(s === 'online' ? 'Connected.' : s === 'connecting' ? 'Connecting…' : 'Disconnected. Retrying…');
      if (s === 'offline' && !runner) show('connect');
    };
    conn.onMessage = m => {
      switch (m.t) {
        case 'welcome': myId = m.id; if (!m.reconnected) show('room'); break;
        case 'error': note(m.msg); break;
        case 'lobby': {
          if (m.started && runner) return;
          show('lobby');
          $('mpCodeShow').textContent = m.code;
          $('mpMembers').innerHTML = (m.members as { id: string; name: string; online: boolean }[]).map(x =>
            `<li><span>${esc(x.name)}${x.id === m.host ? ' (host)' : ''}${x.id === myId ? ' · you' : ''}</span><span>${x.online ? '●' : '○'}</span></li>`).join('');
          const host = m.host === myId;
          $('mpHost').hidden = !host; $('mpWait').hidden = host;
          const s = m.settings;
          ($('mpSize') as HTMLSelectElement).value = s.size; ($('mpMap') as HTMLSelectElement).value = s.map ?? 'continents'; ($('mpBots') as HTMLSelectElement).value = String(s.bots);
          ($('mpTribes') as HTMLSelectElement).value = String(s.tribes); ($('mpDiff') as HTMLSelectElement).value = s.difficulty;
          ($('mpWin') as HTMLSelectElement).value = String(s.winPct);
          break;
        }
        case 'start': launch(NetRunner.fromStart(conn!, m.cfg as GameConfig, m.you)); break;
        case 'snapshot':
          if (runner) runner.handle(m);
          else launch(NetRunner.fromSnapshot(conn!, m.state as Snapshot, m.you));
          break;
        case 'left': show('room'); break;
        default: runner?.handle(m);
      }
    };
  };
  $('mpCreate').onclick = () => conn?.send({ t: 'create' });
  $('mpJoin').onclick = () => conn?.send({ t: 'join', code: ($('mpCode') as HTMLInputElement).value.trim().toUpperCase() });
  $('mpLeave').onclick = () => conn?.send({ t: 'leave' });
  $('mpStart').onclick = () => conn?.send({ t: 'start' });
  const pushSettings = () => conn?.send({ t: 'settings', settings: {
    size: ($('mpSize') as HTMLSelectElement).value, map: ($('mpMap') as HTMLSelectElement).value, bots: Number(($('mpBots') as HTMLSelectElement).value),
    tribes: Number(($('mpTribes') as HTMLSelectElement).value), difficulty: ($('mpDiff') as HTMLSelectElement).value,
    winPct: Number(($('mpWin') as HTMLSelectElement).value),
  } });
  for (const id of ['mpMap', 'mpSize', 'mpBots', 'mpTribes', 'mpDiff', 'mpWin']) $(id).addEventListener('change', pushSettings);
  // If this tab was in a game and reloaded, try to rejoin automatically.
  if (sessionStorage.getItem('arcadeshelf.tidemark.token')) { note('Rejoining your last game…'); $('mpConnectBtn').click(); }
}
