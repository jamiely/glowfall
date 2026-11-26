# Glowfall art direction: Cosmic Candy Galaxy

Glowfall is a loud, family-friendly Japanese-arcade cartoon set in a candy galaxy. It replaces the original quiet-neon look
entirely; there is no style switch. Gameplay, physics and one-button input are unchanged; everything here is rendering.

| Act 1 · Gummy Moon | Act 2 · Soda Nebula | Act 3 · Donut Ring World | Act 4 · Sugar Sun |
|---|---|---|---|
| ![act 1](media/art/act1-gummy-moon.png) | ![act 2](media/art/act2-soda-nebula.png) | ![act 3](media/art/act3-donut-ring.png) | ![act 4](media/art/act4-sugar-sun.png) |

| Title | Launch | Overtime | Level clear | Level clear, calm motion |
|---|---|---|---|---|
| ![title](media/art/title.png) | ![launch](media/art/launch.png) | ![overtime](media/art/overtime.png) | ![clear](media/art/level-clear.png) | ![clear calm](media/art/level-clear-calm.png) |

## Pillars

1. **The background is the show.** Each act is an absurd, animated candy-space scene that watches the comet and reacts
   to the shot.
2. **Readable first.** Candies and the comet always sit on a calmer layer than the scene. Lit, unlit and orange candies
   can be told apart at a glance in every act.
3. **Everything has a face.** Candies, the launcher, the catcher, the moons, the crowd and the choir all have faces.
4. **Shout, then get out of the way.** Stamps are brief, at most about 15% of the field, on the half away from the comet.
5. **Original.** No Nintendo or WarioWare characters, names, fonts or assets. Every character and line is ours.

## Theme object

Every colour and the clear choir's critters live in `src/render/theme.ts` (`THEME`): the ink, cream, peg identities,
sprinkle colours, the muzzle puff, tears, the choir (body colour and eye count per singer) and the clear stamp text. The
candy shader's hues are generated from it. Tune the look there, not in the renderers.

- Ink `#2b1533` (dark plum, never pure black) outlines everything, as in Coin Quake's `toon.ts`.
- Scene hues: pink, gold, pistachio, lilac, cream and deep space violet. **No big blue or orange areas** in any scene, so
  mints and bonbons never compete with the background.

## Candies (one instanced draw call for every candy and comet)

| Colour | Candy | Unlit | Lit |
|---|---|---|---|
| Blue | Mint: swirled disc | calm dot eyes, a smile, an occasional blink | cream inside a ring of its own colour, wide eyes, screaming red mouth |
| Orange | Bonbon: wrapped sweet with twisted ends | angry brows, thickest outline, cream sticker edge: always the target | as above |
| Purple | Jellybean | as mints | as above |
| Green | Gumdrop: sugared dome | as mints | as above |
| Steel | Rock candy: faceted crystal | flat, unbothered face | never lights |
| Bricks | Striped candy sticks | as their colour | as above |

Hits squash and stretch the candy ("boing"); clears burst it into pooled sprinkles.

**The comet** is a cream head with a gold star glint and an ink outline. It stretches along its velocity, trails a
wiggling sprinkle tail (pink-tinted in Overtime), and gets speed lines when fast and always just after launch.

## Act scenes

All five scenes are drawn in one fragment shader on one quad: one draw call, no textures, no per-frame canvas redraw.
Parallax comes from layers scrolling at different speeds and shifting with the comet. Every scene reacts to the comet
(`uLook`), the hits and streak (`uShock`, `uMood`), the multiplier (`uHype`) and Overtime (`uOver`).

| Act | Scene | How it reacts |
|---|---|---|
| 1 | **Gummy Moon.** A wobbly jelly moon with craters and a face, galaxy arms, a striped and a ringed candy planet with faces, a frosted horizon. | Eyes follow the comet; it blinks. The mouth goes from a smile to a scream with the streak; it swells on each hit. Galaxy arms and horizon stripes speed up with the multiplier. Overtime: it shakes and spins. |
| 2 | **Soda Nebula.** Pink and lilac nebula clouds, fizzing bubbles in two parallax layers, a floating soda-can critter with a straw. | Eyes track the comet; the mouth widens with the streak. Bubbles rise faster and denser with the multiplier and the streak. Overtime: a huge mouth, a sweat drop, jittering eyes. |
| 3 | **Donut Ring World.** A frosted donut planet with sprinkles, gumdrop huts on its rim, a ring of orbiting candy moons. | The donut's face (below the hole) watches the comet and opens its mouth with the streak. Sprinkles and orbits spin faster with the multiplier. Hut windows light up with the streak; Overtime strobes them. |
| 4 | **Sugar Sun.** A spiky sugar-crystal star with a face, pink and gold syrup flares, corona rays, tumbling sugar cubes. | Eyes follow the comet; brows lift and the mouth opens with the streak. Flares grow with the streak; rays spin with the multiplier. Overtime: everything shakes and spins wildly. |
| Title | **Candy galaxy swirl.** Peppermint spiral arms pulling into a cream core, with sprinkles. | Constant slow motion; dimmed less than gameplay. |

