# Glowfall

A one-button, Cosmic Candy Galaxy peg-clearing arcade game. Time the swinging gumball launcher, scream at every orange bonbon, and catch a free comet on the way down. Original procedural visuals, a bundled OFL display font (Dela Gothic One) and synthesized sound; no other external assets. See [docs/ART_DIRECTION.md](docs/ART_DIRECTION.md) for the look.

| Portrait · 1050 × 1680 | Landscape · 1680 × 1050 |
| --- | --- |
| <img src="docs/media/portrait.png" width="315" alt="Portrait mid-shot: candy pegs with faces over a gummy moon, score above and orange meter below"> | <img src="docs/media/landscape.png" width="600" alt="Landscape mid-shot: centred candy field with score and target panels at the sides"> |

## Run

Node 24 or newer, npm, and a WebGL2-capable browser:

```sh
npm install
npm run dev          # http://127.0.0.1:5173
npm run build        # dist/index.html: one self-contained, offline HTML file
open dist/index.html
```

The root `index.html` is the Vite source entry, not the standalone build. `?seed=42` makes colour selection reproducible. `?debug=1` shows the seed and exposes `window.glowfall` for inspection (`?test` exposes the same handle without the readout).

## Play

- **Space**, click, or touch: start from the title (or attract), fire during aim, advance a level-clear banner, or accept a continue.
- The launcher swings ±80° from straight down, easing at each end. Press when it points where you want. No charging or steering.
- **Hold Space** during flight for ×2 fast-forward. Auto-repeated keydowns never fire another ball.
- **C:** adds one credit per press in credit mode; ignored in free play. Held/repeated inputs, including JoyToKey repeats without the browser repeat flag, never add extra credits. A JoyToKey hold-to-exit mapping belongs outside the game.
- **F11:** toggle fullscreen. Desktop **`--fullscreen`** starts fullscreen; desktop **Escape** quits. In the browser, Escape leaves browser fullscreen.
- **V:** toggle the remembered firing mode (`glowfall-rapid`, default on): **RAPID** fires one ball per press, even during flight, with a 0.4-second game-time cooldown and at most three live launches. A launch includes its multiball/splitter children. Blocked presses are ignored. **ONE BY ONE** waits until the current shot finishes. Each launch costs one stock ball.
- **R:** calm motion: no shake, zoom punches, spinning, wobble or jitter. It follows the system's reduce-motion setting until toggled, then the choice is remembered; the HUD shows `R · WILD` or `R · CALM`.
- **M** or **SOUND ON/OFF:** mute is remembered. Audio unlocks on the first input. Synthesized music adds layers at ×5 and ×10; the last orange gets a drum roll and Overtime a finale.

Both modes start with 10 stock balls. Blue pegs pay 10, orange 100, purple 500. The purple relocates each shot. Orange tiers increase the multiplier at 10/15/19/22 to ×2/×3/×5/×10. Each launch owns its hits, score, refunds and bonuses. Its lit pegs start popping in hit order when its last child exits, without removing pegs owned by still-flying launches. The live score includes all open launches. Long falls, peg streaks and catches award style bonuses. A 25,000-point shot awards one free ball; the catcher refunds at most one stock ball per shot (each catch still scores 1,000). Catch rewards appear directly above the actual catch, with separate score and stock labels; simultaneous catches combine their points and show only the stock actually refunded. Empty-shot and score-threshold refund bursts appear at the launcher.

Two green pegs activate the level's power: multiball, big ball, a three-shot extended guide, shockwave, Hot Cinnamon (piercing fireball), Sugar Magnet (orange attraction), Sticky Gum (quarter-second peg holds), or Big Mouth (double-width catcher for this shot and the next three). On the last orange approach, time slows to 20%; lighting it opens five Overtime buckets (10k / 25k / 100k / 25k / 10k). Clearing a level pays 10,000 per unused ball **without consuming those balls**, then adds 4 in either mode. Overtime locks new launches; every ball already flying still pays its bucket.

