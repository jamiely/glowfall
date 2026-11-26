import * as THREE from 'three';
import { THEME } from './theme';

/** Scenes drawn by the backdrop shader: one per act, plus the title's own. */
export const SCENE = { moon: 0, soda: 1, donut: 2, sugarSun: 3, title: 4 } as const;
export const SCENE_FOR_ACT = [SCENE.moon, SCENE.soda, SCENE.donut, SCENE.sugarSun];

const vertex = /* glsl */ `
varying vec2 vP;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vP = vec2(world.x, -world.y); // game coordinates, y down
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const glsl = (hex: number) => `vec3(${[16, 8, 0].map(s => ((hex >> s & 255) / 255).toFixed(3)).join(', ')})`;
const choirColors = THEME.choir.map((c, i) => `i == ${i} ? ${glsl(c.body)}`).join(' : ') + ` : ${glsl(THEME.choir[0]!.body)}`;
const choirEyes = THEME.choir.map((c, i) => `i == ${i} ? ${c.eyes}.0`).join(' : ') + ' : 1.0';

/*
 * One quad, one draw call: every parallax layer is evaluated per pixel; no canvas is re-rasterised. Uniforms:
 * uMood (0..1, the shot's streak), uHype (0..1, multiplier), uOver (0..1, Overtime), uShock (a hit just happened),
 * uLook (where faces look: the comet, or the aim point), uCalm (1 = calm motion), uParty (0..1, the clear
 * celebration: rainbow sweep and the alien choir).
 */
const fragment = /* glsl */ `
uniform float uTime, uScene, uMood, uHype, uOver, uShock, uDim, uCalm, uParty, uPartyTime, uSpin;
uniform vec2 uLook;
varying vec2 vP;
#define C(r, g, b) (vec3(r, g, b) / 255.0)
const vec3 INK = vec3(43.0, 21.0, 51.0) / 255.0;
const vec3 CREAM = vec3(255.0, 246.0, 222.0) / 255.0;
const vec3 PINK = vec3(255.0, 128.0, 180.0) / 255.0;
const vec3 GOLD = vec3(255.0, 214.0, 74.0) / 255.0;
const vec3 PISTACHIO = vec3(165.0, 228.0, 150.0) / 255.0; // reads green, never peg blue
const vec3 LILAC = vec3(201.0, 168.0, 255.0) / 255.0;
const vec3 SPACE = vec3(70.0, 36.0, 104.0) / 255.0;
const vec3 MOUTH = vec3(170.0, 30.0, 66.0) / 255.0;
const float TAU = 6.2831853;
float M; // motion scale: 0 in calm mode

