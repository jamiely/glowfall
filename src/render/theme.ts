import type { Color, Power } from '../levels';

/**
 * Cosmic Candy Galaxy: every colour and critter in one place, so the look is tuned here, not in the renderers.
 * Big scene areas stay out of the peg hues (no large blue or orange fields), so candies always pop.
 */
export const THEME = {
  /** Outline for everything: dark plum, never pure black (shared with Coin Quake's toon look). */
  ink: 0x2b1533,
  cream: 0xfff6de,
  /** Candy identities: mint (blue), bonbon (orange, the targets), jellybean (purple), gumdrop (green), rock candy (steel). */
  peg: { blue: 0x3fb4ff, orange: 0xff7a1a, purple: 0xb46bff, green: 0x7ee84a, steel: 0xb9c2d6 } satisfies Record<Color, number>,
  /** Sprinkle colours for bursts, the comet tail, fireworks and confetti. */
  sprinkles: [0xffd64a, 0xff8fb0, 0xa5e496, 0xc9a8ff, 0xfff6de],
  /** Muzzle puff on fire. */
  puff: 0xffe3f0,
  tears: 0x8fd3ff,
  /** The clear choir: alien critters that pop out of the scene and sing. Body colour and eye count per singer. */
  choir: [
    { body: 0xa5e496, eyes: 1 },
    { body: 0xff8fb0, eyes: 2 },
    { body: 0xc9a8ff, eyes: 3 },
    { body: 0xffd64a, eyes: 2 },
    { body: 0xff9fd0, eyes: 1 },
    { body: 0x9ff0e0, eyes: 2 },
    { body: 0xffc39e, eyes: 3 },
  ],
  /** Big clear stamp and its tag. */
  clearStamp: { text: 'SWEET!!', flavour: 'あまーい!' },
} as const;

export const PEG_INDEX: Record<Color, number> = { blue: 0, orange: 1, purple: 2, green: 3, steel: 4 };
export const BALL_INDEX = 5;
/** Static sugar toppings: twins, crown, arrow, rays, flame, horseshoe, bubble, mouth. */
export const POWER_INDEX: Record<Power, number> = {
  multiball: 0, 'big-ball': 1, guide: 2, shockwave: 3, fireball: 4, magnet: 5, gumball: 6, 'wide-catcher': 7,
};

const vec = (hex: number) => `vec3(${[16, 8, 0].map(s => ((hex >> s & 255) / 255).toFixed(3)).join(', ')})`;
/** GLSL: `vec3 pegHue(float index)`, generated from THEME so shaders and particles agree. */
export const PEG_HUE_GLSL = `vec3 pegHue(float i) {
  return i < 0.5 ? ${vec(THEME.peg.blue)} : i < 1.5 ? ${vec(THEME.peg.orange)} : i < 2.5 ? ${vec(THEME.peg.purple)} :
    i < 3.5 ? ${vec(THEME.peg.green)} : ${vec(THEME.peg.steel)};
}`;
export const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
