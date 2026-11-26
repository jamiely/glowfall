import * as THREE from 'three';

/** Scenes drawn by the backdrop shader: one per act, plus the title's own. */
export const SCENE = { sun: 0, critter: 1, city: 2, parade: 3, title: 4 } as const;
export const SCENE_FOR_ACT = [SCENE.sun, SCENE.critter, SCENE.city, SCENE.parade];

const vertex = /* glsl */ `
varying vec2 vP;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vP = vec2(world.x, -world.y); // game coordinates, y down
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/*
 * One quad, one draw call: every parallax layer is evaluated per pixel, so the background never re-rasterises a
 * canvas. Uniforms: uMood (0..1, the shot's streak), uHype (0..1, multiplier), uOver (0..1, Overtime), uShock (a hit
 * just happened, decays fast), uLook (where the scene looks: the ball, or the aim point), uCalm (1 = calm motion).
 */
const fragment = /* glsl */ `
uniform float uTime, uScene, uMood, uHype, uOver, uShock, uDim, uCalm;
uniform vec2 uLook;
varying vec2 vP;
#define C(r, g, b) (vec3(r, g, b) / 255.0)
const vec3 INK = vec3(43.0, 21.0, 51.0) / 255.0;
const vec3 CREAM = vec3(255.0, 246.0, 222.0) / 255.0;
const vec3 PINK = vec3(255.0, 120.0, 170.0) / 255.0;
const vec3 GOLD = vec3(255.0, 214.0, 74.0) / 255.0;
const vec3 MINT = vec3(165.0, 228.0, 150.0) / 255.0; // pistachio: reads green, never peg blue
const vec3 VIOLET = vec3(140.0, 90.0, 220.0) / 255.0;
const vec3 MOUTH = vec3(170.0, 30.0, 66.0) / 255.0;
const float TAU = 6.2831853;
float M; // motion scale: 0 in calm mode

float aa(float d) { float w = fwidth(d) * 0.8; return 1.0 - smoothstep(-w, w, d); }
float hash(float n) { return fract(sin(n) * 43758.5453); }
float circle(vec2 p, float r) { return length(p) - r; }
float ellipse(vec2 p, vec2 ab) { return (length(p / ab) - 1.0) * min(ab.x, ab.y); }
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
mat2 rot(float t) { return mat2(cos(t), -sin(t), sin(t), cos(t)); }
void paint(inout vec3 col, float d, vec3 c, float outline) {
  col = mix(col, INK, aa(d - outline));
  col = mix(col, c, aa(d));
}
vec2 jitter(float amount) { return vec2(sin(uTime * 43.0), cos(uTime * 39.0)) * amount * M; }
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
// A small creature face: dot eyes looking at uLook, and a mouth that opens with the streak.
void critterFace(inout vec3 col, vec2 q, float s, float open) {
  vec2 look = normalize(uLook - (vP - q) + 0.001) * 0.04 * s;
  for (int i = 0; i < 2; i++) {
    vec2 e = q - vec2((float(i) - 0.5) * 0.36 * s, -0.08 * s);
    paint(col, circle(e, 0.12 * s), CREAM, 0.035 * s);
    col = mix(col, INK, aa(circle(e - look, 0.06 * s)));
  }
  float m = ellipse(q - vec2(0.0, 0.16 * s), vec2(0.14 * s, (0.03 + 0.11 * open) * s));
  paint(col, m, MOUTH, 0.03 * s);
}
float blinkAt(float rate, float seed) { return 1.0 - step(0.965, fract(uTime * rate + seed)) * 0.9; }

