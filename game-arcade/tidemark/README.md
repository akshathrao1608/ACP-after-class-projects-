# Tidemark (source)

Real-time territory conquest on a hand-inked sea chart. This folder is the TypeScript source. The playable build lives in `../games/tidemark/`.

```
npm install        # once
npm run dev        # Vite dev server on http://localhost:5178
npm test           # Vitest: 35 tests across the six build stages, snapshots and the server
npm run build      # typecheck, then build into ../games/tidemark/
npm run server     # multiplayer server + static files on http://localhost:8787 (PORT to change)
npm run bench      # 2000×1000 map, 100 players: ms per tick
```

## Layout

- `src/sim/`: the deterministic simulation, with no DOM or network code.
  - `game.ts` holds the state: owner grid as a `Uint16Array`, incremental borders, attacks, growth and win.
  - `mapgen.ts` generates the procedural map plus a coarse water grid for ships.
  - `bots.ts` (tribes and bot personalities), `economy.ts` (gold and buildings), `naval.ts` (boats, trade, warships), `diplomacy.ts` and `strikes.ts` each register a system and an intent handler on `Game.systems`, in a fixed order.
  - `intents.ts` shape-checks player actions; `serialize.ts` handles snapshots for reconnects.
- `src/client/`: Canvas renderer, HUD and input, the local runner, and the multiplayer client and lobby.
- `server/main.ts`: WebSocket lobbies. It runs the authoritative game at 10 ticks per second, validates intents, broadcasts per-tick turns, sends hash checkpoints and reconnects by token with a snapshot.
- `test/`: one test file per build stage, plus snapshot and server tests (the server tests use real sockets on a free port).

## Rules of thumb

- Simulation code may use only `+ − × ÷`, `Math.sqrt`, `Math.floor`/rounding and the seeded `Rng`, so every client stays in lockstep.
- Anything that affects later ticks must be in the snapshot, including the order of border sets, which bots read in insertion order.
