# Arcade Shelf

A collection of nine browser games built with plain HTML, CSS and JavaScript. There's no install, server, build step or internet connection needed.

## How to run

Open `index.html` in any modern browser (Chrome, Edge, Firefox or Safari) by double-clicking it. The home page links to every game, and each game page has a "Back to home" link.

Progress, best scores and stats are saved in your browser's `localStorage`.

## Games

| Game | Genre | Core loop | Win / lose |
|---|---|---|---|
| **Crumb Clicker** | Idle clicker | Click the biscuit, buy 12 kinds of helpers (prices rise 15% per purchase) and 50+ upgrades, catch golden crumbs, earn 52 achievements (+1% each), and Rebake for permanent heirloom bonuses | Endless; aim for a bigger crumbs-per-second rate |
| **Frontier** | Territory conquest | Spread from a capital, send a chosen share of your troops into unclaimed or rival land, send boats across water (up to 3 at sea), zoom and pan a shaded relief map, and fight 3–7 computer rivals that also use boats | Win at 70% of all land or by eliminating every rival; lose when your territory hits 0 |
| **Chess** | Board game | Full rules (check, mate, stalemate, castling, en passant, promotion, 50-move rule, threefold repetition, insufficient material), drag-and-drop or click moves, clocks (bullet to rapid, with increments), evaluation bar, opening names, captured pieces, hints, move review, undo and board flip | 5 computer levels (the engine runs in a background thread) or two players on one device |
| **Six Tries** | Word puzzle | Guess a 5-letter word in 6 tries, with colour feedback for right spot, wrong spot and not in the word | A daily word plus unlimited practice, with streak stats |
| **Stack Rush** | Falling-block puzzle | 7-bag pieces, hold, 5-piece next queue, ghost piece, SRS wall kicks plus 180° rotation, T-spins (full and mini), combos, back-to-back, all clears, adjustable DAS/ARR/soft-drop handling | Versus CPU (garbage lines, 4 CPU speeds), Marathon, Sprint 40L, Blitz 2:00 |
| **Arena Rush** | First-person shooter | Real 3D (WebGL): WASD, mouse look up/down, sprint, jump onto crates, slide, aim down sights, assault rifle and scoped sniper rifle, headshots, reload, health and ammo HUD, minimap, kill feed, damage indicators, and bots that path-find and take cover | Reach 8 kills per round; best of 3 rounds; dying or running out the 2-minute clock loses the round |
| **Rare Finds** | Trivia | 7 prompts per round, one answer each, 30-second timer; rarer correct answers score 10/40/70/100 points | Daily round or random round; highest score |
| **Brick Blitz** | Brick breaker | Paddle and ball, silver (2-hit) and gold (unbreakable) bricks, power-ups (wide paddle, multi-ball, slow ball, extra life) | Clear 5 levels with 3 lives |
| **Serpent** | Snake | Steer, eat apples, grow and speed up; golden apples are worth extra; walls can be solid or wrap around | Game over when you hit a wall or your own tail |

## Project layout

```
game-arcade/
├── index.html              Home page (game cards)
├── css/site.css            Shared layout, header/nav, cards, buttons, overlays
├── js/hidpi.js             Sharp (devicePixelRatio) canvas setup shared by the canvas games
├── js/sfx.js               Synthesized sound effects + the header mute button
├── assets/thumbs/*.svg     Card thumbnails (hand-made SVG)
└── games/<game>/
    ├── index.html          Game page (shared header + back link)
    ├── <game>.css          Game-specific styles
    ├── <game>.js           Game logic
    └── extra data files    chess/engine.js + chess/pieces.js, sixtries/words.js, rarefinds/questions.js
```

Every game is a single classic `<script>` with no modules or libraries. That's what lets the site run straight from `file://`.

## Notes and simplifications

These are the things I had to simplify or assume, for your review:

- **Original games, not copies.** Each game is modelled on the genre and mechanics you asked for (idle clicker, territory conquest, chess, five-letter word puzzle, modern block stacker, browser FPS, rarity trivia), but with its own name, art and text. They don't reuse any other game's name, characters, artwork or exact look.
- **Arena Rush** is real 3D rendered with hand-written WebGL (no libraries). The map is built from boxes and the characters are simple block figures, not detailed models. Opponents are bots; there's no online multiplayer.
- **Frontier** bots are simple and opportunistic, and there's no alliance or diplomacy system. Boats travel along the shortest water route and land on the tile you clicked.
- **Rare Finds**: how rare each answer is comes from my own hand-made tiers, not real player data. Answers that aren't in the bank (about 20 prompts, roughly 1,100 answers) count as wrong even if they're correct. Small typos are accepted.
- **Six Tries**: guesses are checked against a bundled list of about 770 common words, so some real words are rejected. The daily word follows a fixed shuffled order starting from 1 Jan 2026.
- **Chess**: the computer uses alpha-beta search with iterative deepening, a capture search and piece-square tables. Level 5 thinks for up to about 2.6 seconds and plays solid club-level chess, but it is far weaker than a dedicated chess engine. There are no online games, ratings or puzzles.
- **Stack Rush**: the CPU opponent places pieces at a fixed rate using a board-scoring heuristic, not a search. There's no key rebinding and no online play.
- **Crumb Clicker**: you can't sell buildings. Offline earnings run at 50% speed, capped at 8 hours.
- **Sound** is generated live with the Web Audio API (no audio files). The 🔊 button in the header mutes every game, and the setting is remembered.
- **Sharp graphics**: canvas games render at your screen's pixel density, so they stay crisp on Retina/HiDPI displays.