// ---- Act 1: a sun with a face over a swirling sky, clouds with eyes and checkered hills.
vec3 sunScene(vec2 p) {
  vec3 r1 = GOLD, r2 = C(255, 128, 176), sunC = C(255, 238, 128);
  vec2 sc = vec2(5.0 + (uLook.x - 5.0) * 0.04, 5.6) + jitter(0.09 * uOver);
  vec2 d = p - sc; float a = atan(d.y, d.x), r = length(d);
  float spin = uTime * (0.1 + uHype * 0.5 + uOver * 1.6) * M;
  float w = fract(a / TAU * 14.0 + spin + 0.12 * sin(r * 0.9 - uTime * 2.0 * M));
  vec3 col = mix(r1, r2, step(0.5, w));
  vec2 cell = fract((p + vec2(uTime * 0.25 - uLook.x * 0.03, uTime * 0.08)) * 0.85) - 0.5;
  col = mix(col, mix(col, vec3(1.0), 0.35), aa(circle(cell, 0.1)));
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 cc = vec2(mod(fi * 4.3 + uTime * (0.35 + fi * 0.12) * (1.0 + uHype) - uLook.x * 0.08, 14.0) - 2.0, 1.5 + fi * 3.1);
    vec2 q = p - cc;
    float cd = min(min(circle(q, 0.55), circle(q - vec2(0.62, 0.15), 0.42)), circle(q + vec2(0.62, -0.15), 0.4));
    cd = min(cd, box(q - vec2(0.0, 0.3), vec2(0.95, 0.22)) - 0.05);
    paint(col, cd, C(255, 248, 236), 0.08);
    col = mix(col, INK, aa(min(circle(q - vec2(-0.2, 0.05), 0.07), circle(q - vec2(0.2, 0.05), 0.07))));
  }
  float R = 2.3 + uShock * 0.25 + 0.1 * sin(a * 11.0 - uTime * (3.0 + uOver * 9.0) * M);
  paint(col, r - R - 0.32, mix(r1, vec3(1.0), 0.45), 0.0);
  paint(col, r - R, sunC, 0.12);
  float big = 1.0 + uMood * 0.25 + uShock * 0.15;
  col = mix(col, C(255, 120, 150), 0.75 * aa(min(circle(d - vec2(-1.45, 0.55), 0.36), circle(d - vec2(1.45, 0.55), 0.36))));
  eye(col, p, sc + vec2(-0.78, -0.5), vec2(0.42, 0.56) * big, 0.2, blinkAt(0.27, 0.0), 0.09);
  eye(col, p, sc + vec2(0.78, -0.5), vec2(0.42, 0.56) * big, 0.2, blinkAt(0.27, 0.0), 0.09);
  float lift = uMood * 0.25 + uOver * 0.2;
  col = mix(col, INK, aa(min(box(d - vec2(-0.8, -1.25 - lift), vec2(0.34, 0.07)), box(d - vec2(0.8, -1.25 - lift), vec2(0.34, 0.07)))));
  vec2 m = d - vec2(0.0, 0.85);
  float open = clamp(uMood * 1.5 + uOver + uShock * 0.3, 0.0, 1.0);
  float smile = max(abs(length(m - vec2(0.0, -0.6)) - 0.8) - 0.09, -(m.y + 0.1));
  float mouthD = ellipse(m - vec2(0.0, 0.15), vec2(0.5 + open * 0.2, 0.16 + open * 0.5));
  if (open > 0.25) {
    paint(col, mouthD, MOUTH, 0.1);
    col = mix(col, PINK, aa(circle(m - vec2(0.0, 0.2 + open * 0.55), 0.38)) * aa(mouthD));
  } else col = mix(col, INK, aa(smile));
  float hy1 = 9.9 + 0.45 * sin(p.x * 0.8 + uTime * 0.25 + uLook.x * 0.05);
  paint(col, hy1 - p.y, mix(MINT, C(60, 170, 130), 0.45 * step(0.5, fract((p.x - p.y) * 1.2))), 0.1);
  float hy2 = 11.1 + 0.35 * sin(p.x * 1.3 - uTime * 0.5 - uLook.x * 0.12);
  float chk = mod(floor((p.x + uTime * 0.6 * (1.0 + uHype) - uLook.x * 0.15) * 1.6) + floor(p.y * 1.6), 2.0);
  paint(col, hy2 - p.y, mix(MINT, CREAM, chk * 0.75), 0.1);
  return col;
}

