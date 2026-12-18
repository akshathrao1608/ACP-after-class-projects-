// Boot: the setup menu, then the game loop (render at the frame-rate cap, simulate at 10 ticks per second × speed).
import { Game, DEFAULT_CONFIG, type GameConfig } from '../sim/index.ts';
import { Renderer } from './render.ts';
import { Hud } from './hud.ts';
import { LocalRunner, type Runner } from './runner.ts';
import { initLobby } from './lobby.ts';
import { targetFps, noteFrameGap, getRefreshMs, noteWork } from './fps.ts';
import './style.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SAVE_KEY = 'arcadeshelf.tidemark.setup.v1';

const SIZES: Record<string, [number, number]> = { small: [800, 400], medium: [1600, 800], large: [2400, 1200] };

let raf = 0;
let current: { runner: Runner; view: Renderer; hud: Hud } | null = null;

export function startGame(runner: Runner) {
  stopGame(current?.runner !== runner); // a multiplayer resync restarts the view but keeps the connection
  $('menu').hidden = true;
  $('endScreen').hidden = true;
  $('game').hidden = false;
  const view = new Renderer(runner.game, runner.me, $<HTMLCanvasElement>('map'));
  view.resize();
  view.fitWorld();
  const hud = new Hud(runner, view);
  hud.onExit = () => { stopGame(); $('menu').hidden = false; $('game').hidden = true; };
  current = { runner, view, hud };
  $<HTMLCanvasElement>('minimap').width = 220; $<HTMLCanvasElement>('minimap').height = Math.round(220 * runner.game.H / runner.game.W);
  hud.log('Pick a starting spot on the chart. Left-click to attack, press Actions (or E) then click for the action wheel, drag to pan, scroll to zoom.', 'info');
  let due = 0, prev = 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (prev) noteFrameGap(now - prev);
    prev = now;
    // Skip display frames to hold the cap. "due" advances by whole intervals; half a refresh of
    // slack absorbs timer jitter so a frame is never skipped for arriving a hair early.
    const interval = 1000 / targetFps(hud.interacting(now));
    if (now < due - getRefreshMs() / 2) return;
    due = Math.max(due + interval, now - getRefreshMs() / 2);
    // One bad frame must never stop the loop: log it and carry on with the next.
    try { runner.update(now); } catch (err) { console.error('Tidemark update failed', err); }
    view.alpha = runner.alpha;
    try { hud.frame(now); view.draw(now); } catch (err) { console.error('Tidemark draw failed', err); }
    noteWork(performance.now() - now, interval);
  };
  raf = requestAnimationFrame(loop);
  (window as unknown as { __tidemark: unknown }).__tidemark = current;
}

export function stopGame(closeRunner = true) {
  cancelAnimationFrame(raf);
  if (closeRunner) current?.runner.close?.();
  current?.hud.destroy();
  current = null;
}

function readSetup(): GameConfig {
  const size = SIZES[$<HTMLSelectElement>('mapSize').value] ?? SIZES.medium;
  const name = $<HTMLInputElement>('playerName').value.trim().slice(0, 20) || 'You';
  return {
    ...DEFAULT_CONFIG,
    seed: Number($<HTMLInputElement>('seed').value) || Math.floor(Math.random() * 1e9),
    width: size[0], height: size[1],
    map: $<HTMLSelectElement>('mapKind').value === 'world' ? 'world' : 'continents',
    bots: Number($<HTMLSelectElement>('bots').value),
    tribes: Number($<HTMLSelectElement>('tribes').value),
    winPct: Number($<HTMLSelectElement>('winPct').value),
    difficulty: $<HTMLSelectElement>('difficulty').value as GameConfig['difficulty'],
    humans: [name],
  };
}

function init() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') as Record<string, string>;
    for (const [id, v] of Object.entries(saved)) { const el = document.getElementById(id) as HTMLInputElement | null; if (el && id !== 'seed') el.value = v; }
  } catch { /* first visit */ }
  $('soloForm').addEventListener('submit', e => {
    e.preventDefault();
    const ids = ['mapKind', 'mapSize', 'bots', 'tribes', 'winPct', 'difficulty', 'playerName'];
    localStorage.setItem(SAVE_KEY, JSON.stringify(Object.fromEntries(ids.map(id => [id, ($(id) as HTMLInputElement).value]))));
    const cfg = readSetup();
    $('menuNote').textContent = 'Drawing the chart…';
    setTimeout(() => { // let the note paint before the map is generated
      const game = new Game(cfg);
      $('menuNote').textContent = '';
      startGame(new LocalRunner(game));
    }, 30);
  });
  $('againBtn').addEventListener('click', () => { stopGame(); $('game').hidden = true; $('menu').hidden = false; });
  window.addEventListener('resize', () => current?.view.resize());
  initLobby(startGame);
}

init();