float aa(float d) { float w = fwidth(d) * 0.8; return 1.0 - smoothstep(-w, w, d); }
// Fixed-width edge for shapes tiled with fract(): fwidth jumps at cell borders and would draw seams.
float aaw(float d, float w) { return 1.0 - smoothstep(-w, w, d); }
float hash(float n) { return fract(sin(n) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float circle(vec2 p, float r) { return length(p) - r; }
float ellipse(vec2 p, vec2 ab) { return (length(p / ab) - 1.0) * min(ab.x, ab.y); }
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
mat2 rot(float t) { return mat2(cos(t), -sin(t), sin(t), cos(t)); }
void paint(inout vec3 col, float d, vec3 c, float outline) {
  col = mix(col, INK, aa(d - outline));
  col = mix(col, c, aa(d));
}
vec2 jitter(float amount) { return vec2(sin(uTime * 43.0), cos(uTime * 39.0)) * amount * M; }
float blinkAt(float rate, float seed) { return 1.0 - step(0.965, fract(uTime * rate + seed)) * 0.9; }
void eye(inout vec3 col, vec2 p, vec2 c, vec2 size, float pupil, float blink, float outline) {
  vec2 q = p - c;
  float e = ellipse(q, vec2(size.x, size.y * blink));
  paint(col, e, CREAM, outline);
  vec2 d = uLook - c;
  vec2 o = d / (length(d) + 0.6) * (min(size.x, size.y) - pupil - outline) + jitter(0.05 * uOver);
  float inside = aa(e);
  col = mix(col, INK, aa(circle(q - o, pupil * (1.0 - uOver * 0.35))) * inside);
  col = mix(col, vec3(1.0), aa(circle(q - o + vec2(pupil * 0.35, pupil * 0.4), pupil * 0.28)) * inside);
}
// A small face: dot eyes looking at uLook, a mouth that opens with the streak.
void littleFace(inout vec3 col, vec2 q, float s, float open) {
  vec2 look = normalize(uLook - (vP - q) + 0.001) * 0.04 * s;
  for (int i = 0; i < 2; i++) {
    vec2 e = q - vec2((float(i) - 0.5) * 0.36 * s, -0.08 * s);
    paint(col, circle(e, 0.12 * s), CREAM, 0.035 * s);
    col = mix(col, INK, aa(circle(e - look, 0.06 * s)));
  }
  paint(col, ellipse(q - vec2(0.0, 0.16 * s), vec2(0.14 * s, (0.03 + 0.11 * open) * s)), MOUTH, 0.03 * s);
}
// Starfield sprinkles: tiny candy-coloured dashes drifting at a parallax depth.
vec3 sprinkles(vec3 col, vec2 p, float scale, float speed, float amount) {
  vec2 g = p * scale + vec2(uLook.x * 0.04 * scale, -uTime * speed * M);
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash2(id);
  if (h > amount) return col;
  vec2 o = (vec2(hash(h * 7.0), hash(h * 11.0)) - 0.5) * 0.5;
  float d = box(rot(h * TAU + uTime * M * (h - 0.5)) * (f - o), vec2(0.17, 0.05)) - 0.02;
  vec3 c = h < amount * 0.25 ? PINK : h < amount * 0.5 ? GOLD : h < amount * 0.75 ? PISTACHIO : CREAM;
  return mix(col, c, aaw(d, 0.03 * scale) * 0.85);
}
vec3 space(vec2 p, vec3 top, vec3 bottom) {
  vec3 col = mix(top, bottom, smoothstep(0.0, 13.0, p.y));
  col = sprinkles(col, p, 1.1, 0.12, 0.35);
  return sprinkles(col, p, 2.2, 0.05, 0.25);
}

// ---- Act 1: a gummy moon with a face, gummy craters, orbiting candy planets.
vec3 moonScene(vec2 p) {
  vec3 col = space(p, C(84, 44, 128), C(150, 70, 140));
  // Swirling galaxy arms behind the moon, spinning faster with the multiplier.
  vec2 sc = vec2(5.0 + (uLook.x - 5.0) * 0.04, 5.6) + jitter(0.09 * uOver);
  vec2 d = p - sc; float a = atan(d.y, d.x), r = length(d);
  float arms = fract(a / TAU * 5.0 + log(r + 0.5) * 0.9 - uTime * (0.05 + uHype * 0.4 + uOver * 1.4) * M);
  col = mix(col, mix(col, PINK, 0.45), step(0.6, arms) * smoothstep(9.0, 2.0, r));
  // Candy planets: a striped one and a ringed one, drifting.
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 c = vec2(mod(1.5 + fi * 6.5 + uTime * (0.15 + fi * 0.1) * (1.0 + uHype) * M - uLook.x * 0.08, 12.0) - 1.0, 1.4 + fi * 9.6);
    vec2 q = p - c;
    if (i == 1) paint(col, abs(ellipse(q, vec2(1.25, 0.32))) - 0.06, GOLD, 0.05);
    paint(col, circle(q, 0.62), i == 0 ? PINK : LILAC, 0.08);
    col = mix(col, mix(CREAM, col, 0.4), aa(circle(q, 0.62)) * step(0.5, fract(q.y * 2.6 + q.x * 0.5)));
    littleFace(col, q, 1.1, uShock);
  }
  // The gummy moon: a wobbly, translucent-looking jelly disc with craters, face reacting to the shot.
  float R = 2.35 + uShock * 0.25 + 0.09 * sin(a * 7.0 - uTime * (2.0 + uOver * 9.0) * M);
  paint(col, r - R - 0.3, mix(GOLD, vec3(1.0), 0.5), 0.0);
  paint(col, r - R, C(255, 226, 120), 0.12);
  col = mix(col, vec3(1.0), 0.35 * aa(ellipse(d - vec2(-1.0, -1.4), vec2(0.9, 0.35)))); // jelly highlight
  for (int k = 0; k < 3; k++) {
    vec2 cc = vec2(-1.4 + float(k) * 1.4, 1.65 - abs(float(k) - 1.0) * 0.6);
    col = mix(col, C(240, 190, 90), aa(circle(d - cc, 0.24 + float(k) * 0.04)) * 0.8);
  }
  float big = 1.0 + uMood * 0.25 + uShock * 0.15;
  col = mix(col, PINK, 0.75 * aa(min(circle(d - vec2(-1.45, 0.55), 0.36), circle(d - vec2(1.45, 0.55), 0.36))));
  eye(col, p, sc + vec2(-0.78, -0.5), vec2(0.42, 0.56) * big, 0.2, blinkAt(0.27, 0.0), 0.09);
  eye(col, p, sc + vec2(0.78, -0.5), vec2(0.42, 0.56) * big, 0.2, blinkAt(0.27, 0.0), 0.09);
  float lift = uMood * 0.25 + uOver * 0.2;
  col = mix(col, INK, aa(min(box(d - vec2(-0.8, -1.25 - lift), vec2(0.34, 0.07)), box(d - vec2(0.8, -1.25 - lift), vec2(0.34, 0.07)))));
  vec2 m = d - vec2(0.0, 0.85);
  float open = clamp(uMood * 1.5 + uOver + uShock * 0.3 + uParty, 0.0, 1.0);
  float smile = max(abs(length(m - vec2(0.0, -0.6)) - 0.8) - 0.09, -(m.y + 0.1));
  float mouthD = ellipse(m - vec2(0.0, 0.15), vec2(0.5 + open * 0.2, 0.16 + open * 0.5));
  if (open > 0.25) {
    paint(col, mouthD, MOUTH, 0.1);
    col = mix(col, PINK, aa(circle(m - vec2(0.0, 0.2 + open * 0.55), 0.38)) * aa(mouthD));
  } else col = mix(col, INK, aa(smile));
  // Near layer: a frosted planet horizon with scrolling sprinkle stripes.
  float hy = 11.0 + 0.4 * sin(p.x * 0.6 + uTime * 0.3 * M + uLook.x * 0.08);
  paint(col, hy - p.y, C(255, 170, 210), 0.1);
  col = mix(col, CREAM, aa(hy - p.y) * step(0.5, fract(p.x * 1.4 - uTime * 0.5 * (1.0 + uHype) * M)) * step(p.y, hy + 0.5) * 0.7);
  return col;
}

// ---- Act 2: a soda nebula: fizzing bubbles rising, and a floating soda-can critter.
vec3 sodaScene(vec2 p) {
  vec3 col = space(p, C(120, 40, 110), C(70, 40, 120));
  // Nebula clouds: soft pink and lilac swirls.
  float n = sin(p.x * 0.7 + sin(p.y * 0.5 + uTime * 0.2 * M) * 1.5) + sin(p.y * 0.9 - uTime * 0.15 * M);
  col = mix(col, mix(PINK, LILAC, 0.5 + 0.5 * sin(p.y * 0.4)), 0.35 * smoothstep(0.2, 1.2, n));
  // Fizz: bubbles rising, faster and denser with the multiplier and the streak.
  float rise = uTime * (0.8 + uHype * 2.0 + uOver * 3.0) * (0.25 + M * 0.75);
  for (int l = 0; l < 2; l++) {
    float sc = l == 0 ? 1.0 : 1.9;
    vec2 g = vec2(p.x * sc + float(l) * 3.7, p.y * sc + rise * sc * (l == 0 ? 1.0 : 0.6));
    vec2 id = floor(g), f = fract(g) - 0.5;
    float h = hash2(id);
    if (h < 0.35 + uMood * 0.3) {
      vec2 o = vec2(sin(uTime * 2.0 * M + h * 20.0) * 0.18, 0.0);
      float b = abs(circle(f - o, 0.16 + h * 0.15)) - 0.03;
      col = mix(col, CREAM, aaw(b, 0.03 * sc) * 0.75);
      col = mix(col, vec3(1.0), aaw(circle(f - o - vec2(-0.07, -0.07), 0.04), 0.03 * sc) * 0.8);
    }
  }
  // The soda can critter: floats, tilts, sweats in Overtime.
  vec2 cc = vec2(5.0 + (uLook.x - 5.0) * 0.06 + sin(uTime * 0.6 * M) * 0.4, 6.8 + sin(uTime * 1.1 * M) * 0.25 - uShock * 0.15) + jitter(0.08 * uOver);
  vec2 q = rot(sin(uTime * 0.8 * M) * 0.08 + (uLook.x - 5.0) * 0.015) * (p - cc);
  // Straw.
  paint(col, box(rot(-0.35) * (q - vec2(1.2, -4.6)), vec2(0.16, 1.4)), CREAM, 0.1);
  col = mix(col, PINK, aa(box(rot(-0.35) * (q - vec2(1.2, -4.6)), vec2(0.16, 1.4))) * step(0.5, fract((rot(-0.35) * q).y * 1.6)));
  float can = box(q, vec2(3.0, 3.9)) - 0.6;
  paint(col, can, C(255, 150, 200), 0.16);
  float inCan = aa(can);
  col = mix(col, LILAC, inCan * step(abs(q.y - 1.6), 0.55));                           // label band
  col = mix(col, CREAM, inCan * step(abs(q.y + 3.6), 0.5) * step(0.5, fract(q.x * 2.0))); // ribbed lid
  col = mix(col, vec3(1.0), 0.3 * inCan * aa(box(q - vec2(-2.3, 0.0), vec2(0.22, 3.3))));
  float big = 1.0 + uMood * 0.18 + uOver * 0.12 + uShock * 0.08;
  eye(col, p, cc + vec2(-1.25, -1.5), vec2(0.85, 1.05) * big, 0.38, blinkAt(0.23, 0.3), 0.12);
  eye(col, p, cc + vec2(1.25, -1.5), vec2(0.85, 1.05) * big, 0.38, blinkAt(0.23, 0.3), 0.12);
  col = mix(col, PINK, 0.8 * aa(min(circle(q - vec2(-2.2, 0.0), 0.45), circle(q - vec2(2.2, 0.0), 0.45))));
  float h = 0.3 + clamp(uMood, 0.0, 1.0) * 0.9 + uOver * 0.5 + uParty * 0.6 + sin(uTime * 18.0) * 0.06 * uOver * M;
  vec2 m = q - vec2(0.0, 0.25);
  float mouth = max(ellipse(m, vec2(1.3 + uOver * 0.2, h)), -m.y);
  paint(col, mouth, MOUTH, 0.12);
  col = mix(col, PINK, aa(mouth) * aa(circle(m - vec2(0.2, h + 0.05), 0.6)));
  if (uOver > 0.01) paint(col, circle(q - vec2(3.0, -2.6 + fract(uTime * 1.5) * 1.2), 0.25), CREAM, 0.08 * uOver);
  return col;
}

// ---- Act 3: a donut ring world: a frosted donut planet with sprinkles, a ring of candy moons, a donut town.
vec3 donutScene(vec2 p) {
  vec3 col = space(p, C(60, 34, 110), C(140, 66, 150));
  vec2 c = vec2(5.0 + (uLook.x - 5.0) * 0.05, 6.3) + jitter(0.08 * uOver);
  vec2 d = p - c;
  // The donut: an outer dough ring with pink frosting and spinning sprinkles; the hole shows space.
  float r = length(d), a = atan(d.y, d.x);
  float ring = abs(r - 3.6) - 1.55 - uShock * 0.1;
  paint(col, ring, C(236, 180, 120), 0.14);
  float wave = 0.18 * sin(a * 9.0 + 1.0);
  float frost = abs(r - 3.6) - 1.25 - wave;
  col = mix(col, C(255, 150, 200), aa(frost));
  // Sprinkles on the frosting spin with the multiplier and Overtime.
  float spin = uTime * (0.08 + uHype * 0.5 + uOver * 1.2) * M;
  vec2 sp = vec2((a + spin) / TAU * 40.0, (r - 3.6) * 2.0);
  vec2 sid = floor(sp), sf = fract(sp) - 0.5;
  float sh = hash2(sid);
  float sd = box(rot(sh * 6.0) * sf, vec2(0.28, 0.08));
  vec3 sc = sh < 0.25 ? GOLD : sh < 0.5 ? CREAM : sh < 0.75 ? PISTACHIO : LILAC;
  col = mix(col, sc, aaw(sd, 0.06) * aa(frost + 0.12) * step(0.3, sh));
  // Little donut-town houses on the rim, with windows lighting up with the streak.
  for (int k = 0; k < 7; k++) {
    float t = float(k) / 7.0 * TAU + spin * 0.4 - 1.5708;
    vec2 hc = c + vec2(cos(t), sin(t)) * 5.0;
    vec2 hq = rot(-t - 1.5708) * (p - hc);
    // A gumdrop hut: a dome with a door-window that lights up.
    float house = max(circle(hq - vec2(0.0, -0.05), 0.36), hq.y - 0.12);
    paint(col, house, k % 2 == 0 ? LILAC : PISTACHIO, 0.06);
    float on = step(hash(float(k) * 7.0 + floor(uTime * 6.0 * M) * uOver), 0.2 + uMood * 0.8 + uOver * 0.3);
    col = mix(col, mix(C(110, 60, 140), GOLD, on), aa(box(hq - vec2(0.0, -0.08), vec2(0.09, 0.12))));
  }
  // The donut's face, on the lower dough, below the hole: eyes that follow the comet, mouth that opens.
  vec2 fq = d - vec2(0.0, 3.7);
  float big = 1.0 + uMood * 0.2 + uShock * 0.12;
  eye(col, p, c + vec2(-0.9, 3.4), vec2(0.42, 0.5) * big, 0.18, blinkAt(0.2, 0.6), 0.08);
  eye(col, p, c + vec2(0.9, 3.4), vec2(0.42, 0.5) * big, 0.18, blinkAt(0.2, 0.6), 0.08);
  float open = clamp(uMood * 1.2 + uOver + uShock * 0.4 + uParty, 0.0, 1.0);
  paint(col, ellipse(fq - vec2(0.0, 0.5), vec2(0.45, 0.08 + 0.38 * open)), MOUTH, 0.07);
  // A ring of candy moons orbiting the donut.
  for (int k = 0; k < 4; k++) {
    float t = float(k) / 4.0 * TAU + uTime * (0.2 + uHype * 0.6) * M;
    vec2 mc = c + vec2(cos(t) * 6.2, sin(t) * 1.6 - 4.6);
    paint(col, circle(p - mc, 0.42), k % 2 == 0 ? GOLD : PINK, 0.07);
    littleFace(col, p - mc, 0.8, uShock);
  }
  return col;
}

// ---- Act 4: a sugar sun: a giant spiky rock-sugar star, solar flares of syrup, sugar-cube planets.
vec3 sugarSunScene(vec2 p) {
  vec3 col = space(p, C(110, 40, 100), C(160, 60, 120));
  vec2 sc = vec2(5.0 + (uLook.x - 5.0) * 0.05, 6.4) + jitter(0.1 * uOver);
  vec2 d = p - sc; float a = atan(d.y, d.x), r = length(d);
  float spin = uTime * (0.06 + uHype * 0.5 + uOver * 1.5) * M;
  // Corona rays: alternating pink and lilac.
  float rays = fract(a / TAU * 18.0 + spin);
  col = mix(col, mix(col, step(0.5, rays) > 0.5 ? PINK : LILAC, 0.55), smoothstep(10.0, 3.5, r));
  // Syrup flares licking out, bigger with the streak.
  for (int k = 0; k < 5; k++) {
    float t = float(k) / 5.0 * TAU + spin * 2.0;
    vec2 fq = rot(-t) * d;
    float len = 3.6 + 0.6 * sin(uTime * 2.0 * M + float(k)) + uMood * 0.8 + uOver * 0.6;
    float flare = ellipse(fq - vec2(len * 0.5 + 1.6, 0.0), vec2(len * 0.5, 0.32));
    paint(col, flare, k % 2 == 0 ? PINK : GOLD, 0.07);
  }
  // The sugar crystal sun: a spiky star with facets.
  // Pointed crystal spikes (a 12-point star), so it reads as a sugar star, not a cloud.
  float tri = abs(fract(a / TAU * 12.0 + spin * 0.5) - 0.5) * 2.0;
  float spikes = 2.6 + 0.75 * (1.0 - tri) + uShock * 0.25;
  float body = r - spikes;
  paint(col, body, C(255, 236, 160), 0.14);
  col = mix(col, vec3(1.0), 0.35 * aa(body) * step(0.5, fract(a / TAU * 12.0 + spin * 3.0)));
  float big = 1.0 + uMood * 0.25 + uShock * 0.15;
  col = mix(col, PINK, 0.75 * aa(min(circle(d - vec2(-1.7, 0.4), 0.42), circle(d - vec2(1.7, 0.4), 0.42))));
  eye(col, p, sc + vec2(-0.95, -0.7), vec2(0.5, 0.66) * big, 0.24, blinkAt(0.25, 0.4), 0.1);
  eye(col, p, sc + vec2(0.95, -0.7), vec2(0.5, 0.66) * big, 0.24, blinkAt(0.25, 0.4), 0.1);
  // Sunglasses-brows: lifted by the streak.
  float lift = uMood * 0.3 + uOver * 0.25;
  col = mix(col, INK, aa(min(box(rot(0.2) * (d - vec2(-0.95, -1.55 - lift)), vec2(0.42, 0.08)), box(rot(-0.2) * (d - vec2(0.95, -1.55 - lift)), vec2(0.42, 0.08)))));
  float open = clamp(uMood * 1.4 + uOver + uShock * 0.3 + uParty, 0.0, 1.0);
  vec2 m = d - vec2(0.0, 1.0);
  float mouth = max(ellipse(m, vec2(0.9 + open * 0.3, 0.18 + open * 0.6)), -m.y - 0.05);
  paint(col, mouth, MOUTH, 0.1);
  col = mix(col, PINK, aa(mouth) * aa(circle(m - vec2(0.0, 0.25 + open * 0.6), 0.45)));
  // Sugar-cube planets tumbling past.
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 cc = vec2(mod(fk * 3.9 - uTime * (0.25 + fk * 0.08) * (1.0 + uHype) * M + uLook.x * 0.1, 13.0) - 1.5, 1.5 + fk * 4.6);
    vec2 q = rot(uTime * 0.4 * M + fk) * (p - cc);
    paint(col, box(q, vec2(0.45)) - 0.06, CREAM, 0.07);
    col = mix(col, C(230, 220, 240), aa(box(q - vec2(0.15, 0.15), vec2(0.18))));
  }
  return col;
}