// ---- Act 2: a giant critter face that fills the field, over scrolling stripes.
vec3 critterScene(vec2 p) {
  vec3 skin = MINT;
  float s = fract((p.x + p.y) * 0.5 - uTime * (0.2 + uHype * 0.7 + uOver * 2.2) * M);
  vec3 col = mix(C(255, 96, 150), GOLD, step(0.5, s));
  vec2 cell = fract(p * 1.1 + vec2(0.0, uTime * 0.3)) - 0.5;
  col = mix(col, INK, 0.25 * aa(circle(cell, 0.07)));
  vec2 fc = vec2(5.0 + (uLook.x - 5.0) * 0.05, 7.3 - uShock * 0.15) + jitter(0.08 * uOver);
  vec2 q = p - fc;
  float bob = sin(uTime * 3.0 * (1.0 + uHype)) * 0.2 * M;
  for (int i = 0; i < 2; i++) {
    float side = float(i) * 2.0 - 1.0;
    float stalk = box(vec2(q.x - side * 2.3 - (q.y + 5.4) * side * 0.2, q.y + 5.4), vec2(0.12, 0.9));
    paint(col, stalk, skin, 0.1);
    paint(col, circle(q - vec2(side * 2.6 + bob * side, -6.1), 0.48 + uShock * 0.1), GOLD, 0.12);
  }
  float head = ellipse(q, vec2(5.4, 5.6));
  paint(col, head, skin, 0.16);
  col = mix(col, mix(skin, vec3(1.0), 0.3), aa(head) * aa(circle(fract(q * 0.55) - 0.5, 0.11)) * 0.6);
  float big = 1.0 + uMood * 0.18 + uOver * 0.12 + uShock * 0.08;
  eye(col, p, fc + vec2(-2.05, -2.5), vec2(1.15, 1.4) * big, 0.5, blinkAt(0.23, 0.3), 0.14);
  eye(col, p, fc + vec2(2.05, -2.5), vec2(1.15, 1.4) * big, 0.5, blinkAt(0.23, 0.3), 0.14);
  float lift = uMood * 0.5 + uOver * 0.4;
  for (int i = 0; i < 2; i++) {
    float side = float(i) * 2.0 - 1.0;
    vec2 b = rot(side * (0.25 - uMood * 0.45)) * (q - vec2(side * 2.1, -4.35 - lift));
    col = mix(col, INK, aa(box(b, vec2(0.95, 0.16)) - 0.06));
  }
  col = mix(col, PINK, 0.7 * aa(min(circle(q - vec2(-3.6, 0.6), 0.7), circle(q - vec2(3.6, 0.6), 0.7))));
  float h = 0.5 + clamp(uMood, 0.0, 1.0) * 1.4 + uOver * 0.7 + sin(uTime * 18.0) * 0.08 * uOver * M;
  vec2 m = q - vec2(0.0, 1.5);
  float mouth = max(ellipse(m, vec2(2.6 + uOver * 0.3, h)), -m.y);
  paint(col, mouth, MOUTH, 0.16);
  float inside = aa(mouth);
  col = mix(col, CREAM, inside * step(m.y, 0.38) * step(0.1, fract(m.x * 1.05 + 0.5)));
  col = mix(col, PINK, inside * aa(circle(m - vec2(0.3, h + 0.1), 1.0)));
  if (uOver > 0.01) paint(col, circle(q - vec2(4.3, -2.8 + fract(uTime * 1.5) * 1.2), 0.3), CREAM, 0.08 * uOver);
  return col;
}

