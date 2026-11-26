import * as THREE from 'three';

/** Scenes drawn by the backdrop shader. */
export const SCENE = { sun: 0, face: 1, title: 2 } as const;

const vertex = /* glsl */ `
varying vec2 vP;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vP = vec2(world.x, -world.y); // game coordinates, y down
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

// One fullscreen quad, one draw call: every parallax layer is evaluated per pixel.
const fragment = /* glsl */ `
uniform float uTime, uScene, uPal, uMood, uHype, uOver, uShock, uDim;
uniform vec2 uLook;
varying vec2 vP;
#define C(r, g, b) (vec3(r, g, b) / 255.0)
const vec3 INK = vec3(43.0, 21.0, 51.0) / 255.0;
const float TAU = 6.2831853;

float aa(float d) { float w = fwidth(d) * 0.8; return 1.0 - smoothstep(-w, w, d); }
float hash(float n) { return fract(sin(n) * 43758.5453); }
float circle(vec2 p, float r) { return length(p) - r; }
float ellipse(vec2 p, vec2 ab) { return (length(p / ab) - 1.0) * min(ab.x, ab.y); }
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
void paint(inout vec3 col, float d, vec3 c, float outline) {
  col = mix(col, INK, aa(d - outline));
  col = mix(col, c, aa(d));
}
vec2 gaze(vec2 c, float reach) {
  vec2 d = uLook - c;
  return d / (length(d) + 0.6) * reach;
}
void eye(inout vec3 col, vec2 p, vec2 c, vec2 size, float pupil, float blink, float outline) {
  vec2 q = p - c;
  float e = ellipse(q, vec2(size.x, size.y * blink));
  paint(col, e, C(255, 250, 240), outline);
  vec2 o = gaze(c, min(size.x, size.y) - pupil - outline);
  o += vec2(sin(uTime * 53.0), cos(uTime * 47.0)) * 0.05 * uOver; // frantic jitter
  float inside = aa(e);
  col = mix(col, INK, aa(circle(q - o, pupil * (1.0 - uOver * 0.35))) * inside);
  col = mix(col, vec3(1.0), aa(circle(q - o + vec2(pupil * 0.35, pupil * 0.4), pupil * 0.28)) * inside);
}

vec3 sunScene(vec2 p) {
  bool day = uPal < 0.5;
  vec3 r1 = day ? C(255, 214, 74) : C(255, 95, 162);
  vec3 r2 = day ? C(255, 128, 176) : C(120, 70, 230);
  vec3 sunC = day ? C(255, 238, 128) : C(255, 176, 72);
  vec3 h1 = day ? C(98, 222, 160) : C(70, 200, 210);
  vec3 h2 = day ? C(40, 160, 120) : C(48, 96, 190);
  float jit = uOver * 0.09;
  vec2 sc = vec2(5.0 + sin(uTime * 37.0) * jit + (uLook.x - 5.0) * 0.04, 5.6 + cos(uTime * 41.0) * jit);
  vec2 d = p - sc; float a = atan(d.y, d.x), r = length(d);
  float spin = uTime * (0.1 + uHype * 0.5 + uOver * 1.6);
  float w = fract(a / TAU * 14.0 + spin + 0.12 * sin(r * 0.9 - uTime * 2.0));
  vec3 col = mix(r1, r2, step(0.5, w));
  // Far layer: drifting polka dots.
  vec2 cell = fract((p + vec2(uTime * 0.25 - uLook.x * 0.03, uTime * 0.08)) * 0.85) - 0.5;
  col = mix(col, mix(col, vec3(1.0), 0.35), aa(circle(cell, 0.1)));
  // Mid layer: three clouds with dot eyes.
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 cc = vec2(mod(fi * 4.3 + uTime * (0.35 + fi * 0.12) - uLook.x * 0.08, 14.0) - 2.0, 1.5 + fi * 3.1);
    vec2 q = p - cc;
    float cd = min(min(circle(q, 0.55), circle(q - vec2(0.62, 0.15), 0.42)), circle(q + vec2(0.62, -0.15), 0.4));
    cd = min(cd, box(q - vec2(0.0, 0.3), vec2(0.95, 0.22)) - 0.05);
    paint(col, cd, C(255, 248, 236), 0.08);
    col = mix(col, INK, aa(min(circle(q - vec2(-0.2, 0.05), 0.07), circle(q - vec2(0.2, 0.05), 0.07))));
  }
  // The sun: wobbly rim, cheeks, eyes that follow the ball, a mouth that screams with the streak.
  float R = 2.3 + uShock * 0.15 + 0.1 * sin(a * 11.0 - uTime * (3.0 + uOver * 9.0));
  paint(col, r - R - 0.32, mix(r1, vec3(1.0), 0.45), 0.0);
  paint(col, r - R, sunC, 0.12);
  float blink = 1.0 - step(0.965, fract(uTime * 0.27)) * 0.9;
  float big = 1.0 + uMood * 0.25;
  col = mix(col, C(255, 120, 150), 0.75 * aa(min(circle(d - vec2(-1.45, 0.55), 0.36), circle(d - vec2(1.45, 0.55), 0.36))));
  eye(col, p, sc + vec2(-0.78, -0.5), vec2(0.42, 0.56) * big, 0.2, blink, 0.09);
  eye(col, p, sc + vec2(0.78, -0.5), vec2(0.42, 0.56) * big, 0.2, blink, 0.09);
  float lift = uMood * 0.25 + uOver * 0.2;
  col = mix(col, INK, aa(min(box(d - vec2(-0.8, -1.25 - lift), vec2(0.34, 0.07)), box(d - vec2(0.8, -1.25 - lift), vec2(0.34, 0.07)))));
  vec2 m = d - vec2(0.0, 0.85);
  float open = clamp(uMood * 1.5 + uOver, 0.0, 1.0);
  float smile = max(abs(length(m - vec2(0.0, -0.6)) - 0.8) - 0.09, -(m.y + 0.1));
  float mouthD = ellipse(m - vec2(0.0, 0.15), vec2(0.5 + open * 0.2, 0.16 + open * 0.5));
  if (open > 0.25) {
    paint(col, mouthD, C(170, 30, 66), 0.1);
    col = mix(col, C(255, 120, 150), aa(circle(m - vec2(0.0, 0.2 + open * 0.55), 0.38)) * aa(mouthD));
  } else col = mix(col, INK, aa(smile));
  // Near layers: rolling hills, the nearest with a scrolling checker.
  float hy1 = 9.9 + 0.45 * sin(p.x * 0.8 + uTime * 0.25 + uLook.x * 0.05);
  vec3 hc1 = mix(h1, h2, 0.45 * step(0.5, fract((p.x - p.y) * 1.2)));
  paint(col, hy1 - p.y, hc1, 0.1);
  float hy2 = 11.1 + 0.35 * sin(p.x * 1.3 - uTime * 0.5 - uLook.x * 0.12);
  float chk = mod(floor((p.x + uTime * 0.6 - uLook.x * 0.15) * 1.6) + floor(p.y * 1.6), 2.0);
  paint(col, hy2 - p.y, mix(h1, C(255, 250, 240), chk * 0.75), 0.1);
  return col;
}

