# Overnight log: Arcade Shelf

Running log of decisions, assumptions, checks and blockers while building the game site on my own.

## Decisions and assumptions
- **Original games, not clones.** The request asked for games that "look and play like" specific titles (Cookie Clicker, OpenFront, Wordle, Tetr.io, Krunker.io, Krillion). Each one is built as an original game in the same genre, with the requested mechanics, controls and win/lose rules, but with its own name and visuals and none of the original branding or art. Chess is public domain, so it's implemented in full.
  - Crumb Clicker (idle clicker), Frontier (territory conquest), Chess, Six Tries (5-letter word puzzle), Stack Rush (falling blocks), Arena Rush (FPS), Rare Finds (rarity trivia), plus the extra games Brick Blitz (brick breaker) and Serpent (snake).
- **Tech:** plain HTML/CSS/JS with classic `<script>` tags (no ES modules), so everything works from `file://` with no server. There are no external assets: art is SVG/CSS/canvas, and sounds are synthesised with the Web Audio API where used.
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
