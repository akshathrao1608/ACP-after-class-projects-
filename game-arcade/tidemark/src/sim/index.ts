// Entry point for the simulation. Importing this registers every system in a fixed order,
// which matters for determinism: the browser, the server and the tests all import from here.
export { Game, clamp01 } from './game.ts';
export type { Player, Attack, Structure, Ship, Strike, GameEvent } from './game.ts';
export * from './constants.ts';
export { sanitize, type Intent } from './intents.ts';
export { generateMap, type GameMap } from './mapgen.ts';
import './bots.ts';
import './economy.ts';
export { buildProblem, railPairs, owned } from './economy.ts';
import './naval.ts';
export { sendBoat, seaPath, waterCellNear, embargoed } from './naval.ts';
export { snapshot, restore, type Snapshot } from './serialize.ts';
import './diplomacy.ts';
import './strikes.ts';
export { requestAlliance, breakAlliance, allyKey } from './diplomacy.ts';
export { strikeProblem } from './strikes.ts';
