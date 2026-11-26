# Glowfall: game design

A one-button peg-clearing arcade game for the Vermilion cabinet's portrait monitor (1050×1680). It plays like Peggle: shoot a ball into a field of glowing pegs, light them up, clear the orange targets. The names, art and sound are original; nothing is copied from Peggle.

Working name: **Glowfall** (repo `jamiely/glowfall`, folder `/Users/jamiely/code/glowfall`). The other cabinet games share its stack: Vite, TypeScript, Three.js and Electron.

## Controls

The cabinet has two buttons, mapped through JoyToKey:

| Button | Key | Action |
| --- | --- | --- |
| Main | Space | Fire, start a game, skip a banner |
| Credit | C | Add credits; hold 1.5 s to exit (JoyToKey and AHK) |

Mouse click and touch fire too, for the browser build. `F11` toggles fullscreen; `--fullscreen` starts fullscreen; `Escape` quits.

## Core loop

1. **Aim.** The launcher at the top swings like a pendulum, from 80° left to 80° right of straight down, in about 2.4 s per sweep. It eases at both ends, so the extreme angles are easy to hit. A dotted guide shows the path up to the first peg it would hit; the guide shrinks with each level.
2. **Fire.** Press Space and a volley of three balls leaves at the shown angle and ±7° at a fixed speed, costing one stock ball. **V** toggles the saved `glowfall-volley` preference (default on); single mode launches one ball. Changes during flight affect the next launch. There is no power to charge, so one press is one decision: *when*.
3. **Bounce.** The ball falls through the pegs. Each peg it touches lights up and scores. The button does nothing while the ball is in play; holding it shows a ×2 fast-forward on long rattles.
4. **Clear.** When all balls leave the bottom, every lit peg pops in sequence, a tally rolls up, and the launcher swings again.
5. A moving **catcher** slides along the bottom. A ball that lands in it is a free ball.
6. You win the level by clearing every orange peg. You lose the run when you run out of balls with orange pegs left.

The reasons for pendulum aim over hold-to-charge:

- Peggle's skill is choosing the angle; power barely matters. A sweeping aim keeps that skill.
- Pressing on time is the same skill as Tower Stacker's, so cabinet players already know it.
- Hold-to-charge would need a second axis, the angle, which one button cannot give.

## Ball types

A loaded ball and a next-ball bubble sit by the launcher; while aiming the HUD says `NEXT · NAME`. First Light always uses comets. From level 2, the run RNG draws comet at 40%, and each special at 12%. Queue values are plain data, replaced rather than mutated, so forecast clones keep the same shot. All three volley balls share the loaded type.

| Type | Behaviour | Candy / trail |
| --- | --- | --- |
| Comet | Original radius and speed | Cream star / cream-gold |
| Jawbreaker | 1.5× radius; plows through non-steel pegs retaining 85% of normal momentum | Layered rings / mint-cyan |
| Bouncy | 0.95 restitution on pegs and walls | Glossy striped pink gumball / pink |
| Sprinkle | 0.6× radius, 1.25× fire speed | White with dots / white-cyan-gold |
| Taffy | Holds each new peg for 0.15 seconds using the gum mechanism | Twisted lilac stripes / lilac-pink |
| Splitter | First peg hit bursts into three 0.7× plain comets in a fan | Segmented candy / orange-gold-mint |

Every type has a launch sound variant; splitter also pops on splitting. Specials stamp their names on firing, except `SPLIT!` on the burst. No additional shake or flash is introduced in calm mode. Big-ball keeps the maximum of the type's radius and twice base radius. Fireball, magnet and gum still apply; multiball copies inherit their type and power flags. Gum power's 0.25-second hold takes precedence over taffy's 0.15 seconds.

## Pegs

| Peg | Look | Points | Rule |
| --- | --- | --- | --- |
| Blue | cyan round | 10 | Filler. |
| Orange | amber round | 100 | Targets: about 25 per level. Clearing all wins the level. |
| Purple | violet, pulsing | 500 | One per shot. It moves to a random blue peg after each shot. |
| Green | lime, sparkling | 10 | Fires the level's power once. A level has two. |
| Brick | capsule of any colour above | same | Same rules as its colour. Bricks curve into rails and arcs. |
| Steel | grey, never lights | — | A bumper with extra bounce. It shapes the level and never clears. |

Powers, one per level:

- **Multiball:** a second ball splits off the hit peg.
- **Big ball:** the ball doubles in size for the rest of the shot.
- **Guide:** the next three shots show the full path, with the first two bounces.
- **Shockwave:** lights every peg within a radius.

