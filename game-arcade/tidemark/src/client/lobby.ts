// Multiplayer lobby UI (filled in at stage 5).
import type { Runner } from './runner.ts';
export function initLobby(_start: (r: Runner) => void) {
  const el = document.getElementById('mpNote');
  if (el) el.textContent = 'Multiplayer arrives in a later build stage.';
}