vec3 faceScene(vec2 p) {
  bool mint = uPal < 0.5;
  vec3 skin = mint ? C(120, 226, 190) : C(255, 160, 92);
  vec3 bgA = mint ? C(255, 96, 150) : C(92, 116, 255);
  vec3 bgB = C(255, 214, 74);
  float s = fract((p.x + p.y) * 0.5 - uTime * (0.2 + uHype * 0.7 + uOver * 2.2));
  vec3 col = mix(bgA, bgB, step(0.5, s));
  vec2 cell = fract(p * 1.1 + vec2(0.0, uTime * 0.3)) - 0.5;
  col = mix(col, INK, 0.25 * aa(circle(cell, 0.07)));
  vec2 shake = vec2(sin(uTime * 43.0), cos(uTime * 39.0)) * 0.08 * uOver;
  vec2 fc = vec2(5.0 + (uLook.x - 5.0) * 0.05, 7.3 - uShock * 0.1) + shake;
  vec2 q = p - fc;
  // Antennae, then the head.
  float bob = sin(uTime * 3.0) * 0.2;
  for (int i = 0; i < 2; i++) {
    float side = float(i) * 2.0 - 1.0;
    vec2 tip = vec2(side * 2.6 + bob * side, -6.1);
    float stalk = box(vec2(q.x - side * 2.3 - (q.y + 5.4) * side * 0.2, q.y + 5.4), vec2(0.12, 0.9));
    paint(col, stalk, skin, 0.1);
    paint(col, circle(q - tip, 0.48), bgB, 0.12);
  }
  float head = ellipse(q, vec2(5.4, 5.6));
  paint(col, head, skin, 0.16);
  col = mix(col, mix(skin, vec3(1.0), 0.3), aa(head) * aa(circle(fract(q * 0.55) - 0.5, 0.11)) * 0.6);
  float blink = 1.0 - step(0.97, fract(uTime * 0.23)) * 0.9;
  float big = 1.0 + uMood * 0.18 + uOver * 0.12;
  eye(col, p, fc + vec2(-2.05, -2.5), vec2(1.15, 1.4) * big, 0.5, blink, 0.14);
  eye(col, p, fc + vec2(2.05, -2.5), vec2(1.15, 1.4) * big, 0.5, blink, 0.14);
  float lift = uMood * 0.5 + uOver * 0.4;
  for (int i = 0; i < 2; i++) {
    float side = float(i) * 2.0 - 1.0;
    vec2 b = q - vec2(side * 2.1, -4.35 - lift);
    float t = side * (0.25 - uMood * 0.45);
    b = mat2(cos(t), -sin(t), sin(t), cos(t)) * b;
    col = mix(col, INK, aa(box(b, vec2(0.95, 0.16)) - 0.06));
  }
  col = mix(col, C(255, 110, 150), 0.7 * aa(min(circle(q - vec2(-3.6, 0.6), 0.7), circle(q - vec2(3.6, 0.6), 0.7))));
  // D-shaped mouth: wider with the streak, enormous in Overtime.
  float h = 0.5 + clamp(uMood, 0.0, 1.0) * 1.4 + uOver * 0.7 + sin(uTime * 18.0) * 0.08 * uOver;
  vec2 m = q - vec2(0.0, 1.5);
  float mouth = max(ellipse(m, vec2(2.6 + uOver * 0.3, h)), -m.y);
  paint(col, mouth, C(150, 24, 60), 0.16);
  float inside = aa(mouth);
  col = mix(col, C(255, 250, 240), inside * step(m.y, 0.38) * step(0.1, fract(m.x * 1.05 + 0.5)));
  col = mix(col, C(255, 120, 150), inside * aa(circle(m - vec2(0.3, h + 0.1), 1.0)));
  if (uOver > 0.01) {
    float drop = circle(q - vec2(4.3, -2.8 + fract(uTime * 1.5) * 1.2), 0.3);
    paint(col, drop, C(130, 210, 255), 0.08 * uOver);
  }
  return col;
}