- **Hot Cinnamon (fireball):** passes through non-steel pegs and bricks, lighting them, for the rest of the shot. Steel still bounces.
- **Sugar Magnet:** gently pulls every ball toward the nearest unlit orange for this shot; stall recovery still applies.
- **Sticky Gum:** each new peg holds the ball for 0.25 s, then releases its bounce. Holds pause the stall clocks.
- **Big Mouth:** doubles the catcher width for this shot and the next three (refreshes, does not stack).

Each power has one clear effect and needs no extra input.

**Stuck balls.** A ball resting on pegs for 1.5 s makes the lit pegs it touches pop early, as Peggle does. After 3 s it drops straight down.

## Scoring

- **Shot score** = sum of the lit pegs' points × the multiplier.
- **Multiplier**, set by the orange pegs cleared so far: ×1, then ×2 after 10, ×3 after 15, ×5 after 19 and ×10 after 22.
- **Style bonuses**, shown as floating labels:
  - long shot (a peg hit after a fall of over half the field): +2,500;
  - eight or more pegs in one shot: +1,000 per peg over seven;
  - catcher catch: +1,000 per catch, but at most one free stock ball per shot (also for power multiball).
- **Free ball** after a shot that scores 25,000 or more, at most once per shot.
- **FREE BALL!** refund: a shot that touches nothing (no peg, brick or steel) gets its ball back, unless it was caught or in Overtime.
- **Last orange:** time slows to 20% and the camera zooms in until the ball hits it. Then **Overtime** starts: five buckets open at the bottom, worth 10k, 25k, 100k, 25k and 10k, and the ball falls into one.
- **Level clear:** each unused ball pays 10,000.

## Levels and progression

- **One credit = one run.** A volley run starts with 7 stock balls and adds 1 stock ball on level clear; a single run retains 10 starting balls and +4 per clear. The economy is latched at run start, so switching firing mode mid-run does not change its stock/reward schedule. Stock carries over, and catches and 25K shots add more. Every Overtime landing still pays, even within a volley.
- **Pre-ball-types balance probe:** the same carry-over sampled-angle bot (seeds 42/137) lost on level 8/8 in single mode. Untuned volley (10/+4) reached level 12 with 51/43 balls. A 7/+0 probe lost on level 10/5 but made level clears feel unrewarded. Of the rewarded variants, 7/+1 cleared level 12 with 12 balls for seed 42 and lost on level 7 for seed 137; 7/+2 cleared level 12 with 24/16 balls. Choose 7/+1 as the closer option to single-mode depth while keeping a clear reward. Seed 42 still carries through the full authored run: this remains an economy risk, not proof of matching depth for both seeds. All 12 independent levels clear from 7 stock for seeds 42, 137 and 2026. With seeded candy types, the carry-over probe now clears all twelve with 10/12 stock left for seeds 42/137 respectively. The specials therefore make this bot's full-run economy more generous. This is bot calibration, not human playtesting.
- **Twelve hand-made levels**, in four acts of three. Each act adds one idea:
  - Act 1: still rows and rings, with the full guide.
  - Act 2: bricks and steel bumpers, with a shorter guide.
  - Act 3: rotating rings and pegs on sliding rails.
  - Act 4: mixes of all of these, with the shortest guide, a faster swing and a faster catcher.
- **First Light** is a gentle introduction: 23 widely spaced pegs, eight orange targets in the top two rows, a blue V funnel opening toward the catcher's sweep, and a nine-unit guide (later Act 1 levels use six). Its multiplier thresholds scale with its orange total, and its HUD meter has eight segments. Other levels retain 25 oranges.
- **Afterglow** keeps its lower rows as blue supports; orange candidates are limited to the upper 43 pegs to avoid a difficulty spike from isolated bottom targets. Seeded bot averages across Act 1 are 3.33 → 8.00 → 8.00 shots; later levels introduce mechanics rather than a strictly monotone shot count.
- Orange pegs are chosen at random from each level's marked spots, with a seed, so replays vary.
- After level 12 the order repeats from level 4, with a faster swing and catcher. The run ends when the player runs out of balls.
- **High scores:** the top 10 are kept in localStorage. A new entry takes three initials, entered with one button: each letter cycles A–Z; tap to advance, hold 0.35 s to lock the letter. The hold is timed from the first keydown to keyup, and auto-repeated keydowns are ignored, so it still works when a joystick is mapped to keypresses (JoyToKey). Arrow keys also step letters, if mapped. After 10 s idle the remaining letters lock as they are (default "AAA").
- Levels are JSON (peg list, shapes, motion), so they can be added without code changes. A debug editor, if wanted, comes later.

