# Overnight log: Arcade Shelf

Running log of decisions, assumptions, checks and blockers while building the game site on my own.

## Decisions and assumptions
- **Original games, not clones.** The request asked for games that "look and play like" specific titles (Cookie Clicker, OpenFront, Wordle, Tetr.io, Krunker.io, Krillion). Each one is built as an original game in the same genre, with the requested mechanics, controls and win/lose rules, but with its own name and visuals and none of the original branding or art. Chess is public domain, so it's implemented in full.
  - Crumb Clicker (idle clicker), Frontier (territory conquest), Chess, Six Tries (5-letter word puzzle), Stack Rush (falling blocks), Arena Rush (FPS), Rare Finds (rarity trivia), plus the extra games Brick Blitz (brick breaker) and Serpent (snake).
- **Tech:** plain HTML/CSS/JS with classic `<script>` tags (no ES modules), so everything works from `file://` with no server. There are no external assets: art is SVG/CSS/canvas. None of the games use sound.
- **Layout:** `game-arcade/index.html`, `css/site.css` (shared), `assets/thumbs/*.svg`, and `games/<name>/{index.html,<name>.css,<name>.js}`.
- **Branch:** work happens on `claude/game-arcade`, created from the existing `claude/mac-optimizer-skill-faurqi` branch. Nothing is pushed.

## Progress
- Site shell, home page and 9 thumbnails: done.
- Crumb Clicker: done. Saves to localStorage, gives offline earnings, has a golden-crumb event, and prices grow 15% per item bought.
- Six Tries: done. The daily word is seeded by date, there's a practice mode, and stats are saved. The bundled list has about 770 words, so some real words are rejected as "Not in word list".
- Chess: done. Perft checks against the published reference counts pass (start d3/d4, Kiwipete d2/d3, positions 3 and 4). Hard AI takes under 1 s per move.
- Stack Rush: done. Includes SRS kicks, 7-bag, hold, 5-piece next queue, lock delay, T-spin, B2B, combo and all-clear scoring, plus Marathon, Sprint and Blitz modes.
- Arena Rush: written. It's a raycaster with pointer-lock aim, bots that path toward the player via a BFS flow field, headshots (only possible while jumping, since the camera can't look up or down), and best-of-3 rounds with an 8-kill target.

## Checks
- `node --check` passes on every game script.
- Chess perft: all match.
- Frontier, Rare Finds, Brick Blitz and Serpent: done.
- README written.

## Browser checks (local static server, used only for testing)
- The preview pane shows `file://` pages as static snapshots (no CSS or JS), so I served the folder with `python3 -m http.server` through `.claude/launch.json` for testing only. That file isn't committed.
- No console errors on any page. These interactions were confirmed: chess (e2–e4 shows 2 move dots, and the computer replies), Six Tries (rejects words not in the list, colours tiles), Crumb Clicker (20 clicks, buying a Spatula raises its price 15→18, upgrades appear), Rare Finds (a full 7-question round reaches the summary), Stack Rush (Sprint starts, and 30 hard drops top out with "Game over"), Arena (renders and turns), Frontier (spawn, expansion, leaderboard).
- The pane was hidden or in the background for most of the session, which throttles `requestAnimationFrame`. So frame-driven games were also checked headlessly (next section).

## Headless simulations (Node + stubbed DOM/canvas, driving rAF by hand)
- Arena Rush: an autopilot that aims at the nearest bot wins the match 2–0. A player who spins in place loses 0–2. Rounds, the kill target and match end all work.
- Brick Blitz: an autopilot that tracks the ball clears all 5 levels. After a lost life the ball waits on the paddle for relaunch.
- Serpent: wrap mode survives, and with solid walls it ends with "You hit the wall."
- Frontier balance: at first, an autopilot spamming 60 clicks every 2 s won in about 1 minute every time. I then slowed expansion (at most 14 tiles per tick per attack instead of 40) and made the bots act more often and commit more troops. After that, a human-paced random clicker won 1 of 3 (4m31s) and lost 2 (8m52s, 3m42s). Spam-clicking still wins quickly; that's treated as skill, not a bug.
- I added read-only debug hooks (`window.__arena`, `window.__brick`, `window.__rareFinds`) for these checks. They don't change gameplay.