vec3 titleScene(vec2 p) {
  // A candy galaxy swirl: peppermint spiral arms pulling into a cream core, sprinkles everywhere.
  vec2 d = p - vec2(5.0, 5.6);
  float r = length(d) + 0.001, a = atan(d.y, d.x);
  float u = a / TAU * 8.0 + log(r) * 2.2 - uSpin * 0.35; // uSpin stops in calm motion
  vec3 col = mix(C(255, 90, 160), C(255, 236, 200), step(0.5, fract(u)));
  col = mix(col, LILAC, step(0.86, fract(u * 0.5 + 0.2)) * 0.85);
  col = mix(col, SPACE, smoothstep(5.0, 11.0, r) * 0.6);
  col = sprinkles(col, p, 1.4, 0.2, 0.45);
  return mix(col, CREAM, smoothstep(1.2, 0.2, r));
}

// Overtime: radial speed lines and a bouncing crowd of candy critters behind the buckets.
void overtime(inout vec3 col, vec2 p) {
  vec2 d = p - vec2(5.0, 6.0);
  float a = atan(d.y, d.x), r = length(d);
  float streak = step(0.72, hash(floor(a / TAU * 90.0) + floor(uTime * 14.0 * M) * 7.0));
  col = mix(col, CREAM, uOver * streak * smoothstep(2.0, 6.5, r) * 0.6);
  float i = floor(p.x / 0.78);
  for (int k = -1; k <= 1; k++) {
    float n = i + float(k), h = hash(n * 3.3);
    vec2 q = p - vec2((n + 0.5) * 0.78, 12.35 - abs(sin(uTime * 9.0 * (0.3 + M * 0.7) + n * 1.7)) * 0.45 * uOver + (1.0 - uOver) * 1.5);
    paint(col, circle(q, 0.4), h < 0.33 ? PINK : h < 0.66 ? GOLD : PISTACHIO, 0.08);
    littleFace(col, q, 1.0, 0.8);
  }
  float post = 1.0e3;
  for (int k = 0; k <= 5; k++) post = min(post, box(p - vec2(float(k) * 2.0, 12.55), vec2(0.07, 0.45)));
  col = mix(col, INK, aa(post) * uOver);
}

