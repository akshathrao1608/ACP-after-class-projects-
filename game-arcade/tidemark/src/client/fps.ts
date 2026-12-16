// Frame-rate cap for the map view, remembered between visits. The simulation keeps its own
// clock, so this only changes how often the map is redrawn.
//
// "Auto" (the default) picks the highest rate from 30 to 45 that divides the screen's refresh
// rate, so every frame is held on screen for the same time: 30 on a 60 Hz screen, 40 on 120 Hz,
// 36 on 144 Hz, 45 on 90 Hz. A fixed 45 on a 60 Hz screen has to alternate one- and two-refresh
// frames, which reads as judder. While the player drags or zooms, Auto draws every refresh.
const FPS_KEY = 'arcadeshelf.tidemark.fps';
export type FpsSetting = 'auto' | 30 | 45 | 60;
const STEPS: FpsSetting[] = ['auto', 30, 45, 60];
const saved = localStorage.getItem(FPS_KEY);
let setting: FpsSetting = saved === 'auto' || saved === null ? 'auto' : (STEPS.includes(Number(saved) as FpsSetting) ? Number(saved) as FpsSetting : 'auto');

/** Measured screen refresh interval in ms (median of recent animation-frame gaps). */
let refreshMs = 1000 / 60;
const gaps: number[] = [];
export function noteFrameGap(ms: number) {
  if (ms <= 2 || ms > 100) return;
  gaps.push(ms); if (gaps.length > 90) gaps.shift();
  if (gaps.length >= 20 && gaps.length % 10 === 0) { const s = [...gaps].sort((a, b) => a - b); refreshMs = s[s.length >> 1]; }
}
export const getRefreshMs = () => refreshMs;

/** Auto mode backs off when frames take longer than their budget (a slow or power-saving machine):
 *  it shows every 2nd/3rd/… refresh instead of every one, down to about 20 fps, and steps back up
 *  once frames are comfortably cheap again. Each step is a whole divisor, so pacing stays even. */
let extraDivisor = 0, workAvg = 0, calm = 0;
export function noteWork(ms: number, intervalMs: number) {
  workAvg = workAvg * 0.9 + ms * 0.1;
  const hz = 1000 / refreshMs;
  if (workAvg > intervalMs * 0.85 && hz / (baseDivisor(hz) + extraDivisor + 1) >= 19.5) { extraDivisor++; workAvg = 0; calm = 0; }
  else if (workAvg < intervalMs * 0.35 && extraDivisor > 0) { if (++calm > 120) { extraDivisor--; calm = 0; } }
  else calm = 0;
}
const baseDivisor = (hz: number) => Math.max(1, Math.ceil(hz / 45 - 0.05));
export const getFpsSetting = () => setting;
/** Frames per second to draw at right now. */
export function targetFps(interacting: boolean): number {
  const hz = 1000 / refreshMs;
  if (setting !== 'auto') return Math.min(setting, hz);
  if (interacting) return hz / (1 + extraDivisor);
  return hz / (baseDivisor(hz) + extraDivisor);
}
export function cycleFps(): FpsSetting {
  setting = STEPS[(STEPS.indexOf(setting) + 1) % STEPS.length];
  localStorage.setItem(FPS_KEY, String(setting));
  return setting;
}
export function fpsLabel(): string {
  return setting === 'auto' ? `Auto ${Math.round(targetFps(false))}` : `${setting} fps`;
}
