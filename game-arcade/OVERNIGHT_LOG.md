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

---

## Pass v4: difficulty, Frontier setup, chess bots, words, categories, redesign

Decisions and assumptions:
- **Arena Rush difficulty**: five levels. Each sets reaction time (a bot must see you for a moment before firing), fire interval, accuracy, damage, speed, health, how well bots track a moving target, strafe rhythm, and "focus" (how strongly free-for-all bots prefer you over each other). Tested with a human-like autopilot (0.45 s reaction, limited turn speed, aim wobble):
  - Regular: about 19 damage taken, no deaths.
  - Elite: about 290 damage taken, 1 death.
  - Nightmare: about 1,200 damage taken and 9 deaths in one run; it lost 19–20 in another.
- **Frontier menu**: built after the structure of the reference site's real-time mode: a settings panel over a live map. The style and wording are original.
  - Settings: name, colour, map type, start (pick or random), rival nations, warbands, difficulty and win threshold.
  - Play: right-click menu for buildings, alliances, gifts and strikes. Troop growth now peaks at about 40% of the cap.
  - Warbands are weak, never build, boat or make treaties, and are not needed for a wipe-out win.
  - Gifts raise a bot's goodwill, which lowers its urge to attack you and raises its chance of accepting an alliance. Goodwill fades over time.