// Clear party: a rainbow sweep and the alien choir popping up from the bottom, singing.
vec3 choirColor(int i) { return ${choirColors}; }
float choirEyes(int i) { return ${choirEyes}; }
void party(inout vec3 col, vec2 p) {
  // Rainbow arc sweeping across once, then hanging over the field.
  float sweep = clamp(uPartyTime * 1.4, 0.0, 1.0);
  vec2 rc = p - vec2(5.0, 13.5);
  float rr = length(rc), ra = atan(rc.x, -rc.y);
  float band = (rr - 8.0) / 0.45;
  if (band > 0.0 && band < 6.0 && ra < -1.4 + sweep * 2.8) {
    int b = int(band);
    vec3 rb = b == 0 ? PINK : b == 1 ? C(255, 170, 120) : b == 2 ? GOLD : b == 3 ? PISTACHIO : b == 4 ? C(150, 210, 255) : LILAC;
    col = mix(col, rb, 0.85 * uParty);
  }
  // The choir: seven alien critters rising out of the scene's bottom edge, mouths singing in a wave.
  float w = 10.0 / 7.0;
  int i = int(clamp(floor(p.x / w), 0.0, 6.0));
  float fi = float(i);
  float up = clamp(uPartyTime * 2.2 - fi * 0.12, 0.0, 1.0);
  up = 1.0 - pow(1.0 - up, 3.0);
  float bob = sin(uTime * 6.0 * (0.3 + M * 0.7) + fi * 0.9) * 0.12;
  vec2 c = vec2((fi + 0.5) * w, 13.8 - up * 2.2 * uParty + bob);
  vec2 q = p - c;
  vec3 body = choirColor(i);
  // Antenna, body, eyes, a big singing mouth.
  paint(col, box(q - vec2(0.0, -1.05), vec2(0.04, 0.3)), body, 0.04);
  paint(col, circle(q - vec2(0.0, -1.4), 0.13), GOLD, 0.05);
  float b = ellipse(q, vec2(0.6, 0.85));
  paint(col, b, body, 0.08);
  float eyes = choirEyes(i);
  for (int e = 0; e < 3; e++) {
    if (float(e) >= eyes) break;
    vec2 ec = q - vec2((float(e) - (eyes - 1.0) * 0.5) * 0.32, -0.35);
    paint(col, circle(ec, 0.13), CREAM, 0.04);
    col = mix(col, INK, aa(circle(ec - vec2(0.0, 0.03), 0.065)));
  }
  float sing = 0.5 + 0.5 * sin(uTime * 7.0 + fi * 1.1);
  float mouth = ellipse(q - vec2(0.0, 0.12), vec2(0.22, 0.08 + 0.2 * sing));
  paint(col, mouth, MOUTH, 0.05);
  // Music notes floating up from each singer.
  vec2 nq = q - vec2(0.45, -1.0 - fract(uTime * 0.7 + fi * 0.3) * 1.6);
  float note = min(circle(nq, 0.1), box(nq - vec2(0.08, -0.22), vec2(0.025, 0.22)));
  col = mix(col, CREAM, aa(note) * uParty * step(0.1, up));
}