// ---- Act 3: a scrolling pattern city at dusk. Buildings have window faces; windows light up with the streak.
float building(float i, out float h, out float w) {
  h = 3.0 + hash(i * 3.1) * 4.5; w = 0.42 + hash(i * 7.7) * 0.12; return hash(i * 1.9);
}
vec3 cityScene(vec2 p) {
  // Sky: violet to pink, sliced into scrolling pattern bands.
  vec3 col = mix(C(110, 70, 200), C(255, 110, 170), smoothstep(1.0, 9.0, p.y));
  float band = floor(p.y * 1.25);
  float pat = fract(p.x * 0.9 + (mod(band, 2.0) * 2.0 - 1.0) * uTime * 0.3 * (1.0 + uHype * 2.0) * M);
  col = mix(col, mix(col, CREAM, 0.18), step(0.5, pat) * step(0.5, fract(p.y * 1.25)));
  // A moon with a face, top right, out of the peg rows.
  vec2 mc = vec2(8.4, 0.95);
  paint(col, circle(p - mc, 0.62 + uShock * 0.06), C(255, 238, 170), 0.08);
  critterFace(col, p - mc, 1.3, clamp(uMood + uOver, 0.0, 1.0));
  // Searchlights sweep in Overtime.
  for (int i = 0; i < 2; i++) {
    vec2 b = p - vec2(2.0 + float(i) * 6.0, 13.0);
    float t = sin(uTime * (1.2 + float(i) * 0.4) * (0.4 + M)) * 0.6 + (float(i) - 0.5) * 0.5;
    float beam = abs(dot(normalize(b), vec2(cos(t + 1.5708), sin(t + 1.5708))));
    col = mix(col, CREAM, uOver * 0.35 * smoothstep(0.08, 0.02, beam) * step(b.y, 0.0));
  }
  // Far skyline: flat violet blocks scrolling slowly, windows as dots.
  float sx = p.x + uTime * 0.25 * (1.0 + uHype) * M + uLook.x * 0.06;
  float fi = floor(sx / 0.8), fx = fract(sx / 0.8) - 0.5;
  float fh = 5.0 + hash(fi * 2.3) * 3.0;
  float far = max(abs(fx) - 0.42, fh - p.y);
  paint(col, far, C(150, 96, 200), 0.06);
  vec2 wc = vec2(fract(sx / 0.2), fract(p.y / 0.3));
  float lit = step(hash(floor(sx / 0.2) * 3.7 + floor(p.y / 0.3) * 1.3), 0.25 + uMood * 0.6 + uOver);
  col = mix(col, mix(C(200, 140, 230), GOLD, lit), aa(far) * aa(box(wc - 0.5, vec2(0.22, 0.2))) * 0.8);
  // Near street: tall buildings with faces, scrolling faster (parallax), bouncing on hits.
  float nx = p.x + uTime * 0.7 * (1.0 + uHype * 1.5 + uOver * 2.0) * M + uLook.x * 0.18;
  float ni = floor(nx / 1.6);
  for (int k = -1; k <= 1; k++) {
    float i = ni + float(k), h, w;
    float hue = building(i, h, w);
    vec3 wall = hue < 0.33 ? C(255, 140, 190) : hue < 0.66 ? C(180, 120, 240) : MINT;
    float top = 13.0 - h + abs(sin(uTime * 7.0 + i)) * uShock * 0.3 - abs(sin(uTime * 14.0 + i * 2.0)) * uOver * 0.25 * M;
    vec2 q = vec2(nx - (i + 0.5) * 1.6, p.y);
    float b = max(abs(q.x) - w * 1.6, top - q.y);
    paint(col, b, wall, 0.1);
    float inB = aa(b);
    // Window grid: cream when lit, plum when dark. More light up with the streak; Overtime strobes them.
    vec2 g = vec2(q.x / 0.32, (q.y - top) / 0.42);
    vec2 gc = fract(g) - 0.5;
    float on = step(hash(i * 11.0 + floor(g.x) * 5.3 + floor(g.y) * 2.9 + floor(uTime * 8.0 * M) * uOver), 0.2 + uMood * 0.7 + uOver * 0.3);
    float win = aa(box(gc, vec2(0.28, 0.26))) * step(0.9, q.y - top) * step(abs(q.x), w * 1.6 - 0.15);
    col = mix(col, mix(C(110, 60, 140), CREAM, on), inB * win * 0.9);
    // Roof face: two window-eyes that follow the ball and an awning mouth.
    vec2 f = vec2(q.x, q.y - top - 0.45);
    float open = clamp(uMood * 1.2 + uOver + uShock * 0.4, 0.0, 1.0);
    for (int e = 0; e < 2; e++) {
      vec2 ec = f - vec2((float(e) - 0.5) * 0.48, 0.0);
      paint(col, box(ec, vec2(0.16, 0.2 * blinkAt(0.2, hash(i)))), CREAM, 0.05);
      col = mix(col, mix(INK, wall, 0.35), aa(circle(ec - clamp(uLook - vec2((i + 0.5) * 1.6 - uTime * 0.7, top), -1.0, 1.0) * 0.06, 0.07)));
    }
    paint(col, ellipse(f - vec2(0.0, 0.42), vec2(0.22, 0.05 + 0.14 * open)), mix(MOUTH, PINK, 0.55), 0.04);
  }
  // Street with a scrolling crosswalk.
  paint(col, 12.2 - p.y, C(90, 50, 120), 0.08);
  col = mix(col, CREAM, step(12.45, p.y) * step(p.y, 12.6) * step(0.5, fract(nx * 1.5)) * 0.8);
  return col;
}

