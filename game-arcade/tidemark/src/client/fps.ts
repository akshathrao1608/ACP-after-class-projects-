// Frame-rate cap for the map view, remembered between visits. The simulation keeps its own
// clock, so this only changes how often the map is redrawn.
const FPS_KEY = 'arcadeshelf.tidemark.fps';
const FPS_STEPS = [30, 45, 60];
let fpsCap = FPS_STEPS.includes(Number(localStorage.getItem(FPS_KEY))) ? Number(localStorage.getItem(FPS_KEY)) : 45;
export function setFpsCap(v: number) { fpsCap = v; localStorage.setItem(FPS_KEY, String(v)); return v; }
export function cycleFps() { return setFpsCap(FPS_STEPS[(FPS_STEPS.indexOf(fpsCap) + 1) % FPS_STEPS.length]); }
export const getFpsCap = () => fpsCap;
