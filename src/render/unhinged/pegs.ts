import * as THREE from 'three';
import type { Color } from '../../levels';

export const INK = 0x2b1533;
export const TOON: Record<Color, number> = { blue: 0x3fb4ff, orange: 0xff7a1a, purple: 0xb46bff, green: 0x7ee84a, steel: 0x8d95a8 };
export const COLOR_INDEX: Record<Color, number> = { blue: 0, orange: 1, purple: 2, green: 3, steel: 4 };

const vertex = /* glsl */ `
attribute vec4 aData; // colour index, lit, flash, seed
varying vec2 vQ;
varying vec4 vData;
void main() {
  vQ = position.xy;
  vData = aData;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`;

// A peg is a flat disc with a thick ink outline and a face. Unlit: sleepy. Lit: cream, screaming.
const fragment = /* glsl */ `
uniform float uTime;
varying vec2 vQ;
varying vec4 vData;
const vec3 INK = vec3(43.0, 21.0, 51.0) / 255.0;
const vec3 CREAM = vec3(255.0, 246.0, 222.0) / 255.0;
float aa(float d) { float w = fwidth(d) * 0.75; return 1.0 - smoothstep(-w, w, d); }
float ellipse(vec2 p, vec2 ab) { return (length(p / ab) - 1.0) * min(ab.x, ab.y); }
vec3 hue(float i) {
  return i < 0.5 ? vec3(63.0, 180.0, 255.0) / 255.0 : i < 1.5 ? vec3(255.0, 122.0, 26.0) / 255.0 :
    i < 2.5 ? vec3(180.0, 107.0, 255.0) / 255.0 : i < 3.5 ? vec3(126.0, 232.0, 74.0) / 255.0 : vec3(141.0, 149.0, 168.0) / 255.0;
}
void main() {
  vec2 q = vQ; q.y = -q.y; // y down, like the field
  float idx = vData.x, lit = vData.y, flash = vData.z, seed = vData.w;
  bool orange = idx > 0.5 && idx < 1.5, steel = idx > 3.5;
  float r = length(q);
  float outline = orange ? 0.34 : 0.26;
  float sticker = 1.0 + outline + (orange ? 0.2 : 0.0); // only targets get a cream sticker edge
  if (r > sticker + 0.08) discard;
  vec3 base = hue(idx);
  vec3 col = mix(CREAM, INK, aa(r - 1.0 - outline)); // ink outline, then a cream sticker edge
  float alpha = aa(r - sticker);
  if (lit > 0.5) {
    col = mix(col, base, aa(r - 1.0));          // coloured rim keeps the peg's identity
    col = mix(col, CREAM, aa(r - 0.74));
  } else {
    col = mix(col, base, aa(r - 1.0));
    col = mix(col, mix(base, vec3(1.0), 0.45), aa(length(q - vec2(-0.38, -0.42)) - 0.22)); // shine
  }
  if (flash > 0.6) col = mix(col, vec3(1.0), aa(r - 1.0));
  vec2 f = q - vec2(0.0, 0.05);
  if (lit > 0.5) {
    // Shocked: wide eyes, tiny pupils, huge open mouth.
    for (int i = 0; i < 2; i++) {
      vec2 e = f - vec2(float(i) * 0.7 - 0.35, -0.3);
      col = mix(col, INK, aa(length(e) - 0.2));
      col = mix(col, CREAM, aa(length(e) - 0.11));
      col = mix(col, INK, aa(length(e) - 0.055));
    }
    float wob = 0.04 * sin(uTime * 30.0 + seed * 6.0);
    float m = ellipse(f - vec2(0.0, 0.32), vec2(0.26 + wob, 0.32 - wob));
    col = mix(col, INK, aa(m - 0.05));
    col = mix(col, vec3(196.0, 34.0, 72.0) / 255.0, aa(m + 0.05));
  } else if (steel) {
    // Unbothered: flat lid eyes, flat mouth.
    for (int i = 0; i < 2; i++) col = mix(col, INK, aa(max(abs(f.x - (float(i) * 0.7 - 0.35)) - 0.17, abs(f.y + 0.18) - 0.06)));
    col = mix(col, INK, aa(max(abs(f.x) - 0.26, abs(f.y - 0.32) - 0.05)));
  } else {
    // Unlit: eyes as dots that blink now and then; oranges look eager with brows.
    float blink = step(0.97, fract(uTime * 0.31 + seed));
    for (int i = 0; i < 2; i++) {
      vec2 e = f - vec2(float(i) * 0.66 - 0.33, -0.12);
      float d = blink > 0.5 ? max(abs(e.x) - 0.13, abs(e.y) - 0.035) : length(e / vec2(1.0, 1.3)) - 0.12;
      col = mix(col, INK, aa(d));
      if (orange) {
        vec2 b = e - vec2(0.0, -0.3);
        float t = (float(i) - 0.5) * -0.9;
        b = mat2(cos(t), -sin(t), sin(t), cos(t)) * b;
        col = mix(col, INK, aa(max(abs(b.x) - 0.18, abs(b.y) - 0.05)));
      }
    }
    float smile = max(abs(length(f - vec2(0.0, 0.1)) - 0.28) - 0.05, 0.12 - f.y);
    col = mix(col, INK, aa(smile));
  }
  gl_FragColor = vec4(col, alpha);
}`;

/** All pegs in one instanced draw call. */
export function makePegMesh(capacity: number) {
  const geometry = new THREE.PlaneGeometry(3.2, 3.2);
  const data = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  data.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aData', data);
  const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, transparent: true, uniforms: { uTime: { value: 0 } } });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return { mesh, data, material };
}