// ---- Act 4: a parade of creatures under a striped circus tent, with balloons.
vec3 paradeCreature(vec3 col, vec2 p, float i, float y0, float s, float speed, float dir) {
  float x = (i + 0.5) * 1.7 * s;
  float hop = abs(sin(uTime * (5.0 + uHype * 6.0 + uOver * 8.0) * (0.3 + M * 0.7) + i * 1.3)) * (0.25 + uShock * 0.4 + uOver * 0.3) * s;
  vec2 q = vec2(p.x * dir - x, p.y - y0 + hop);
  float kind = hash(i * 4.1);
  vec3 c = kind < 0.25 ? PINK : kind < 0.5 ? GOLD : kind < 0.75 ? MINT : C(200, 150, 255);
  float squash = 1.0 + (1.0 - hop / max(0.001, (0.25 + uShock * 0.4 + uOver * 0.3) * s)) * 0.12;
  vec2 b = q / vec2(squash, 1.0 / squash);
  float body = kind < 0.5 ? ellipse(b, vec2(0.55, 0.5) * s) : box(b, vec2(0.42, 0.55) * s) - 0.12 * s;
  // Legs, then body, then a party hat or ears.
  for (int l = 0; l < 2; l++) {
    float lx = (float(l) - 0.5) * 0.4 * s, swing = sin(uTime * 10.0 * M + i + float(l) * 3.14) * 0.1 * s;
    paint(col, box(q - vec2(lx + swing, 0.55 * s), vec2(0.07, 0.18) * s), c, 0.04 * s);
  }
  paint(col, body, c, 0.07 * s);
  if (kind > 0.5) {
    vec2 h = q - vec2(0.0, -0.78 * s);
    float hat = max(abs(h.x) - (0.22 * s - (h.y + 0.25 * s) * -0.7), abs(h.y) - 0.25 * s);
    paint(col, hat, kind < 0.75 ? PINK : GOLD, 0.05 * s);
  } else {
    paint(col, min(circle(q - vec2(-0.38, -0.45) * s, 0.16 * s), circle(q - vec2(0.38, -0.45) * s, 0.16 * s)), c, 0.05 * s);
  }
  critterFace(col, q - vec2(0.0, -0.05 * s), s, clamp(uMood * 1.3 + uOver + uShock * 0.5, 0.0, 1.0));
  return col;
}
vec3 paradeScene(vec2 p) {
  // Tent stripes fanning from the top, scalloped bunting, then confetti dots.
  vec2 t = p - vec2(5.0 + (uLook.x - 5.0) * 0.05, -3.0);
  float a = atan(t.x, t.y);
  vec3 col = mix(C(255, 150, 190), CREAM, step(0.5, fract(a * 6.0 + uTime * 0.03 * M)));
  col = mix(col, C(200, 150, 255), 0.25 * smoothstep(4.0, 13.0, p.y));
  for (int r = 0; r < 2; r++) {
    float y = 0.9 + float(r) * 1.1;
    float sx = p.x + uTime * (0.3 + float(r) * 0.2) * (1.0 + uHype) * M * (float(r) * 2.0 - 1.0);
    float flag = max(abs(fract(sx * 1.4) - 0.5) * 2.0 * 0.32 - (y + 0.38 - p.y) * 0.45, y - p.y);
    paint(col, flag, mod(floor(sx * 1.4), 2.0) < 1.0 ? GOLD : C(255, 96, 150), 0.04);
  }
  vec2 cf = fract(p * vec2(1.3, 1.0) + vec2(0.0, -uTime * 0.6 * M)) - 0.5;
  col = mix(col, mix(col, GOLD, 0.6), aa(box(rot(p.x * 3.0) * cf, vec2(0.07, 0.035))));
  // Balloons with faces drift up; more rise with the multiplier.
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    vec2 bc = vec2(1.2 + fk * 2.5 + sin(uTime * 0.7 + fk) * 0.4 * M, 13.5 - mod(uTime * (0.4 + uHype * 0.8) * (0.3 + M * 0.7) + fk * 3.7, 15.0));
    vec2 q = p - bc;
    col = mix(col, INK, aa(box(q - vec2(sin(q.y * 3.0) * 0.05, 0.9), vec2(0.015, 0.45))));
    paint(col, ellipse(q, vec2(0.45, 0.55)), k == 0 ? PINK : k == 1 ? MINT : k == 2 ? GOLD : C(200, 150, 255), 0.07);
    critterFace(col, q, 0.9, uShock);
  }
  // Two parade rows: a far one marching right, a near one marching left, faster with the multiplier.
  float far = 0.62, nearS = 1.0;
  float speedF = (0.5 + uHype * 1.5 + uOver * 3.0) * (0.25 + M * 0.75);
  float xf = p.x - uTime * speedF * 0.6;
  float iF = floor(xf / (1.7 * far));
  vec3 farCol = col;
  for (int k = -1; k <= 1; k++) farCol = paradeCreature(farCol, vec2(xf, p.y), iF + float(k), 5.4, far, speedF, 1.0);
  col = mix(col, farCol, 0.55); // far row is hazier
  paint(col, 11.9 - p.y, C(255, 200, 120), 0.08);
  col = mix(col, C(255, 150, 190), step(0.5, fract(p.x * 0.8 + uTime * speedF * 0.8)) * step(12.4, p.y) * 0.6);
  float xn = -p.x - uTime * speedF;
  float iN = floor(xn / 1.7);
  for (int k = -1; k <= 1; k++) col = paradeCreature(col, vec2(-xn, p.y), iN + float(k), 11.2, nearS, speedF, -1.0);
  return col;
}

