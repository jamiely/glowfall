import type { Color } from '../levels';

/** Outline colour for everything: dark plum, never pure black (shared with Coin Quake's toon look). */
export const INK = 0x2b1533;
export const CREAM = 0xfff6de;
/** Peg identities. Scenes keep big areas of blue and orange out of the background so these always pop. */
export const PEG: Record<Color, number> = { blue: 0x3fb4ff, orange: 0xff7a1a, purple: 0xb46bff, green: 0x7ee84a, steel: 0x8d95a8 };
export const PEG_INDEX: Record<Color, number> = { blue: 0, orange: 1, purple: 2, green: 3, steel: 4 };
export const BALL_INDEX = 5;

const vec = (hex: number) => `vec3(${[16, 8, 0].map(s => ((hex >> s & 255) / 255).toFixed(3)).join(', ')})`;
/** GLSL: `vec3 pegHue(float index)`, generated from PEG so the shader and the particles agree. */
export const PEG_HUE_GLSL = `vec3 pegHue(float i) {
  return i < 0.5 ? ${vec(PEG.blue)} : i < 1.5 ? ${vec(PEG.orange)} : i < 2.5 ? ${vec(PEG.purple)} : i < 3.5 ? ${vec(PEG.green)} : ${vec(PEG.steel)};
}`;
