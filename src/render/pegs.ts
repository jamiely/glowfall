import * as THREE from 'three';
import { PEG_HUE_GLSL } from './theme';

const vertex = /* glsl */ `
attribute vec4 aData; // colour index (5 = ball), lit, flash, peg seed / ball type
attribute float aLen; // capsule half-length in radius units (0 = round candy)
varying vec2 vQ;
varying vec4 vData;
varying float vLen;
void main() {
  const float pad = 1.9;
  vQ = position.xy * vec2(aLen + pad, pad);
  vData = aData; vLen = aLen;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(vQ, 0.0, 1.0);
}`;

/*
 * Every candy, candy stick and the comet in one instanced draw call. Each candy is a flat shape (signed distance, in
 * units of the physics radius) with a thick ink outline and a face:
 *   mint (blue): a swirled disc;  bonbon (orange): a wrapped sweet with twists, a thick outline, a cream sticker edge
 *   and angry brows, so it is always the target;  jellybean (purple);  gumdrop (green): a sugared dome;
 *   rock candy (steel): a faceted crystal;  candy stick (brick): a striped capsule.
 * Lit candies turn cream inside a ring of their own colour and scream.
 */
const fragment = /* glsl */ `
uniform float uTime, uCalm, uPower;
varying vec2 vQ;
varying vec4 vData;
varying float vLen;
const vec3 INK = vec3(43.0, 21.0, 51.0) / 255.0;
const vec3 CREAM = vec3(255.0, 246.0, 222.0) / 255.0;
const vec3 MOUTH = vec3(196.0, 34.0, 72.0) / 255.0;
const float TAU = 6.2831853;
float aa(float d) { float w = fwidth(d) * 0.75; return 1.0 - smoothstep(-w, w, d); }
float ellipse(vec2 p, vec2 ab) { return (length(p / ab) - 1.0) * min(ab.x, ab.y); }
float hexagon(vec2 p, float r) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y) - r; }
${PEG_HUE_GLSL}
float shape(vec2 q, float idx) {
  if (vLen > 0.0) return length(vec2(max(abs(q.x) - vLen, 0.0), q.y)) - 1.0;
  if (idx > 0.5 && idx < 1.5) { // bonbon: round sweet plus two twisted wrapper ends
    float x = abs(q.x);
    float twist = max(max(abs(q.y) - (x - 0.72) * 0.85, x - 1.42), 0.72 - x);
    return min(length(q) - 0.92, twist);
  }
  if (idx > 1.5 && idx < 2.5) return ellipse(q + vec2(0.0, 0.12 * (1.0 - q.x * q.x)), vec2(1.12, 0.8)); // jellybean
  if (idx > 2.5 && idx < 3.5) return max(length(q - vec2(0.0, 0.12)) - 1.0, q.y - 0.78);                   // gumdrop
  if (idx > 3.5 && idx < 4.5) return hexagon(q, 0.9);                                                         // rock candy
  return length(q) - 1.0;
}
void main() {
  vec2 q = vec2(vQ.x, -vQ.y); // y down, like the field
  float idx = vData.x, lit = vData.y, flash = vData.z, seed = vData.w;
  bool orange = idx > 0.5 && idx < 1.5 && vLen == 0.0, ball = idx > 4.5;
  if (ball) {
    // Comet head: cream with a four-point star glint.
    float r = length(q);
    if (r > 1.45) discard;
    vec3 col = mix(INK, vec3(1.0), aa(r - 1.0));
    // Ball type in aData.w: comet, jawbreaker, bouncy, sprinkle, taffy, splitter.
    float pattern = 0.0;
    vec3 candy = CREAM;
    if (seed > 0.5 && seed < 1.5) { candy = vec3(0.5, 0.85, 0.7); pattern = step(0.5, fract(r * 4.0)); }
    else if (seed < 2.5 && seed > 1.5) { candy = vec3(1.0, 0.3, 0.6); pattern = 1.0 - smoothstep(0.12, 0.2, abs(q.y + q.x * 0.4)); }
    else if (seed < 3.5 && seed > 2.5) { candy = vec3(1.0); pattern = step(length(fract(q * 2.5) - 0.5), 0.18); }
    else if (seed < 4.5 && seed > 3.5) { candy = vec3(0.75, 0.5, 1.0); pattern = step(0.5, fract(q.x * 2.0 + q.y + sin(q.y * 4.0) * 0.3)); }
    else if (seed > 4.5) { candy = vec3(1.0, 0.65, 0.3); pattern = step(0.5, fract(atan(q.y, q.x) / TAU * 3.0)); }
    if (seed > 0.5) col = mix(col, mix(candy, seed > 2.5 && seed < 3.5 ? vec3(1.0, 0.3, 0.6) : CREAM, pattern * 0.8), aa(r - 1.0));
    col = mix(col, vec3(1.0), aa(length(q - vec2(-0.35, -0.4)) - 0.18) * 0.8);
    vec2 s = abs(q - vec2(-0.2, -0.2));
    float star = min(max(s.x * 4.0, s.y) , max(s.x, s.y * 4.0)) - 0.42;
    col = mix(col, vec3(1.0, 0.86, 0.45), aa(star) * aa(r - 1.0));
    gl_FragColor = vec4(col, aa(r - 1.34));
    return;
  }
  float d = shape(q, idx);
  float outline = orange ? 0.32 : 0.24;
  float sticker = outline + (orange ? 0.2 : 0.0);
  if (d > sticker + 0.08) discard;
  vec3 base = pegHue(idx);
  vec3 col = mix(CREAM, INK, aa(d - outline));
  col = mix(col, base, aa(d));
  if (lit > 0.5) col = mix(col, CREAM, aa(d + 0.3)); // a ring of its own colour keeps the candy's identity
  else {
    // Candy patterns, kept light so the hue still reads at a glance.
    vec3 light = mix(base, vec3(1.0), 0.32);
    float a = atan(q.y, q.x), r = length(q);
    float pattern = 0.0;
    if (vLen > 0.0) pattern = step(0.5, fract((q.x - q.y) * 0.9));                                     // stick stripes
    else if (idx < 0.5) pattern = step(0.62, fract(a / TAU * 6.0 + r * 0.45)) * step(r, 0.88);            // mint swirl
    else if (orange) pattern = step(0.72, abs(q.x)) * step(0.5, fract(q.y * 3.0 + q.x * 1.5));          // wrapper folds
    else if (idx > 2.5 && idx < 3.5) pattern = step(length(fract(q * 2.6 + seed) - 0.5), 0.1);           // gumdrop sugar
    else if (idx > 3.5) pattern = step(0.5, fract(a / TAU * 6.0 + 0.083)) * 0.7;                         // crystal facets
    col = mix(col, light, pattern * aa(d + 0.06));
    col = mix(col, mix(base, vec3(1.0), 0.6), aa(length(q - vec2(-0.38 - vLen * 0.8, -0.42)) - 0.18)); // shine
  }
  // Static cream/ink sugar topping above the face; no new motion or flashes in calm mode.
  if (idx > 2.5 && idx < 3.5 && lit < 0.5) {
    vec2 t = q - vec2(0.0, -0.62);
    float icon;
    if (uPower < 0.5) icon = min(length(t - vec2(0.21, 0.0)), length(t + vec2(0.21, 0.0))) - 0.17;
    else if (uPower < 1.5) icon = max(abs(t.x) - 0.36, abs(t.y) - 0.17 - 0.09 * cos(t.x * 18.0));
    else if (uPower < 2.5) icon = max(abs(t.x) + t.y - 0.22, -t.y - 0.2);
    else if (uPower < 3.5) icon = max(abs(length(t) - 0.25) - 0.06, -cos(atan(t.y, t.x) * 6.0));
    else if (uPower < 4.5) icon = ellipse(t + vec2(0.08 * sin(t.y * 9.0), 0.0), vec2(0.18, 0.32));
    else if (uPower < 5.5) icon = max(abs(length(t) - 0.25) - 0.09, -t.y - 0.05);
    else if (uPower < 6.5) icon = length(t) - 0.29;
    else icon = ellipse(t, vec2(0.38, 0.18));
    col = mix(col, INK, aa(icon - 0.055));
    col = mix(col, CREAM, aa(icon));
  }
  // Hit cue. Wild: a white flash. Calm: no flash; the outline turns gold while the candy swells (stage.ts).
  if (uCalm > 0.5) col = mix(col, vec3(1.0, 0.84, 0.29), step(0.05, flash) * aa(d - outline) * (1.0 - aa(d)));
  else col = mix(col, vec3(1.0), smoothstep(0.55, 0.9, flash) * aa(d));
  vec2 f = q - vec2(0.0, 0.05);
  if (lit > 0.5) {
    for (int i = 0; i < 2; i++) {
      vec2 e = f - vec2(float(i) * 0.7 - 0.35, -0.3);
      col = mix(col, INK, aa(length(e) - 0.2));
      col = mix(col, CREAM, aa(length(e) - 0.11));
      col = mix(col, INK, aa(length(e) - 0.055));
    }
    float wob = 0.04 * sin(uTime * 30.0 + seed * 6.0) * (1.0 - uCalm);
    float m = ellipse(f - vec2(0.0, 0.32), vec2(0.26 + wob, 0.3 - wob));
    col = mix(col, INK, aa(m - 0.05));
    col = mix(col, MOUTH, aa(m + 0.05));
  } else if (idx > 3.5) {
    // Rock candy: unbothered, flat lid eyes and a flat mouth.
    for (int i = 0; i < 2; i++) col = mix(col, INK, aa(max(abs(f.x - (float(i) * 0.7 - 0.35)) - 0.17, abs(f.y + 0.18) - 0.06)));
    col = mix(col, INK, aa(max(abs(f.x) - 0.26, abs(f.y - 0.32) - 0.05)));
  } else {
    float blink = step(0.97, fract(uTime * 0.31 + seed));
    for (int i = 0; i < 2; i++) {
      vec2 e = f - vec2(float(i) * 0.66 - 0.33, -0.12);
      float de = blink > 0.5 ? max(abs(e.x) - 0.13, abs(e.y) - 0.035) : length(e / vec2(1.0, 1.3)) - 0.12;
      col = mix(col, INK, aa(de));
      if (orange) {
        vec2 b = e - vec2(0.0, -0.3);
        float t = (float(i) - 0.5) * -0.9;
        b = mat2(cos(t), -sin(t), sin(t), cos(t)) * b;
        col = mix(col, INK, aa(max(abs(b.x) - 0.18, abs(b.y) - 0.05)));
      }
    }
    col = mix(col, INK, aa(max(abs(length(f - vec2(0.0, 0.1)) - 0.28) - 0.05, 0.12 - f.y)));
  }
  gl_FragColor = vec4(col, aa(d - sticker));
}`;