vec3 titleScene(vec2 p) {
  vec2 d = p - vec2(5.0, 5.6);
  float r = length(d) + 0.001, a = atan(d.y, d.x);
  float u = a / TAU * 16.0 + uTime * 0.12 + 0.35 * sin(log(r) * 2.5 - uTime);
  float v = log(r) * 3.2 - uTime * 1.3;
  float chk = mod(floor(u) + floor(v), 2.0);
  vec3 col = mix(C(255, 70, 150), C(255, 214, 74), chk);
  col = mix(col, C(110, 70, 230), step(0.82, fract(v * 0.5)) * 0.85);
  col = mix(col, C(255, 248, 236), smoothstep(1.2, 0.2, r));
  return col;
}

// Overtime: radial speed lines, a bouncing crowd, ink bucket posts.
void overtime(inout vec3 col, vec2 p) {
  vec2 d = p - vec2(5.0, 6.0);
  float a = atan(d.y, d.x), r = length(d);
  float lane = floor(a / TAU * 90.0);
  float streak = step(0.72, hash(lane + floor(uTime * 14.0) * 7.0));
  col = mix(col, C(255, 250, 240), uOver * streak * smoothstep(2.0, 6.5, r) * 0.75);
  float i = floor(p.x / 0.78);
  for (int k = -1; k <= 1; k++) {
    float n = i + float(k);
    vec2 c = vec2((n + 0.5) * 0.78, 12.35 - abs(sin(uTime * 9.0 + n * 1.7)) * 0.45 * uOver + (1.0 - uOver) * 1.5);
    vec2 q = p - c;
    vec3 hue = n == floor(n / 3.0) * 3.0 ? C(255, 140, 56) : n == floor(n / 3.0) * 3.0 + 1.0 ? C(92, 200, 255) : C(200, 120, 255);
    paint(col, circle(q, 0.4), hue, 0.08);
    col = mix(col, INK, aa(min(circle(q - vec2(-0.13, -0.08), 0.06), circle(q - vec2(0.13, -0.08), 0.06))));
    col = mix(col, C(150, 24, 60), aa(ellipse(q - vec2(0.0, 0.15), vec2(0.13, 0.1 + 0.06 * sin(uTime * 20.0 + n)))));
  }
  float post = 1.0e3;
  for (int k = 0; k <= 5; k++) post = min(post, box(p - vec2(float(k) * 2.0, 12.6), vec2(0.07, 0.4)));
  col = mix(col, INK, aa(post) * uOver);
}

void main() {
  vec2 p = vP;
  vec3 col = uScene < 0.5 ? sunScene(p) : uScene < 1.5 ? faceScene(p) : titleScene(p);
  if (uOver > 0.01) overtime(col, p);
  // Readability: less saturation everywhere, a dimmed ink band behind the pegs, ink walls.
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 0.78);
  float band = smoothstep(0.6, 2.0, p.y) * (1.0 - smoothstep(11.3, 12.6, p.y));
  col = mix(col, mix(INK, col, 0.62), band * uDim);
  col = mix(col, INK, aa(min(p.x - 0.1, 9.9 - p.x)));
  vec2 v = (p - vec2(5.0, 6.5)) / vec2(5.2, 6.7);
  col *= 1.0 - 0.35 * smoothstep(0.7, 1.4, dot(v, v));
  gl_FragColor = vec4(col, 1.0);
}`;

/** The unhinged background: a single procedurally shaded quad behind the field. */
export class Backdrop {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uTime: { value: 0 }, uScene: { value: 0 }, uPal: { value: 0 }, uMood: { value: 0 }, uHype: { value: 0 },
    uOver: { value: 0 }, uShock: { value: 0 }, uDim: { value: 1 }, uLook: { value: new THREE.Vector2(5, 6) },
  };
  constructor() {
    const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(13, 16), material);
    this.mesh.position.set(5, -6.5, -1);
    this.mesh.frustumCulled = false;
  }
}
