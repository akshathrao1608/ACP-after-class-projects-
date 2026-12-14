# Arcade Shelf

A collection of nine browser games built with plain HTML, CSS and JavaScript. There's no install, server, build step or internet connection needed.

## How to run

Open `index.html` in any modern browser (Chrome, Edge, Firefox or Safari) by double-clicking it. The home page links to every game, and each game page has a "Back to home" link.

Progress, best scores and stats are saved in your browser's `localStorage`.

## Games

| Game | Genre | Core loop | Win / lose |
|---|---|---|---|
| **Crumb Clicker** | Idle clicker | Click the biscuit, buy or sell 12 kinds of helpers (prices rise 15% per purchase; selling refunds 25%), 50+ upgrades, golden crumbs with five effects (frenzy, click storm, helper rush, chain, lucky), a test-kitchen timing minigame, a news ticker, 55 achievements (+1% each), and Rebake for permanent heirloom recipes | Endless; aim for bigger numbers |
| **Frontier** | Territory conquest | Spread from a capital and send a share of your troops into unclaimed or rival land. Send boats across water, earn gold and build cities (+troop cap), ports (gold, more boats), defence posts and missile silos. Fire missiles, and propose timed alliances. Zoom and pan a shaded relief map against 3–7 bots, which also build and fire | Hold 70% of all land to win; lose your last tile and you lose |
| **Chess** | Board game | Full rules, drag-and-drop or click moves, clocks, eval bar, opening names, 5 computer levels, a rating that changes with results, **298 puzzles** (mates in 1–3 and material wins) with their own rating, hints and streaks, and **game analysis**: move classifications (book, best, excellent, good, inaccuracy, mistake, blunder), accuracy per side, an eval graph and the better move shown on the board | Checkmate, resign, timeout or draw |
| **Six Tries** | Word puzzle | Guess a 5-letter word in 6 tries with colour feedback. About 12,600 words are accepted as guesses. Hard mode, high-contrast colours and a copyable emoji result grid | A daily word plus unlimited practice, with streak stats |
| **Stack Rush** | Falling-block puzzle | 7-bag, hold, 5-piece queue, ghost, SRS kicks plus 180° rotation, T-spins, combos, back-to-back, all clears, adjustable handling, finesse-fault counting, Sprint split times and Zen mode (no game over) | Marathon, Sprint 40L, Blitz, Zen, and Versus CPU with garbage |
| **Arena Rush** | First-person shooter | Real 3D (WebGL). Three maps (Foundry, Depot, Courtyard) and four classes: Rifleman, Marksman, Runner and Breacher, carrying an assault rifle, sniper, SMG or shotgun plus a pistol. Sprint, slide, jump, bunny-hop and air-strafe, aim down sights, headshots, minimap, kill feed, and a Tab scoreboard | **Free-for-all**: 5 bots that also fight each other, first to 20 kills in 5 minutes, with respawns. **Rounds**: 8 kills per round, best of 3 |
| **Rare Finds** | Trivia | 7 prompts per round from 30 categories, one answer each, 30-second timer; rarer correct answers score 10/40/70/100 points | Daily round (with a day streak and a gem tally) or random round; highest score |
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
    └── extra data files    chess/engine.js, chess/pieces.js, chess/puzzles.js, sixtries/words.js, sixtries/guesses.js, rarefinds/questions.js
```

Every game is a single classic `<script>` with no modules or libraries. That's what lets the site run straight from `file://`.

## Notes and simplifications

These are the things I had to simplify or assume, for your review:

- **Original games, not copies.** Each game is modelled on the genre and mechanics you asked for (idle clicker, territory conquest, chess, five-letter word puzzle, modern block stacker, browser FPS, rarity trivia), but with its own name, art and text. They don't reuse any other game's name, characters, artwork or exact look.
- **Arena Rush** is real 3D rendered with hand-written WebGL (no libraries). The map is built from boxes and the characters are simple block figures, not detailed models. Opponents are bots; there's no online multiplayer.
- **Frontier** bots are simple and opportunistic. Alliances last 2.5 minutes, and bots accept or refuse with a simple random rule (they refuse if you attacked them recently). Boats travel along the shortest water route and land on the tile you clicked.
- **Rare Finds**: how rare each answer is comes from my own hand-made tiers, not real player data. Answers that aren't in the bank (30 prompts, roughly 1,800 answers) count as wrong even if they're correct. Small typos are accepted.
- **Six Tries**: answers come from a hand-picked list of about 770 common words. Accepted guesses add five-letter words from the public-domain Webster's Second dictionary that ships with macOS (`/usr/share/dict/web2`), plus plurals of its four-letter words. That list has some obscure words and lacks a few modern ones. The daily word follows a fixed shuffled order starting from 1 Jan 2026.
- **Chess**: the computer uses alpha-beta search with iterative deepening, a capture search and piece-square tables. Level 5 thinks for up to about 2.6 seconds and plays solid club-level chess, but it is far weaker than a dedicated chess engine. There are no online games, ratings or puzzles.
- **Stack Rush**: the CPU opponent places pieces at a fixed rate using a board-scoring heuristic, not a search. There's no key rebinding and no online play.
- **Crumb Clicker**: offline earnings run at 50% speed, capped at 8 hours. The test kitchen has a 90-second cooldown.
- **Sound** is generated live with the Web Audio API (no audio files). The 🔊 button in the header mutes every game, and the setting is remembered.
- **Sharp graphics**: canvas games render at your screen's pixel density, so they stay crisp on Retina/HiDPI displays.

- **Chess puzzles** were generated offline by this site's own engine. It played noisy games against itself, and positions were kept when one move clearly won (checked again at a higher depth) or forced mate. Puzzle ratings are estimates from depth and line length, not from player data. In a mate puzzle, any move that also mates is accepted.
- **Chess analysis** uses the same engine at about 0.26 s per position, so the verdicts are good but not perfect. Accuracy uses a published-style formula based on win-chance loss.
- **Arena Rush bots** aim with a hit chance rather than real projectiles. Moving, jumping, sliding and moving fast all make you harder to hit.
