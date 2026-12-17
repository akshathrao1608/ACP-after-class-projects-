# Arcade Shelf

A collection of ten browser games built with plain HTML, CSS and JavaScript. There's no install, server, build step or internet connection needed to play. (Tidemark is written in TypeScript, but its built copy in `games/tidemark/` is plain files too; only its online multiplayer needs a server.)

## How to run

Open `index.html` in any modern browser (Chrome, Edge, Firefox or Safari) by double-clicking it. The home page links to every game, and each game page has a "Back to home" link.

Progress, best scores and stats are saved in your browser's `localStorage`.

## Games

| Game | Genre | Core loop | Win / lose |
|---|---|---|---|
| **Starforge** | Idle clicker | Click a dying star for stardust; 15 generators (prices rise 14% each; buy 1/10/100/max or sell), 227 upgrades, 192 feats (+1% each), comets whose buffs stack into combos, collapse for cores and a 24-node skill tree, supernovas and rule-changing laws, 7 challenges, an orbital garden, a resource market, solar flares and void leeches | Endless; first collapse at about 4–6 hours |
| **Tidemark** | Real-time strategy | Conquer a procedurally drawn, hand-inked sea chart, or **The World** (the real continents, with bot nations named after real countries and starting at their capitals), at 800×400 to 2400×1200 tiles, against up to 99 rivals: bot nations with five personalities and passive tribes. Pick a spot, then spread tile by tile; conquest speed depends on your troop ratio, the length of the border and the terrain. Troops regrow fastest at half your cap, and a slider sets the share you send. Gold buys towns (troop cap), harbors, forts, rail depots (income from linked towns), rocket sites and interceptor batteries, from a build bar at the bottom of the screen with live prices and a placement preview. Single-player games can run at 1×, 2× or 4× speed, and the map redraws at a capped 30, 45 (default) or 60 fps. A Troops ⇄ Gold slider shifts your people between soldiers and workers (from 0.25× to 1.75× of each rate). Transport boats make landings, trade ships pay both harbors, and warships hunt enemy shipping. Diplomacy: alliance requests that expire, renewals, betrayal (marked a traitor), donations, embargoes and quick-chat. Late game: long-range strikes with a blast radius that batteries can shoot down. Online lobbies with codes and reconnects | Hold 40/60/80% of the land, or be the last nation standing |
| **Chess** | Board game | Full rules, drag-and-drop, clocks, eval bar, opening names, and **10 computer opponents** rated about 250 to 2050. Each has a play style (capture-happy, cautious, attacking, positional) and controlled mistakes at the lower levels, and your record against each one is kept. The page stays still during a game: the board fits the window and is pinned in place, arrow keys step through moves without scrolling, and only the move list scrolls. Also a rating, **298 puzzles** and full **game analysis** | Checkmate, resign, timeout or draw |
| **Letterlock** | Word deduction | Deduce a hidden 4, 5 or 6 letter word in 6, 6 or 7 guesses. Letters are marked locked, loose or absent with shapes as well as colours, and repeated letters are counted correctly. Hard mode, daily (one try per length), unlimited (no repeats until the list runs out), vault runs (5 words, unused guesses carry over, a perk between words) and timed duels shared by link. Streaks, guess distribution and average time | Open the vault |
| **Stackyard** | Falling-block puzzle | A 9×18 dock. Pieces of 3 to 5 cells (all 21 shapes) in 4 cargo colours, each with its own mark. Clear a full row or 8+ touching cells of one colour; cargo then drops by column, so chains happen, and each chain step multiplies the score. Hold, 3-piece preview, ghost, soft and hard drop, 500 ms lock delay (15 resets), wall nudges, shuffled bag of the whole piece set. Cargo events every 90 s (fog, crosswind, heavy crate). Marathon (speed up every 10 clears), 3-minute score, 40 puzzle stages, versus bot (3 levels) that trades junk rows | Survive; beat your score; solve 40 stages |
| **Arena Rush** | First-person shooter | Real 3D (WebGL). Three maps and four classes (assault rifle, sniper, SMG or shotgun, plus a pistol). Air-strafing, bunny-hopping, ADS, headshots, and a Tab scoreboard. A **bot difficulty slider** (Recruit to Nightmare) sets reaction time, fire rate, accuracy, damage, speed, health and how much bots focus on you | **Free-for-all**: first to 20 kills in 5 minutes. **Rounds**: 8 kills per round, best of 3 |
| **Rare Finds** | Trivia | **402 prompts in 7 categories** (about 23,900 accepted answers): general knowledge, science and nature, geography, history and myth, sports, arts and entertainment, food and drink. Unlimited tries inside a 30-second timer, plus a Pass button. Lenient autocorrect reads a misspelt answer as the closest accepted spelling ("jaakrta" becomes Jakarta). A drill digs through four rock layers with a rarity meter, a stamp and confetti for rare finds, worth 10/40/70/100 points | Daily mixed round (with a day streak) or a random round in any category |
| **Pocket Cross** | Mini crossword | A 5×5 crossword with Across and Down clues, a clue bar, auto-advance, keyboard navigation (arrows, Space, Tab, Enter, Backspace), pencil mode, check and reveal (square, word, puzzle), autocheck, clear, pause, an on-screen keyboard on touch screens and a 265-puzzle archive. Every clue carries a category tag (General knowledge, Geography, Science & nature, History, Sport, Arts & entertainment, Food & drink, Wordplay), and every puzzle mixes at least three | Fill the grid correctly. Stats track solves, best and average times, and a daily streak (no reveals) |
| [Prism Break](games/prismbreak/index.html) | Brick breaker | 40 levels in 4 worlds with bosses, charged catch, heat meter, 7 brick types, 5 power-ups and 2 hazards, perks between worlds, level editor with share codes
| **Coil** | Snake | A light-serpent on a 24×24 circuit board, 8 to 16 moves a second. Two-turn buffer, no instant reversal. Normal food (+1), decaying food (+5, fades in 6 s) and prisms (shorten by 4); eating within 4 s builds a combo up to ×5. Dash spends tail length for speed and one pass through a wall. 25-level campaign with portals, moving gates and keys, 3 stars each, and a boss every fifth level that you beat by encircling it. Endless mode adds a hazard every 10 food. Ghost replay of your best run | Clear 25 boards; endless high score |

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
- **Tidemark** replaces Frontier (whose old link now redirects). It's an original game: its own name, map style, rules and numbers. Source is in `tidemark/` (TypeScript, Vite, Vitest, Node + `ws`). `npm run build` writes the playable copy to `games/tidemark/` as one classic script and one stylesheet, so it still opens from `file://`. The simulation is deterministic (seeded RNG, fixed 10 ticks per second, only arithmetic and square roots, which give the same result on every machine) and is kept separate from drawing and networking.
- **Tidemark multiplayer** needs one person to run the server: in `tidemark/`, run `npm install`, then `npm run server`. Friends open `http://<that computer's address>:8787/`, enter the same server address, and join with the four-letter lobby code. The server runs the real game, checks every action and sends only each tick's accepted actions; clients compare state hashes every 5 seconds and reload from a snapshot if they ever drift. A reloaded tab rejoins its game automatically. There's no accounts system, matchmaking or hosting: it's meant for a home network or a server you run yourself.
- **Tidemark's World chart** uses the same hand-drawn coastlines as the old Frontier world map (a few degrees of accuracy), roughened slightly so coasts look natural, on a Miller-style projection from 84°N to 58°S (no Antarctica). The projection is a polynomial fit so every machine computes the identical map. Countries are starting points, not borders.
- **Tidemark performance** (`npm run bench`, 100 players): at 2000×1000 the simulation averages about 1.3 ms per tick over the first 5 minutes and about 3 ms late in the game. On the 2400×1200 World chart it averages about 3.4 ms (worst tick 17 ms). The browser held 60 fps at 2000×1000 in the opening minutes; I couldn't measure frame rate at 2400×1200 because the preview pane was in the background. Rendering redraws only the part of the territory layer that changed.
- **Rare Finds**: how rare each answer is comes from my own hand-made tiers, not real player data. Answers that aren't in the bank (402 prompts, roughly 23,900 answers) count as wrong even if they're correct. Typos are accepted generously, so now and then a wrong answer gets read as a close-looking right one.
- **Pocket Cross**: an original mini crossword, not the New York Times Mini. It doesn't use their name, look or puzzles. The 265 grids were filled by a script from word lists, and all clues were written for this game. The first 100 keep their grids; their clues were re-mixed so they also span categories. About 570 category clues add trivia and proper-noun answers (capitals, rivers, planets, composers, gods, currencies). Most puzzles mix 4–6 categories; 11 manage only 3, because their answers are plain words. A word appears in at most 8 puzzles, usually with a different clue each time. Grids use black corner squares, and none are fully open 5×5. Today's puzzle cycles through all 265 by date, so the puzzle shown for a given day changed with this update; saved solves and times are kept.
- **Letterlock**: answers come from hand-picked lists (641 four-letter, 772 five-letter, 532 six-letter common words). Accepted guesses come from public-domain lists: ENABLE and Webster's Second for five letters, and Webster's Second plus regular plurals and -ed/-er/-ing forms for four and six (Webster's lists base forms only). `tools/letterlock-words.py` rebuilds them, and `node --test tests/` runs the feedback tests. Vault runs carry over at most 5 guesses.
- **Chess**: the computer uses alpha-beta search with iterative deepening, a capture search and piece-square tables. Level 5 thinks for up to about 2.6 seconds and plays solid club-level chess, but it is far weaker than a dedicated chess engine. There are no online games, ratings or puzzles.
- **Stackyard**: every one of the 40 puzzle stages was built by `tools/stackyard-puzzles.js` and proved solvable: the tests replay each stored solution through the game's rules. `tests/stackyard.test.js` covers row and colour clears, column drops and multi-step chains.
- **Letterlock** replaces Six Tries (whose old link now redirects).
- **Coil** replaces Serpent (whose old link now redirects).
- **Stackyard** replaces Stack Rush (whose old link now redirects).
- **Prism Break** replaces Brick Blitz (whose old link now redirects).
- **Starforge** replaces Crumb Clicker (whose old link now redirects). Source is TypeScript in `starforge/` (`npm test` for the economy tests, `npm run pacing` for the progression simulator, `npm run build` to rebuild `games/starforge/`); balance notes are in `starforge/BALANCE.md`. Offline earnings run at 50% speed, capped at 8 hours (skills raise both).
- **Sound** is generated live with the Web Audio API (no audio files). The 🔊 button in the header mutes every game, and the setting is remembered.
- **Sharp graphics**: canvas games render at your screen's pixel density, so they stay crisp on Retina/HiDPI displays.

- **Chess puzzles** were generated offline by this site's own engine. It played noisy games against itself, and positions were kept when one move clearly won (checked again at a higher depth) or forced mate. Puzzle ratings are estimates from depth and line length, not from player data. In a mate puzzle, any move that also mates is accepted.
- **Chess analysis** uses the same engine at about 0.26 s per position, so the verdicts are good but not perfect. Accuracy uses a published-style formula based on win-chance loss.
- **Arena Rush bots** aim with a hit chance rather than real projectiles. Moving, jumping, sliding and moving fast all make you harder to hit.
- **Chess bot ratings** are estimates on this site's own scale, not official Elo. Short engine-vs-engine matches confirmed that the higher-rated bot wins at the low and middle levels.
- **Arena Rush difficulty** was tuned with an automated player that has human-like aim limits. From Regular to Nightmare, the damage it took rose from about 20 to 1,200 per match.
- **Design**: the site uses system fonts only (Avenir Next Condensed on Macs, with fallbacks), so it still works offline. Stylesheet and script links carry a `?v=3` tag so browsers pick up new versions.