### Ball types

The launcher shows its loaded candy and a next-ball bubble; the aiming subtitle names the next ball. First Light uses only comets. From level 2, the run seed draws 40% comets and 12% each of five specials; each launch consumes its loaded type and immediately advances the seeded queue.

- **Comet:** the original cream-and-gold ball.
- **Jawbreaker:** layered rings, 1.5× radius, plows through candy retaining 85% of normal momentum.
- **Bouncy:** glossy striped pink gumball, 0.95 peg/wall bounce.
- **Sprinkle:** dotted white candy, 0.6× radius and 1.25× launch speed.
- **Taffy:** twisted lilac stripes, holds each new peg for 0.15 seconds.
- **Splitter:** segmented candy; its first hit makes three 0.7× plain comets in a fan.

Each has a distinct trail and launch sound; specials get comic stamps (splitter at the split). Powers still apply, multiball inherits the type, and big-ball keeps at least twice the base radius. Calm mode adds no new shake or flash.

### Cabinet modes and scores

Free play is the default. Add `?credits=1` in the browser or launch Electron with `--credits` to require credits. **C** adds a credit, each start/continue costs one, and zero credits shows **INSERT CREDIT**. Credits persist on this browser/cabinet.

After 30 seconds idle on title or game-over, attract cycles title → a seeded bot playing the real game → the high-score table → HOW TO PLAY. Any input returns to title; **Space/click/touch starts immediately** (if a credit is available). Demo scores are never saved.

The top ten scores persist locally. Qualifying runs enter three initials: **tap Space/click/touch to advance A–Z; hold for 0.6 seconds to lock**, with a visible hold-progress bar. Each hold locks only one letter until release. Arrow keys also step the current letter (up/right forward, down/left backward). After ten seconds idle, the remaining letters save as shown.

A run ending opens a **ten-second continue** offer for five balls on the same field. In credit mode a continue keeps the score; the score is submitted only when the offer expires. In free play the finished score is banked first (including initials if it qualifies), then the ten-second offer starts; accepting resets the continued score to zero. This keeps free-play high scores fair.

## Test

```sh
npm run typecheck
npm test
npm run build
```

Vitest runs in Node: maximum-speed peg-row collision, capsule/kinematic response, stuck-ball recovery, scoring/multiplier/free-ball/win/loss rules, powers, the arcade state machines (initials, credits, continues, scores), and validators for all twelve levels, with moving pegs sampled over a minute. The integrated seeded soaks fire **200 single shots and 40 overlapping rapid-fire rounds** (including all eight powers); every ball must leave or be caught within 20 seconds of simulation time. A sampled-angle bot must clear each of the twelve levels from the default ten-ball stock plus earned rewards, for three seeds. That is per level, not proof that a full run's ball economy is balanced. No wall-clock timers or rendering are needed by these tests.

After building, run `node scripts/catch-feedback-smoke.mjs` with Playwright Chromium installed to verify real catch collision, paired child payouts, and portrait/mobile reduced-motion feedback.

To regenerate the two mid-shot documentation images against a running dev server:

```sh
npx playwright install --only-shell chromium
npm run dev -- --port 5188 --strictPort
# In another terminal:
node scripts/capture.mjs
```

`GLOWFALL_URL` can select a different dev/preview URL. Capture asserts a live ball, correct orientation, non-overlapping portrait bands, and no renderer errors.

## Desktop (Electron)

The desktop wrapper is copied and adapted from [Neon Reef](../vicky/README.md): private `glowfall://app` protocol, sandboxed renderer with no Node integration, no remote navigation, maximized display-aware window, F11 toggle and Escape exit.

```sh
npm run electron:start      # build and launch
npm run electron:dev        # Vite hot reload inside Electron on port 5174
npm run electron:smoke      # real window, WebGL, Space start/fire, peg hit, audio unlock,
                           # shot resolution and tall-window portrait HUD
npm run build:electron:win  # Windows x64 portable + NSIS installer
```

