# Glowfall art direction: "Unhinged"

A loud, family-friendly Japanese-arcade look for Glowfall. It is selectable with `?style=unhinged` (prototype on the
`proto/unhinged` branch) and sits next to the original quiet-neon look. Gameplay, physics and one-button input stay
exactly as they are; only rendering changes.

| Gameplay (act 1: Sunny Sky) | Overtime (act 2: Big Critter) | Title |
|---|---|---|
| ![gameplay](media/art/unhinged-gameplay.png) | ![overtime](media/art/unhinged-overtime.png) | ![title](media/art/unhinged-title.png) |

## Pillars

1. **The background is the show.** Each act gets an absurd, busy, animated scene that watches and reacts to the shot.
2. **Readable first.** The pegs and the ball always sit on a calmer layer than the scene. Lit, unlit and orange pegs
   can be told apart in a glance.
3. **Everything has a face.** Pegs, the launcher, the catcher, the crowd and the sun all have faces and react.
4. **Shout, then get out of the way.** Comic stamps are big and brief, and they never sit on the ball for long.
5. **Original.** No Nintendo or WarioWare characters, names, fonts or assets. Every character and line is ours.

## Ink and palette

- Ink: `#2b1533` (dark plum, never pure black), shared with Coin Quake's `toon.ts`. Outlines are about 12% of the
  peg radius; bricks, ball, HUD tags and stamps use the same ink.
- Background hues: pink `#e86aa0`, gold `#f2c94c`, violet `#7a4cc2`, mint `#5fe0b4`, plus cream `#fff1d6`.
- Peg hues stay the game's own and are kept out of big background areas: blue `#24a8f0`, orange `#ff7a1f`,
  purple, green, steel.

## Backgrounds (one per act)

All of them are drawn in one fragment shader on one full-field quad: a single draw call, with no textures and no
per-frame canvas redraw. Parallax comes from layers scrolling at different speeds and shifting with the ball.

| Act | Scene | How it reacts |
|---|---|---|
| 1 | **Sunny Sky.** A sun with a face, swirling pink and gold rays, polka dots, clouds with eyes, rolling checkered hills. | Its eyes follow the ball (or the aim point), and it blinks. The mouth goes from a smile to a scream as the hit count rises. It swells on each hit. The rays spin faster with the multiplier. |
| 2 | **Big Critter.** A giant mint face with antennae, over scrolling diagonal stripes. | Its eyes track the ball. Its brows and toothy mouth widen with the streak. In Overtime: an enormous mouth, a sweat drop, eyes jittering. |
| 3 | Sunny Sky at dusk (magenta and violet). Production: its own scene, such as a scrolling pattern city. | As act 1. |
| 4 | Big Critter in orange. Production: its own scene, such as a parade of creatures. | As act 2. |
| Title | A checkered spiral that pulls inwards. | Constant motion. Dims less than gameplay. |

**Overtime** overlays flickering speed lines, a crowd of round critters bouncing behind the buckets, and the whole scene
shakes.

### Readability layer

- Saturation is lowered across the scene. During play a band of ink at about 35% sits behind the peg rows, with a
  vignette and dark side walls.
- The scene keeps big blue and orange areas away from the field, so they never compete with the pegs.
- A face's dark features must not sit behind the peg rows at full contrast (a known issue in the act 1 mockup; see
  Risks).

### Budget at 1050×1680

- One quad for the background, with about 6 small loops per pixel.
- Target: at most 1.5 ms of GPU time on the RTX 3060 and 3 ms on the Mac's integrated GPU.
- If it goes over, render the backdrop at half resolution and upscale it; the soft shapes hide that.

## Foreground

- **Pegs:** one instanced shader pass with flat colour, a thick ink outline and a face.
  - *Unlit:* calm dot eyes and a smile, with an occasional blink.
  - *Lit:* the body turns cream with a coloured ring, wide eyes and a big red mouth that wobbles (screaming).
  - *Orange:* angry brows, a cream sticker edge and a thicker outline, so oranges are always the targets.
  - *Steel:* an unbothered flat face.
  - *Pop:* a squash-and-stretch "boing" when hit, then a burst when cleared.
- **Ball:** cream with an ink outline. Its trail is cream, and pink in Overtime.
- **Launcher:** a yellow cannon critter whose snout is the barrel. Production adds a recoil gag on fire and a wince
  when the ball drains.
- **Catcher:** a grinning mint bowl that waddles. Production adds a gulp when it catches and a sad face when it misses.
- **Stamps:** tilted, outlined comic words with a katakana tag:
  - NICE!!, WILD!!, BONKERS!! and UNREAL!!! at 5, 10, 15 and 20 hits;
  - OVERTIME!!! with ラストチャンス!;
  - CLEAR!!.
  - Production: smaller, and placed on the side away from the ball.
- **Overtime cut-in:** a slanted striped band with an original shouting face ("LAST CALL! みんな、いくぞー!").
- **HUD:** heavy outlined numbers that wobble on change, yellow tag labels and slanted meter cells.
- **Title:** a stacked, tilted GLOW / FALL logo, the flavour tag ピカピカ・ドーン!, and a pulsing start plate.

## Sound stingers (production)

These are synthesised in `sound.ts` like the rest of the game's audio, with no samples:

- a "boing" pitch-bend on peg hits;
- a rising kazoo-like squeal for each stamp tier;
- a gong and a crowd "oooh" (filtered noise) for Overtime;
- a slide-whistle drop for a drained ball;
- a cheer for a catch.

## Motion

- Stamps spring in with overshoot and stay about 1 s.
- Transitions between levels are a 0.4 s iris wipe or a sliding striped wipe.
- A reduced-motion option (and `prefers-reduced-motion`) stops the shake, the spinning rays and the HUD wobble.
