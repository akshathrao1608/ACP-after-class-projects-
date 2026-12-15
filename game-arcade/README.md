# Arcade Shelf

A collection of nine browser games built with plain HTML, CSS and JavaScript. There's no install, server, build step or internet connection needed.

## How to run

Open `index.html` in any modern browser (Chrome, Edge, Firefox or Safari) by double-clicking it. The home page links to every game, and each game page has a "Back to home" link.

Progress, best scores and stats are saved in your browser's `localStorage`.

## Games

| Game | Genre | Core loop | Win / lose |
|---|---|---|---|
| **Crumb Clicker** | Idle clicker | Click the biscuit, buy or sell 12 kinds of helpers (prices rise 15% per purchase; selling refunds 25%), 50+ upgrades, golden crumbs with five effects (frenzy, click storm, helper rush, chain, lucky), a test-kitchen timing minigame, a news ticker, 55 achievements (+1% each), and Rebake for permanent heirloom recipes | Endless; aim for bigger numbers |
| **Frontier** | Real-time strategy | A setup panel over a live map: your name and colour, six map types (a **World** map of the real continents where rival nations start at their capitals, plus Continents, Pangaea, Archipelago, Inland Sea, Twin Shores), pick-a-spot or random start, 5–40 rival nations, up to 80 warbands, a flat pixel-style map, armies that grow into the millions and gold in the hundreds of thousands, three difficulties and a win threshold. In play: attack with a share of your troops, sail boats, earn gold, build cities, ports, defence posts and silos, and fire missiles. Right-click any tile for buildings, alliances, gifts and strikes. Troops regrow fastest at about 40% of your cap | Hold 50/65/80% of the land, or eliminate every rival nation |
| **Chess** | Board game | Full rules, drag-and-drop, clocks, eval bar, opening names, and **10 computer opponents** rated about 250 to 2050. Each has a play style (capture-happy, cautious, attacking, positional) and controlled mistakes at the lower levels, and your record against each one is kept. The page stays still during a game: the board fits the window and is pinned in place, arrow keys step through moves without scrolling, and only the move list scrolls. Also a rating, **298 puzzles** and full **game analysis** | Checkmate, resign, timeout or draw |
| **Six Tries** | Word puzzle | Guess a 5-letter word in 6 tries with colour feedback. About **12,400** words are accepted as guesses. Hard mode, high-contrast colours and a copyable result grid | A daily word plus unlimited practice, with streak stats |
| **Stack Rush** | Falling-block puzzle | 7-bag, hold, 5-piece queue, ghost, SRS kicks plus 180° rotation, T-spins, combos, back-to-back, all clears, adjustable handling, finesse-fault counting, Sprint split times and Zen mode (no game over) | Marathon, Sprint 40L, Blitz, Zen, and Versus CPU with garbage |
| **Arena Rush** | First-person shooter | Real 3D (WebGL). Three maps and four classes (assault rifle, sniper, SMG or shotgun, plus a pistol). Air-strafing, bunny-hopping, ADS, headshots, and a Tab scoreboard. A **bot difficulty slider** (Recruit to Nightmare) sets reaction time, fire rate, accuracy, damage, speed, health and how much bots focus on you | **Free-for-all**: first to 20 kills in 5 minutes. **Rounds**: 8 kills per round, best of 3 |
| **Rare Finds** | Trivia | **402 prompts in 7 categories** (about 23,900 accepted answers): general knowledge, science and nature, geography, history and myth, sports, arts and entertainment, food and drink. Unlimited tries inside a 30-second timer, plus a Pass button. Lenient autocorrect reads a misspelt answer as the closest accepted spelling ("jaakrta" becomes Jakarta). A drill digs through four rock layers with a rarity meter, a stamp and confetti for rare finds, worth 10/40/70/100 points | Daily mixed round (with a day streak) or a random round in any category |
| **Pocket Cross** | Mini crossword | A 5×5 crossword with Across and Down clues, a clue bar, auto-advance, keyboard navigation (arrows, Space, Tab, Enter, Backspace), pencil mode, check and reveal (square, word, puzzle), autocheck, clear, pause, an on-screen keyboard on touch screens and a 100-puzzle archive | Fill the grid correctly. Stats track solves, best and average times, and a daily streak (no reveals) |
| **Brick Blitz** | Brick breaker | Paddle and ball, silver (2-hit) and gold (unbreakable) bricks, power-ups (wide paddle, multi-ball, slow ball, extra life) | Clear 5 levels with 3 lives |
| **Serpent** | Snake | Four modes (classic, wrap-around, maze with five layouts that change every 10 apples, and portals), three speeds, power-ups (golden apple, slow-mo, shrink, ghost), combos up to ×5, and per-mode best scores and stats | Game over when you hit a wall, a maze block or your own tail |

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
- **Frontier**'s world map is hand-drawn from rough coastline outlines (a few degrees of accuracy) on a Miller-style projection cut at the Bering Strait. Small islands and narrow straits are simplified, and countries are starting points, not real borders. All maps now use a finer 192×120 grid.
- **Frontier** bots are simple and opportunistic. Alliances last 2.5 minutes, and bots accept or refuse with a simple random rule (they refuse if you attacked them recently). Boats travel along the shortest water route and land on the tile you clicked.
- **Rare Finds**: how rare each answer is comes from my own hand-made tiers, not real player data. Answers that aren't in the bank (402 prompts, roughly 23,900 answers) count as wrong even if they're correct. Typos are accepted generously, so now and then a wrong answer gets read as a close-looking right one.
- **Pocket Cross**: an original mini crossword, not the New York Times Mini. It doesn't use their name, look or puzzles. The 100 grids were filled by a script from common-word lists and all clues were written for this game. Grids use black corner squares, and none are fully open 5×5. Today's puzzle cycles through the 100 by date.
- **Six Tries**: answers come from a hand-picked list of about 770 common words. Accepted guesses are every five-letter word in the public-domain ENABLE word list (the standard open word-game list, from github.com/dolph/dictionary) plus every five-letter word in Webster's Second (macOS `/usr/share/dict/web2`) and a few modern words: about 12,400 in all. Webster's Second adds some archaic words. The daily word follows a fixed shuffled order starting from 1 Jan 2026.
- **Chess**: the computer uses alpha-beta search with iterative deepening, a capture search and piece-square tables. Level 5 thinks for up to about 2.6 seconds and plays solid club-level chess, but it is far weaker than a dedicated chess engine. There are no online games, ratings or puzzles.
- **Stack Rush**: the CPU opponent places pieces at a fixed rate using a board-scoring heuristic, not a search. There's no key rebinding and no online play.
- **Crumb Clicker**: offline earnings run at 50% speed, capped at 8 hours. The test kitchen has a 90-second cooldown.
- **Sound** is generated live with the Web Audio API (no audio files). The 🔊 button in the header mutes every game, and the setting is remembered.
- **Sharp graphics**: canvas games render at your screen's pixel density, so they stay crisp on Retina/HiDPI displays.

- **Chess puzzles** were generated offline by this site's own engine. It played noisy games against itself, and positions were kept when one move clearly won (checked again at a higher depth) or forced mate. Puzzle ratings are estimates from depth and line length, not from player data. In a mate puzzle, any move that also mates is accepted.
- **Chess analysis** uses the same engine at about 0.26 s per position, so the verdicts are good but not perfect. Accuracy uses a published-style formula based on win-chance loss.
- **Arena Rush bots** aim with a hit chance rather than real projectiles. Moving, jumping, sliding and moving fast all make you harder to hit.
- **Chess bot ratings** are estimates on this site's own scale, not official Elo. Short engine-vs-engine matches confirmed that the higher-rated bot wins at the low and middle levels.
- **Arena Rush difficulty** was tuned with an automated player that has human-like aim limits. From Regular to Nightmare, the damage it took rose from about 20 to 1,200 per match.
- **Design**: the site uses system fonts only (Avenir Next Condensed on Macs, with fallbacks), so it still works offline. Stylesheet and script links carry a `?v=3` tag so browsers pick up new versions.
