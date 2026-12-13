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