## Portrait layout (1050×1680)

```
┌──────────────────────────────┐
│ SCORE 0123450      HI 0987650│  top band ~8%: score, hi-score
│ LEVEL 3·2   ×3   BALLS ●●●●●○│  level, multiplier, ball tubes
├──────────────────────────────┤
│              ╲│╱             │  launcher, swinging ±80°
│              ·               │  aim guide (dotted)
│      ·  ○ ○ ○ ○ ○ ○  ·       │
│    ○ ○ ●   ○   ● ○ ○         │  ○ blue   ● orange
│  ○   ○  ◆  ○  ○   ○  ○       │  ◆ purple  ✚ green
│   ○ ○ ○ ○ ✚ ○ ○ ○ ○          │  play field ~80%:
│ ═══════         ═══════      │  ═ bricks (rails, arcs)
│   ○ ● ○ ○ ○ ○ ○ ● ○ ○        │  steel bumpers along walls
│  ◯    ○  ○ ● ○  ○    ◯       │
│     ○ ○ ○ ○ ○ ○ ○ ○          │
│        ●     ●   ○           │
│  ○ ○ ○ ○ ○ ○ ○ ○ ○ ○         │
│                              │
│        ╰═══CATCHER═══╯ →     │  moving catcher
├──────────────────────────────┤
│  ORANGE ▮▮▮▮▮▮▮▯▯▯▯ 18/25    │  bottom band ~10%: orange
│  PRESS ● TO FIRE     CREDITS 3│  meter, prompt, credits
└──────────────────────────────┘
```

- The field is a 10:13 rectangle filling the full width. The tall shape gives long, satisfying falls; that is the main gain from portrait.
- In landscape (desktop, browser), the field is centred, with score and meter panels on both sides. The game logic does not change.

## Juice and feedback

- Lit pegs glow and bloom (Three.js `UnrealBloomPass`, as in Neon Reef). Each hit flashes, squashes the peg and throws a small spark burst.
- Hit pitch rises one note of a pentatonic scale per peg in a shot, so long shots climb into an arpeggio. Scores float up from each peg.
- The ball leaves a fading trail. The trail turns gold once the multiplier reaches ×5.
- Clearing pops the lit pegs in hit order, about 40 ms apart, each with a click and a score pop.
- Big moments shake the screen slightly: level clear, Overtime, free ball. Purple and green hits get their own bursts and stingers.
- **Last orange:** slow motion, a zoom and a drum roll. In Overtime, the buckets light, and the level clear is a fireworks burst with the score rolling up.
- When the multiplier changes, the multiplier digit pulses and the orange meter flashes.

## Sound

All sound is synthesized with Web Audio, like Neon Reef's `SoundEngine`, so there are no sample assets or licences to track.

- Peg hits are bell-like FM blips on a rising pentatonic scale, reset each shot. Steel bumpers give a metallic clank, and purple and green pegs get chord stingers.
- The launcher ticks softly at each end of its sweep, which helps players time their shots by ear.
- Short sounds play for firing, the catcher, a free ball (a coin-up jingle) and the tally roll.
- Music is a calm loop during play. It rises a layer at ×5 and ×10, and Overtime has a big finale.
- A mute flag is remembered. Audio starts on the first input; the Electron build may autoplay.

## Attract mode and credits

- **Attract mode** starts after 30 s idle on the title or game-over screen. It cycles:
  - the title;
  - a demo game, played by a bot that fires at seeded "good" angles;
  - the high-score table;
  - "HOW TO PLAY" (*press when the arrow points where you want*).
  
  The prompt reads **INSERT CREDIT** when credits are 0, otherwise **PRESS ● TO START**. Any input leaves attract mode.
- **Free play is the default:** the prompt reads **PRESS ● TO START**, and C does nothing beyond its JoyToKey hold-to-exit.
- **Credit mode** (`?credits=1` in the browser, `--credits` in Electron): each press of C adds 1 credit, holding it adds only one, and starting a run costs 1 credit.
- **Continue:** when a run ends, a 10 s countdown appears. A press (plus a credit in credit mode) gives 5 more balls and restarts the same level from a full field. In credit mode the score carries over; in free play the finished score goes to the high-score table first, and the continued run restarts its score at 0, so the table stays fair.
- Credits and high scores persist across restarts (localStorage).