**Overtime** adds flickering radial speed lines, a crowd of bouncing candy critters behind the buckets, and bucket walls.

### Readability layer

- Saturation is lowered across the scene.
- Behind the candy rows, the scene's contrast is squeezed towards a soft mauve, so no dark face feature sits behind the
  candies at full contrast. Ink side walls and a vignette frame the field.
- Lit candies keep a ring of their own colour; lit bricks get the same ring.

## Characters

- **Launcher:** a gumball-machine space critter: a candy-glass dome full of gumballs with a star antenna, on a striped
  rocket snout that is the barrel. On fire it puffs its cheeks, squashes and stretches hard, and recoils. When a comet
  drains it cries (tears are pooled particles).
- **Catcher:** a little UFO critter carrying a striped candy dish. It waddles, gulps (squash) when it catches, and gasps
  when a comet falls just past its rim.

## Juice

- **Launch:** a recoil squash, a muzzle puff of sugar smoke plus a sprinkle spray, a short camera kick away from the
  shot, and launch speed lines on the comet.
- **Shake:** trauma-based (offset is trauma², decays over time): small on hits, bigger on oranges, specials, streak tiers,
  the catch, Overtime and the clear.
- **Zoom punches:** close-ups on a 10+ streak tier, the catch, Overtime and the clear, plus the existing last-orange
  approach zoom.
- **Shouts:** NICE!!, WILD!!, BONKERS!!, UNREAL!!! at 5, 10, 15 and 20 hits, OVERTIME!!! with ラストチャンス!. At most
  about 15% of the field, 1 s, on the half away from the comet. Points popups move out of a live shout's band.
- **Overtime cut-in:** a slanted striped band with an original shouting face ("LAST CALL! みんな、いくぞー!"), on the edge of
  the half away from the comet, gone after about 2 s.
- **Level clear celebration** (on the `clear` cue, through the level-clear phase): a giant SWEET!! あまーい! stamp, a rainbow
  sweeping across the scene, an alien choir of seven critters popping up from the bottom and singing (mouths in a wave,
  notes floating up), sprinkle rocket volleys erupting from the bottom of the screen, fireworks, a confetti storm from the
  top, the leftover candies popping away, shake and a zoom, and a score tally with the unused-ball pay and +3 balls. The
  button is ignored for its first 1.5 s (`src/app.ts`), then the continue prompt appears.
- **Level wipe:** a frantic striped curtain, NEXT!! つぎ、いくぞー!, only when moving from a cleared field to the next.

## Calm motion

Press **R** to toggle; it follows `prefers-reduced-motion` until toggled, then the choice is saved on the cabinet
(`localStorage` key `glowfall-calm`). The HUD's utility row shows `R · WILD` or `R · CALM`. Calm drops the shake, camera
kicks, zoom punches, spinning, scrolling, HUD wobble, face jitter and flashing; shouts, the cut-in and the wipe fade
instead of sliding or springing. The clear celebration stays jubilant: the choir, rainbow, fireworks and confetti still
play.

## Type and HUD

- **Dela Gothic One** (SIL OFL 1.1), bundled in `src/fonts/` with its licence and subset to Latin, digits and the kana
  we shout by `scripts/subset-font.py` (about 15 KB as WOFF2, about 20 KB inlined in the single-file build). Re-run the
  script after adding new shouted kana.
- Heavy outlined numbers that wobble, yellow tag labels, slanted meter cells, a squash-and-stretch multiplier pop.

## Budget

Measured headless (software WebGL, so times are relative) at 1050×1680:

| State | Draw calls | Frame time median / p95 |
|---|---|---|
| Aiming | 5 | 1.1–1.8 ms / 2.3–5.4 ms (the aim-guide prediction dominates) |
| In flight | 5–12 (median 8–9) | 0.3–0.5 ms / 0.6–1.0 ms |
| Clear celebration | 4–10 (median 4), ~300 live particles | 0.5 ms / 0.9 ms |

The draws are: backdrop (1), candies and comet (1), tail, speed lines and guide (1 each when visible), launcher, catcher,
particles (1), and popups (one sprite each while live). Particles and popups are pooled (Coin Quake's `ParticlePool`
and `PopupPool`, adapted in `src/render/juice/`).