## Blockers
- None. A real-time, human feel check of Arena Rush and Stack Rush (mouse feel, auto-repeat timing) still needs a person: see MORNING_SUMMARY.

---

## Polish pass (v2), working copy in `Documents/game project`

The request was to make every game "more sophisticated, less pixelated and more accurate to the real game". I made no carbon copies: names, artwork and exact looks stay original. Everything else got deeper mechanics and better presentation. This folder is not a git repository, so nothing here is committed. A backup of the v1 copy is in the session scratchpad.

Assumptions and decisions:
- Shared helpers `js/hidpi.js` (crisp canvases) and `js/sfx.js` (Web Audio sounds and a mute button) are loaded by every game page.
- Arena Rush was rewritten in hand-written WebGL rather than with a library, so it still runs from `file://` with no downloads.
- Chess: the engine became a factory function so the same code also runs in a Blob-URL Web Worker. If the browser refuses the worker, the move search falls back to the main thread.
- Chess timing investigation: Level 5 sometimes appeared to take 25 s or more in Node tests. Instrumenting the search showed **0 ms of CPU time** during those gaps, so the OS paused the test process; it was not an engine bug. In normal runs, searches stop within about 5 ms of their 2.6 s budget.
- Stack Rush: garbage uses one hole column per attack and goes into the stack only on a lock that clears no lines (common modern rule). Incoming garbage waits 0.5 s and can be cancelled by your own attacks.
- Frontier: the win condition changed from "70% of the main continent" to "70% of all land", because boats now make islands reachable.
- Clicker: prestige gives heirlooms = floor(cbrt(lifetime crumbs / 1e9)), each worth +2% production. Achievements add +1% each.
- Six Tries' word list was not expanded. Hand-typing thousands of valid words risked adding errors, so I left it at about 770 words.

---

## Depth pass (v3): fuller games, still original

The request was to match the depth of a reference site that builds original games around real genres. Names, art and looks stay original; features go much deeper.

Assumptions and decisions:
- **Chess puzzles** were generated offline with the site's own engine, using noisy self-play at depth 2 and checks at depth 3–4. A puzzle is kept only when one move is clearly best, or when it forces mate. 298 survived. A checker script confirmed every line is legal and every mate line ends in checkmate.
- **Chess rating** uses Elo, with the computer levels rated 500–1900. K is 40 for your first 10 games (first 15 puzzles), then 24 for games and 20 for puzzles. A failed puzzle costs rating once, and you can then keep trying.
- **Chess analysis**: about 0.26 s of engine time per position. Classes come from the drop in win chance: excellent < 2%, good < 5%, inaccuracy < 10%, mistake < 20%, blunder beyond that. Opening "book" moves come from the built-in openings table.
- **Frontier** building costs grow 1.5× per copy you own. Missiles cost 400 gold and cost more as you build silos. Bots build silos only after 500 tiles and aim at the leader.
- **Arena Rush**: air strafing follows the classic rule that air control only adds speed sideways to your motion. Speed is capped at 12 m/s. Holding jump on landing skips ground friction (bunny-hop). Free-for-all bots pick the nearest visible target and prefer whoever last shot them.
- **Six Tries**: the accepted-guess list comes from `/usr/share/dict/web2` (public domain) plus plurals of its 4-letter words. Answers still come only from the curated list.
- **Stack Rush finesse** counts extra presses against the fewest needed on an empty board, using taps, wall moves and three rotations. It does not account for soft drops or tucks.
- **Zen mode**: a top-out clears the board and play continues.
- **Clicker**: selling refunds 25%. The test kitchen gives ×3 production for a perfect bake and ×1.5 for a good one, for 60 s, with a 90 s cooldown.

Bugs found and fixed:
- The puzzle generator compared the evaluation with the wrong sign, so it found almost nothing until fixed.
- Zen mode spawned two pieces after a normal lock, which could end the game. It now spawns once and is retested (60 board resets in a minute, no game over).
- The Arena scoreboard could run off the bottom of short screens. It is now clamped into view.
- Frontier hover crashed on neutral tiles after building hover text was added. Fixed.

## Blockers
- None.