/** One instanced mesh for every candy, candy stick and comet. */
export class Pieces {
  readonly mesh: THREE.InstancedMesh;
  readonly material: THREE.ShaderMaterial;
  private data: THREE.InstancedBufferAttribute;
  private len: THREE.InstancedBufferAttribute;
  private dummy = new THREE.Object3D();
  count = 0;
  constructor(capacity: number) {
    const geometry = new THREE.PlaneGeometry(2, 2);
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.len = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    for (const a of [this.data, this.len]) a.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aData', this.data);
    geometry.setAttribute('aLen', this.len);
    this.material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCalm: { value: 0 }, uPower: { value: 0 } } });
    this.mesh = new THREE.InstancedMesh(geometry, this.material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }
  /** Adds one piece at field position (x, y down), `angle` in field space, scaled by radius and squash (sx, sy). */
  add(x: number, y: number, radius: number, angle: number, sx: number, sy: number, index: number, lit: boolean, flash: number, seed: number, len = 0) {
    const i = this.count++;
    this.dummy.position.set(x, -y, 0.1);
    this.dummy.rotation.set(0, 0, -angle);
    this.dummy.scale.set(radius * sx, radius * sy, 1);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.data.setXYZW(i, index, lit ? 1 : 0, flash, seed);
    this.len.setX(i, len);
  }
  begin() { this.count = 0; }
  end() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true; this.len.needsUpdate = true;
  }
}