Smoke screenshots are saved as `dist_electron/electron-smoke.png` and `dist_electron/electron-smoke-portrait.png`. Normal desktop launches maximize; append `--fullscreen` to the executable for fullscreen on launch.

Artifacts have distinct names: `Glowfall-0.1.0-win-x64-portable.exe` and `Glowfall-0.1.0-win-x64-setup.exe`. `.github/workflows/release-electron.yml` typechecks, tests, smoke-tests and builds on Windows for pushes/PRs; main refreshes a rolling **latest** prerelease, and `v*` tags publish versioned releases. Windows packaging is configured in that workflow; it has not been run locally on macOS.

The dependency versions follow Neon Reef. `npm audit` currently reports six moderate transitive build-tool findings under electron-builder/minimatch; fixing them requires a separate dependency review rather than an automatic breaking downgrade.

## Code map

- `src/config.ts`, `src/rng.ts`: tunables and Neon Reef's mulberry32 seeded PRNG.
- `src/sim/physics.ts`: custom 2D circles/capsules, walls, steel, kinematic velocities, catcher and exits. Fixed 1/240 s step; adaptive microsteps bound relative travel to half the smallest collider radius. No ball/ball contacts. Lit supports pop after 1.5 s near rest; after 3 s the ball ignores pegs and drops.
- `src/rules/game.ts`: pure rules/state machine. Receives simulation time and RNG, never imports Three.js or reads wall-clock time.
- `src/game.ts`: platform-independent coordinator; applies physical hits and powers, resolves shots, and emits presentation cues.
- `src/rules/arcade.ts`: pure initials, credit, continue, top-ten and attract state machines; `src/attract.ts` drives a seeded demo through the real core.
- `src/levels/*.json`, `src/levels/index.ts`: twelve authored layouts in four acts (rows and rings; bricks and steel; rotating rings and sliding rails; mixes), `updateLevelMotion` for moving pegs; after level 12 a run continues from level 4. Also orange candidate IDs, seeded colours, and bounds/overlap validation. IDs expand in row → ring → brick → steel order; `orangeSpots` explicitly marks eligible IDs.
- `src/render/stage.ts`: orthographic Three.js stage: one instanced pass for every candy and comet, predictive guide, sprinkle tail, speed lines, trauma shake, zoom punches, launch and clear celebrations, Overtime buckets. Rendering never changes game state.
- `src/render/theme.ts`: every Cosmic Candy colour and the clear choir in one object. `backdrop.ts`: the four act scenes and the title in one fullscreen shader (one draw call). `pegs.ts`: candy shapes and faces. `characters.ts`: launcher and catcher critters. `shouts.ts`: comic stamps, Overtime cut-in, clear tally, level wipe. `motion.ts`: calm motion (R; follows `prefers-reduced-motion`).
- `src/render/juice/`: `ParticlePool` and `PopupPool`, copied from Coin Quake and adapted.
- `src/fonts/`: Dela Gothic One, subset by `scripts/subset-font.py` to the characters the game uses, with its OFL licence.
- `src/ui/hud.ts`, `src/style.css`: portrait top/bottom bands; centred landscape field with side panels.
- `src/audio/sound.ts`: Web Audio synthesis: FM peg bells, steel clanks, power stingers, sweep ticks, catcher/free-ball/tally sounds and a layered lookahead music sequencer.
- `src/app.ts`, `src/main.ts`: fixed-step accumulator, one-button input (ignored for 1.5 s after a level clear so the celebration plays), fast-forward, the calm-motion key, layout and browser bootstrap. Hidden tabs pause rather than accumulate simulation debt.
- `electron/`, `scripts/`, `.github/workflows/`: offline desktop shell, smoke/dev/capture tooling and Windows releases.

See [GAME_DESIGN.md](GAME_DESIGN.md) for the full design. Bounce/gravity, green locations, guide lengths, ball economy and Overtime rewards are initial tuning values, not cabinet playtest results.