void main() {
  vec2 p = vP;
  M = 1.0 - uCalm;
  vec3 col = uScene < 0.5 ? moonScene(p) : uScene < 1.5 ? sodaScene(p) : uScene < 2.5 ? donutScene(p) :
    uScene < 3.5 ? sugarSunScene(p) : titleScene(p);
  if (uOver > 0.01) overtime(col, p);
  // Readability: desaturate, then squeeze the contrast of everything behind the peg rows towards a soft mauve, so
  // dark face features never compete with the candies' ink outlines. Ink walls and a vignette frame the field.
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 0.8);
  float band = smoothstep(1.0, 2.2, p.y) * (1.0 - smoothstep(11.4, 12.4, p.y));
  col = mix(col, mix(C(128, 86, 132), col, 0.38), band * uDim * (1.0 - uParty * 0.4));
  if (uParty > 0.01) party(col, p);
  col = mix(col, INK, aa(min(p.x - 0.1, 9.9 - p.x)));
  vec2 v = (p - vec2(5.0, 6.5)) / vec2(5.2, 6.7);
  col *= 1.0 - 0.35 * smoothstep(0.7, 1.4, dot(v, v));
  gl_FragColor = vec4(col, 1.0);
}`;

/** The scene behind the field: a single procedurally shaded quad. */
export class Backdrop {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uTime: { value: 0 }, uScene: { value: 0 }, uMood: { value: 0 }, uHype: { value: 0 }, uOver: { value: 0 },
    uShock: { value: 0 }, uDim: { value: 1 }, uCalm: { value: 0 }, uParty: { value: 0 }, uPartyTime: { value: 0 }, uSpin: { value: 0 },
    uLook: { value: new THREE.Vector2(5, 6) },
  };
  constructor() {
    const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(13, 16), material);
    this.mesh.position.set(5, -6.5, -1);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }
}