- **Chess bots**: 10 named opponents. Strength comes from depth, time, root noise and a chance to play a move 60–900 centipawns worse than the best (never a losing-to-mate move). Style comes from small root bonuses for captures, checks, castling, pawn pushes, early queen moves and moving toward the enemy king.
- **Six Tries**: macOS has no complete modern word list. The system dictionary app's data is copyrighted, so I didn't use it. I generated regular inflections from the public-domain web2 list instead, which covers common words well. Downloading a published open list (such as ENABLE) is possible but needs your permission.
- **Rare Finds**: 26 new prompts and 7 categories. The animation is an original "dig" through rock layers (my own theme for this game, not the reference game's ocean). It respects reduced-motion settings.
- **Redesign**:
  - Removed the generic look: navy with amber, emoji in the UI, a coloured word in the logo, gradient headers.
  - Added a warm dark palette, a condensed display face, and a home page whose picture is a shelf of game boxes that link to each game.
  - Game pages share the palette.

Bugs found and fixed:
- **Frontier**: starting a second match without the setup step reused the claimed map. Start now always uses a fresh map.
- **Arena difficulty slider**: a non-integer value could pick no difficulty. It now falls back to Veteran.
- **Browser cache**: browsers kept the old stylesheets after the redesign. Added version tags to the CSS and JS links.

## Blockers
- None. One decision is open: whether to download a published open word list for Six Tries.

### Follow-up: ENABLE word list (approved by you)
- I downloaded `enable1.txt` (1.7 MB, 172,823 words, plain lowercase text) from `raw.githubusercontent.com/dolph/dictionary` into the scratchpad and checked that it contains only letters.
- Six Tries now accepts its 8,636 five-letter words, plus web2's five-letter words and a few modern ones: 12,394 in all.
- The rule-built forms from v4 were dropped. Checking them against ENABLE showed 7,526 that were mostly not real words (e.g. "aaing"), so the list is smaller but every word in it is real.
- All 770 answers are accepted, and so is a set of common inflected words.


## v5: world map and a still chess page
- Assumption: "the openfront thing" means Frontier, and "world wide map" means a recognisable map of the real world. I drew coastlines myself as rough polygons, using no outside map data.
- Assumption: "keep the window still" means the page must not scroll or jump during play. Fixes:
  - `scrollIntoView` on the move list was scrolling the whole page; the list now scrolls only itself.
  - Arrow and Space keys no longer scroll the page.
  - The board is pinned and sized to the window.
- Changed the Frontier grid to 192×120 (CELL 5) so the world map is readable. Tile-based distances were scaled to match, and every map was run headless afterwards.
- Made the Frontier setup code null-safe when `.fr-layout` is missing (it crashed the headless harness).
- Bumped cache tags to `?v=4` for the changed Chess and Frontier files.


## v6: Frontier scale and pixel map, Rare Finds autocorrect
- Assumption: "sheer scale of population growth" means bigger numbers and faster growth. I used troops ×100 (TS), gold ×1000 (GS) and growth ×1.5 (GROWTH) as constants at the top of the buildings section, so they are easy to tune.
- Assumption: "pixelated map" means flat per-tile colours with no smoothing, so I replaced the smooth shaded terrain.
- Saved setups with nation or warband counts that no longer exist fall back to 12 nations and 16 warbands.
- Assumption: Rare Finds autocorrect should snap to the closest answer but not turn wrong answers into right ones. I tuned the limits against every same-category answer from other prompts.

## v7 pass (Serpent features, Rare Finds tries, Pocket Cross)
- **Assumption: "The Mini by NY Times".** I built an original game, Pocket Cross, with the same format and controls as a daily 5×5 mini: clue bar, check, reveal, pencil, timer and archive. It doesn't use the NYT name, branding, look or any of their puzzles, and every grid and clue is new.
- **Puzzle generation**:
  - A Node backtracking filler (in the scratchpad, not shipped) filled grids from the Six Tries answer list plus hand-written 3- and 4-letter lists. Patterns are black-corner layouts with 180° symmetry.
  - Each word was limited to 3 puzzles. Open 5×5 grids couldn't be filled from common words, so none are included.
  - 104 grids were generated and 100 kept, in a fixed shuffled order. I wrote 705 clues.
- **Rare Finds leniency**: loosened as asked, which raises false "corrections" across prompts from 16 to 55 out of 2,472. Two guards limit the worst cases: any slip of 2 or more needs the right first letter, and a prefix must cover at least half the answer.
- **Question bank**: 346 new prompts in `questions_more.js`. Answers listed twice keep their first tier, and prompts given fewer than four tiers are split automatically. I dropped a few prompts that duplicated originals, and an advertising-slogan prompt because it would reproduce brand copy.

## v8: Frontier replaced by Tidemark
- **Assumption: "replace frontier".** Tidemark takes Frontier's place on the home page. `games/frontier/index.html` now redirects to Tidemark, and the old Frontier files were removed. They remain in git history (last in commit 71996cb).
- **Assumption: the stack versus `file://`.** The spec asked for TypeScript, Vite and Node with WebSockets, while the arcade promises "double-click index.html". So the source lives in `tidemark/` and the build writes one classic `<script defer>` plus one stylesheet into `games/tidemark/`. Solo play works offline from disk; only multiplayer needs `npm run server`. The built files are committed so the arcade needs no build step to play.
- **Assumption: rendering.** I used Canvas 2D, not WebGL. The chart is drawn once into an offscreen layer, and territory is an ImageData layer that redraws only the rectangle that changed. That held 60 fps at 2000×1000 with 100 players, so WebGL wasn't needed.
- **Netcode choice: lockstep with an authoritative server.** The server runs the real game. Clients send intents; the server shape-checks them (`sanitize`, which always takes the player id from the socket), checks they're allowed right now (`validate`), rate-limits each player to 20 per second, then broadcasts each tick's accepted intents. Only intents travel over the wire, never state. Hash checkpoints every 50 ticks trigger a snapshot resync if a client ever drifts. Reconnecting by token sends a snapshot, then turns resume.
- **Bugs found by the tests:**
  - Captured tiles stayed in the old owner's border set. This was harmless for display but broke snapshot equality.
  - Bots iterate border sets in insertion order, so snapshots now store that order.
  - Tribes over their size limit could keep an attack running; they now stop.
- **Balance numbers are first guesses**, all in `src/sim/constants.ts`:
  - Building costs double with each one you own (capped at ×6).
  - Strikes: shell 500k (radius 14), hammer 2.5M (radius 42). Batteries hit 75% of the time within 90 tiles and reload in 8 s.
  - Alliances last 5 minutes; renewal opens in the last 30 s. Traitors are marked for 2 minutes (half growth, and 20% cheaper to attack).
- **No blockers.**

## v9: Tidemark World chart and finer maps; Pocket Cross categories and 165 more puzzles
- **Assumption: "add tidemark".** Tidemark was already on the home page from v8, so I read this as "add to Tidemark" (the real continents). The home-page text now mentions the World chart.
- **Assumption: "increase the frames available to capture … stay pixelated but less pixelated".** I read "frames" as tiles to capture. Every map size now has about 1.8× more tiles: 800×400, 1600×800 and 2400×1200, up from 600×300, 1200×600 and 2000×1000. The chart keeps its pixel look when zoomed in, but each pixel is smaller.
- **World chart:**
  - Reuses the hand-drawn coastlines from the old Frontier world map, rasterised onto the tile grid.
  - Edges are roughened with noise so coasts don't look like polygons. Height comes from distance inland, the old mountain list (broken into ridges) and noise.
  - Bots take real nation names in the old list's order and start at their capitals; extra bots get invented names. The map is about 31% land: 69% lowland, 27% hills.
  - Determinism: the Miller projection uses log and tan, whose last digits can differ between browsers, so I replaced it with a 7th-order polynomial fit (within 0.002 of Miller from 62°S to 86°N). A test checks two builds of the same map are byte-identical.
- **Performance fix found while testing:** big open oceans made ship route searches allocate two ocean-sized arrays per search. Reusing buffers and caching routes cut the worst tick on the 2400×1200 World chart from 67–90 ms to 17 ms, with identical game results.
- **Pocket Cross categories:**
  - Every clue is now stored as "CATEGORY|text" and shown with a colored tag. The categories are General knowledge, Geography, Science & nature, History, Sport, Arts & entertainment, Food & drink and Wordplay.
  - I wrote about 570 category clues, many for new proper-noun answers (capitals, countries, rivers, planets, elements, composers, painters, gods, currencies, Greek letters and NATO words).
  - Each puzzle chooses clues to spread categories, and repeated answers prefer a clue not used yet.
- **Pocket Cross puzzle count: 165 new, 265 in all.**
  - Five generator runs with different seeds produced 460 draft grids.
  - Merging allowed each answer in at most 8 puzzles, which left 165. A cap of 9 would have given about 180, but with more repetition, and 165 is inside the requested 150–200.
  - The first 100 grids are unchanged, so saved solves still match. Their clues were re-picked for variety.
  - The daily rotation now cycles through 265, so the puzzle shown for a given date changed.
- **Mix:** 11 puzzles have 3 categories, 74 have 4, 105 have 5, 59 have 6 and 16 have 7. Wordplay is still the largest single category (about 43% of clues), because many short fill words (ERE, PLY, SAG) have no fair trivia clue.
- **No blockers.**

## v10: Tidemark build bar and troops/gold slider
- **Build bar:** buildings moved from the right-click menu to the bottom bar, which the user called the "main bar". There's one button each for town, harbor, fort, rail depot, rocket site, interceptor and warship, with live prices that grey out when you can't afford them.
  - Pick one, then click your land. A green or red preview follows the cursor and shows the range ring for forts, depots and interceptors, and the tooltip says why a spot won't work.
  - Shift places several; Esc or right-click cancels. A warship goes to your nearest harbor within 12 tiles of the click.
  - The right-click Build submenu is still there too.
- **Troops ⇄ Gold slider** ("change the rate of troop and gold production"): a per-nation focus from 0 to 100, in steps of 5.
  - Troop growth is multiplied by 0.25 + 1.5 × focus/100, and gold income by 0.25 + 1.5 × (1 − focus/100). At 50 both are unchanged, so the default game plays as before.
  - It's sent as a validated action (`focus`), so it works online. Keys [ and ] step it by 10. Each end shows the resulting rate per second.
- **Bot focus:** bots now lean by personality: raider 65, opportunist 55, turtle 50, mariner 45, builder 40.
- **Layout:** on screens narrower than 900 px, the stats bar now sits above the taller bottom bar.

## v11: Tidemark game speed and frame-rate cap
- **Speed:** 1×, 2× and 4× buttons under the minimap, also cycled with the F key. Single player only, since online games run on the server's clock, so the buttons are hidden there.
  - Each display frame now steps the simulation for at most about 30 ms instead of at most 8 ticks. A slow machine at 4× just runs a little slower instead of freezing the page; the backlog is capped at 8 ticks.
- **Frame-rate cap:** 30, 45 or 60 fps, defaulting to 45 as requested ("reduce fps to 30-45"), and remembered between visits.
  - The game loop skips display frames to hold the cap, using a schedule that averages exactly 45 on a 60 Hz screen rather than falling to 30. I checked this offline at 60, 120 and 144 Hz: 30.0, 45.0 and 60.0 fps every time.
  - Keyboard panning is now scaled by frame time, so it moves at the same speed at any cap.
- **Layout fix:** the stats bar is centred in the gap between the leaderboard and the minimap panel, and drops to the bottom below 1180 px wide. At 1024 px it had been running under the minimap panel.
- **Not measured:** live frame rate in the browser, because the preview pane stayed throttled to 1 fps in the background. The 1×/2×/4× tick ratio was confirmed there (5, 10 and 20 ticks per second under throttling).

## v12: Tidemark smoothness ("it glitches a lot")
I measured inside the page's real animation loop on the 2400×1200 World map: 70 bots, about 5 minutes in, 4× speed. Changes:
- **Even frame pacing.** The 45 fps cap from v11 can't be shown evenly on a 60 Hz screen: frames alternated 17 and 33 ms (measured p95 33.4 ms), which reads as judder. The new default, **Auto**, picks the highest evenly spaced rate from 30 to 45 for the screen (30 on 60 Hz, 40 on 120 Hz, 36 on 144 Hz, 45 on 90 Hz). It draws every refresh while you drag or zoom, and backs off by whole steps (down to about 20 fps) if frames keep overrunning their budget. Fixed 30/45/60 are still on the button.
- **Territory uploads in 64×64 blocks.** Changes used to go to the GPU as one rectangle around all changed tiles, which is most of the map once several fronts are active. Now only changed blocks are sent. The result was checked identical to a full redraw, with 0 differing pixels over 40 ticks of heavy fighting.
- **Ships and strike shells glide** between ticks instead of hopping 4 tiles ten times a second.
- **Crash guard.** A blast effect could get a negative radius and throw inside the game loop, which stopped the map drawing. Effect timing is now clamped, and the loop catches and logs any single bad frame.
- **Clock fix.** The tick accumulator ignores a clock that steps backwards, and the chosen game speed is remembered.
- **Environment finding:** this Mac was in **Low Power Mode on battery**. A plain CPU loop ran about 90× slower than normal (26.7 s instead of about 0.3 s) and timers fired about 10× late. That makes any game stutter, and it makes the two timer-based multiplayer tests (stage 5) time out. They fail the same way on the previous commit, so they don't indicate a regression. All other 39 tests pass.

## v13: Starforge replaces Crumb Clicker
- **What it is:** an original deep idle clicker. You click a dying star for stardust and grow into a galactic foundry. It's TypeScript + Vite like Tidemark: source in `starforge/`, built to `games/starforge/`. Game rules (`src/core`, `src/config`) are kept apart from the page (`src/ui`).
- **Built in the requested order:**
  1. **Clicking, generators, saving.** 15 generators, cost = base × 1.14^owned, buy 1/10/100/max, selling at 50%.
     - Fixed 0.1 s steps driven by wall-clock time, so background tabs stay exact.
     - Autosave every 30 s and on leaving; versioned migrations (v1→v3); export/import codes.
     - Offline earnings at 50% for up to 8 h.
  2. **Upgrades and feats.** 227 upgrades: 150 generator, 19 synergy, 22 global, 16 click, 10 catalog, 6 comet, 4 leech. 192 feats, +1% production each.
  3. **Comets.** Flare, windfall, surge and resonance. Buffs stack, and each extra buff adds a 10% combo.
  4. **Collapse and skills.** Cores = ⌊∛(all-time dust / 1e11)⌋ minus the cores already earned; each core gives +1% for good. A 24-node branching skill tree. A second layer, **supernova**, unlocks at 5,000 cores: singularities give ×1.5 each, plus six **laws** that change the rules of a run.
  5. **Minigames, challenges, hazards, polish.**
     - Minigames: an orbital garden (Nebula Pump), a resource market (Comet Net) and solar flares (Solar Lens).
     - 7 challenge runs.
     - Void leeches from 1e18 lifetime dust: they drain 4% each and pay back 125% when popped.
     - A stats page, tooltips with payback time, floating numbers and particles, and settings for sound, reduced motion, particles and number style.
- **Pacing (asked for: first prestige at about 4–6 h).** `npm run pacing` simulates a greedy player.
  - At 3 clicks/s catching 80% of comets: 1 core at 2.0 h, 5 cores at 4.4 h, and the sim's collapse rule (at least 10 cores) fires at 5.9 h.
  - A light player (1 click/s, 50% of comets) reaches 10 cores at 6.25 h.
  - Tuning: the core scale went from 1e12 to 1e11, and the supernova threshold from 2,000 to 5,000 cores. Details are in `starforge/BALANCE.md`.
- **Assumptions:**
  - I read "clicks scale with production" as 12 click upgrades that each add +1% of production per click, on top of 4 doublers.
  - I read "a second prestige layer that changes the rules" as supernova plus laws that you pick before the next run.
  - Crumb Clicker's old link now redirects to Starforge. Its old save stays in the browser, unused.
- **Fixes found while testing:**
  - The Corona Call flare cost more than the mana cap, so it could never be cast.
  - Numbers rounding across a unit showed "1000B" instead of "1.00T".
  - A generator tooltip opened by a click showed 0/s and never refreshed.
  - The clipboard error on export was unhandled.
  - The achievement timer lived at module level, so replays weren't deterministic; it's now in the save.
- **Performance note:** Low Power Mode is still on. One `vite build` took 15 minutes this time, against well under a second normally.

## v14: seven games rebuilt from your prompts
You asked me to find the closest existing game for each of seven prompts and replace it. Each old link now redirects to its replacement.

| Prompt | Replaced | Commit |
|---|---|---|
| Letterlock | Six Tries | 9a7f585 |
| Coil | Serpent | aa171eb |
| Stackyard | Stack Rush | 5678f91 |
| Prism Break | Brick Blitz | 12ec991 |
| Crosslet | Pocket Cross | 8975c11 |
| Longshot | Rare Finds | 918a29d |
| Voltline | Arena Rush | 32c64d0 |

**Assumptions by game:**
- **Letterlock:** the vault carries at most 5 letters into the next word. The word list is Webster's (public domain) plus regular inflections.
- **Coil:** I picked the star rules and the dash cost (see the in-game help); the prompt left both open.
- **Stackyard:** I chose the clear rules and how puzzles are generated (see the in-game help).
- **Prism Break:**
  - Anti-stall: after 5 paddle returns with no brick broken, the bounce gets a small random nudge.
  - Regrowing bricks stop healing once only regrowing bricks are left.
  - I widened a few walled levels (Prism Gate, Fortress, Emerald Cross, Mirror Hall) so a ball can always reach every brick.
  - Perks between worlds are my design.
- **Crosslet:**
  - 30 puzzles cycle from Mon 23 Nov 2026 (= #1), so puzzle difficulty matches the weekday only in the first cycle.
  - On 7 days the generator fell back to easier grids.
  - The clues were reused from Pocket Cross. Please review them in `tools/crosslet-clues-review.md`.
- **Longshot:**
  - A wager doubles the points only for an uncommon or rarer answer; otherwise it scores 0.
  - The streak bonus (×1.2) starts from the 3rd valid answer in a row.
  - "Report a missing answer" saves to this browser only, since there is no backend.
  - Element symbols are not accepted as answers.
  - Time-bounded lists run to 2024/2025. The "Utah Mammoth" entry is uncertain.
  - Rarity tiers are my estimates. Sources are named references that I did not check online.
- **Voltline (architecture):**
  - One shared simulation, `games/voltline/sim.js`, runs in both Node and the browser. It holds movement, maps, classes, weapons, modes, scoring, bots and lag compensation.
  - `net.js` holds the match room. `server.js` is a Node WebSocket server with no dependencies (handshake and framing written by hand) that runs the room at 60 ticks/s and sends snapshots at 30 Hz.
  - The page runs the same room in-process behind a loopback transport with a simulated ping (0–200 ms). The client's prediction, reconciliation, 100 ms interpolation and the server's lag compensation therefore run in every offline game, not only online.
  - three.js 0.187.0 is vendored (MIT). `tools/build-voltline.sh` bundles the client and three.js into `voltline.bundle.js` with rolldown (from Tidemark's dev tools). This was needed because browsers block ES module imports on `file://`, and the site promises it runs by double-clicking. Rebuild after editing `voltline.js`.
  - **Server checks:**
    - Inputs are spent from a budget of 1.1 per tick (a 10% allowance for clock drift); extra inputs queue (up to 12) or are dropped. Flooding cannot move a player faster.
    - Fire rate, damage and ability cooldowns are only applied by the server.
    - Lag-compensation rewind is clamped to 9 ticks (150 ms).
    - Frames larger than 64 KB, unmasked frames, or more than 240 messages a second close the connection.
  - **Movement numbers I chose:** jump 7.2 m/s, gravity 20 m/s² (1.3 m jump), slide entry 10 m/s, decaying 4 m/s², wall kick 6.5 m/s up plus 5 m/s out. Above 14 m/s in the air, speed drains at 3× the excess per second.
  - **Maps:** Kiln, Skyline, Reactor and Cliffside are variations of one three-lane plan: a high lane with stairs, an exposed middle with jump gaps, and a covered lane with a roof you reach by jump pad. All of them sit over a void. I renamed the first map from "Foundry" because Arena Rush had a map of that name.
  - **Control point:** a ring rotates between 3 spots every 60 s, and the first team to 100 seconds of control wins.
  - **Score bonuses:** kill 100, headshot +25, long shot (30 m or more) +50, airborne +40, streaks of 3/5/8 give +50/100/150.
  - **Balance** was tuned only in bot-vs-bot matches (kill/death ratios per class from 0.64 to 1.46 after tuning). It needs human play.
  - Touch devices get a "needs a keyboard and mouse" note; there are no touch controls.
- **Voltline bugs found while testing:**
  - Bots shuttled back and forth between two waypoints.
  - Bots got caught on stair sides.
  - The bases could see each other straight down the middle lane, so bots sniped from spawn. I added cover and a sight range per difficulty.
  - The Ghost class dominated, so I tuned the weapon numbers.
  - A joining player got one bot too many.
  - Switching maps in the page crashed on a disposal bug.

## v15
- Committed d3ab077: Voltline 5 s spawn protection, bigger Stackyard and Prism Break, Longshot solo-vs-rivals mode, easier Starforge recovery, Coil obstacles, power-ups, skins and boards.
- Pushed c6d8338 (Tidemark):
  - A ☰ Actions button and the E key replace the right-click wheel; right-click menus are blocked across the game.
  - New Market (+20% gold each) and Barracks (+15% troop growth each) buildings, up to 5 of each.
  - Era names exist in the sim (`cfg.era`), but there is no era picker or modern/future map style yet.
- Crosslet:
  - Puzzles #1–30 are unchanged; #31–80 are new.
  - Clues come from `tools/data/crosslet-trivia.js` (about 470 words with trivia in six categories). A word with trivia always uses it.
  - Each trivia clue carries a category tag (`p.cats`) that shows as a badge.
  - The generator gained a last-resort fill (any pattern, looser overlap) after the first two runs failed on late puzzles, where the 14-day wrap-around ban is tight.
  - Result: on average 5.1 trivia clues per new puzzle; 39 of 50 have 4+ trivia clues across 3+ categories.
  - The new clues are listed for review in `tools/crosslet-clues-review.md`.