vec3 titleScene(vec2 p) {
  vec2 d = p - vec2(5.0, 5.6);
  float r = length(d) + 0.001, a = atan(d.y, d.x);
  float u = a / TAU * 16.0 + uTime * 0.12 * M + 0.35 * sin(log(r) * 2.5 - uTime * M);
  float v = log(r) * 3.2 - uTime * 1.3 * (0.2 + M * 0.8);
  vec3 col = mix(C(255, 70, 150), GOLD, mod(floor(u) + floor(v), 2.0));
  col = mix(col, VIOLET, step(0.82, fract(v * 0.5)) * 0.85);
  return mix(col, CREAM, smoothstep(1.2, 0.2, r));
}

// Overtime: radial speed lines and a bouncing crowd behind the buckets.
void overtime(inout vec3 col, vec2 p) {
  vec2 d = p - vec2(5.0, 6.0);
  float a = atan(d.y, d.x), r = length(d);
  float lane = floor(a / TAU * 90.0);
  float streak = step(0.72, hash(lane + floor(uTime * 14.0 * M) * 7.0));
  col = mix(col, CREAM, uOver * streak * smoothstep(2.0, 6.5, r) * 0.6);
  float i = floor(p.x / 0.78);
  for (int k = -1; k <= 1; k++) {
    float n = i + float(k), h = hash(n * 3.3);
    vec2 q = p - vec2((n + 0.5) * 0.78, 12.35 - abs(sin(uTime * 9.0 * (0.3 + M * 0.7) + n * 1.7)) * 0.45 * uOver + (1.0 - uOver) * 1.5);
    paint(col, circle(q, 0.4), h < 0.33 ? PINK : h < 0.66 ? GOLD : MINT, 0.08);
    critterFace(col, q, 1.0, 0.8);
  }
  // Bucket walls.
  float post = 1.0e3;
  for (int k = 0; k <= 5; k++) post = min(post, box(p - vec2(float(k) * 2.0, 12.55), vec2(0.07, 0.45)));
  col = mix(col, INK, aa(post) * uOver);
}

void main() {
  vec2 p = vP;
  M = 1.0 - uCalm;
  vec3 col = uScene < 0.5 ? sunScene(p) : uScene < 1.5 ? critterScene(p) : uScene < 2.5 ? cityScene(p) :
    uScene < 3.5 ? paradeScene(p) : titleScene(p);
  if (uOver > 0.01) overtime(col, p);
  // Readability: desaturate, then squeeze the contrast of everything behind the peg rows towards a soft mauve, so
  // dark face features never compete with the pegs' ink outlines. Ink walls and a vignette frame the field.
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 0.8);
  float band = smoothstep(1.0, 2.2, p.y) * (1.0 - smoothstep(11.4, 12.4, p.y));
  col = mix(col, mix(C(128, 86, 132), col, 0.38), band * uDim);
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
    uShock: { value: 0 }, uDim: { value: 1 }, uCalm: { value: 0 }, uLook: { value: new THREE.Vector2(5, 6) },
  };
  constructor() {
    const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(13, 16), material);
    this.mesh.position.set(5, -6.5, -1);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }
}
