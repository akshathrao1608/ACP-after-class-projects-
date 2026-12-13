# Arcade Shelf

A collection of nine browser games built with plain HTML, CSS and JavaScript. There's no install, server, build step or internet connection needed.

## How to run

Open `index.html` in any modern browser (Chrome, Edge, Firefox or Safari) by double-clicking it. The home page links to every game, and each game page has a "Back to home" link.

Progress, best scores and stats are saved in your browser's `localStorage`.

## Games

| Game | Genre | Core loop | Win / lose |
|---|---|---|---|
| **Crumb Clicker** | Idle clicker | Click the biscuit, buy 9 kinds of helpers (prices rise 15% per purchase) and 40+ upgrades, and catch golden crumbs for bonuses | Endless; aim for a bigger crumbs-per-second rate |
| **Frontier** | Territory conquest | Spread from a capital, send a chosen share of your troops into unclaimed or rival land, and fight 3–7 computer rivals | Win at 70% of the continent or by eliminating every rival; lose when your territory hits 0 |
| **Chess** | Board game | Full rules (check, mate, stalemate, castling, en passant, promotion, 50-move rule, threefold repetition, insufficient material), move list, undo and board flip | Easy, Medium or Hard computer, or two players on one device |
| **Six Tries** | Word puzzle | Guess a 5-letter word in 6 tries, with colour feedback for right spot, wrong spot and not in the word | A daily word plus unlimited practice, with streak stats |
| **Stack Rush** | Falling-block puzzle | 7-bag pieces, hold, 5-piece next queue, ghost piece, wall kicks, T-spins, combos and back-to-back bonuses | Marathon (survive, gets faster every 10 lines), Sprint (40 lines, timed), Blitz (2-minute score attack) |
| **Arena Rush** | First-person shooter | WASD, mouse aim, sprint, jump, reload, crosshair, health and ammo HUD, minimap, kill feed, and bots that hunt you | Reach 8 kills per round; best of 3 rounds; dying or running out the 2-minute clock loses the round |
| **Rare Finds** | Trivia | 7 prompts per round, one answer each, 30-second timer; rarer correct answers score 10/40/70/100 points | Daily round or random round; highest score |
| **Brick Blitz** | Brick breaker | Paddle and ball, silver (2-hit) and gold (unbreakable) bricks, power-ups (wide paddle, multi-ball, slow ball, extra life) | Clear 5 levels with 3 lives |
| **Serpent** | Snake | Steer, eat apples, grow and speed up; golden apples are worth extra; walls can be solid or wrap around | Game over when you hit a wall or your own tail |

## Project layout

```
game-arcade/
├── index.html              Home page (game cards)
├── css/site.css            Shared layout, header/nav, cards, buttons, overlays
├── assets/thumbs/*.svg     Card thumbnails (hand-made SVG)
└── games/<game>/
    ├── index.html          Game page (shared header + back link)
    ├── <game>.css          Game-specific styles
    ├── <game>.js           Game logic
    └── extra data files    chess/engine.js, sixtries/words.js, rarefinds/questions.js
```

Every game is a single classic `<script>` with no modules or libraries. That's what lets the site run straight from `file://`.

## Notes and simplifications

These are the things I had to simplify or assume, for your review:

- **Original games, not copies.** Each game is modelled on the genre and mechanics you asked for (idle clicker, territory conquest, chess, five-letter word puzzle, modern block stacker, browser FPS, rarity trivia), but with its own name, art and text. They don't reuse any other game's name, characters, artwork or exact look.
- **Arena Rush** is a raycaster (2.5D, like early 90s shooters), not a full 3D engine. You can't look up or down, so headshots only happen when you jump and your aim lines up with a bot's head. There's one weapon and the opponents are bots; there's no multiplayer.
- **Frontier** has no boats or naval invasions, so play happens on the largest landmass. The bots' AI is simple and opportunistic. There's also no alliance or diplomacy system.
- **Rare Finds**: how rare each answer is comes from my own hand-made tiers, not real player data. Answers that aren't in the bank (about 20 prompts, roughly 1,100 answers) count as wrong even if they're correct. Small typos are accepted.
- **Six Tries**: guesses are checked against a bundled list of about 770 common words, so some real words are rejected. The daily word follows a fixed shuffled order starting from 1 Jan 2026.
- **Chess**: the computer searches 1–3 moves ahead with a simple evaluation (Hard adds a capture search). It's fine for casual play but not strong. Moves are click-to-move only (no drag and drop), and there's no clock.
- **Stack Rush**: there's no garbage, multiplayer, or key rebinding. The timing settings (130 ms auto-repeat delay, 20 ms repeat rate) are fixed.
- **Crumb Clicker**: you can't sell buildings and there's no prestige/reset bonus. Offline earnings run at 50% speed, capped at 8 hours.
- There's no sound in any of the games.
