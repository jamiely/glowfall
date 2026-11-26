import * as THREE from 'three';
import { PEG_HUE_GLSL } from './palette';

const vertex = /* glsl */ `
attribute vec4 aData; // colour index (5 = ball), lit, flash, seed
attribute float aLen; // capsule half-length in radius units (0 = circle)
varying vec2 vQ;
varying vec4 vData;
varying float vLen;
void main() {
  const float pad = 1.65;
  vQ = position.xy * vec2(aLen + pad, pad);
  vData = aData; vLen = aLen;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(vQ, 0.0, 1.0);
}`;

/*
 * Pegs, bricks and the ball in one instanced draw call. A piece is a flat disc or capsule with a thick ink outline
 * and a face. Unlit: calm dot eyes. Lit: cream inside a ring of its own colour, screaming. Oranges are angry, with a
 * cream sticker edge, so they are always the targets.
 */
const fragment = /* glsl */ `
uniform float uTime, uCalm;
varying vec2 vQ;
varying vec4 vData;
varying float vLen;
const vec3 INK = vec3(43.0, 21.0, 51.0) / 255.0;
const vec3 CREAM = vec3(255.0, 246.0, 222.0) / 255.0;
const vec3 MOUTH = vec3(196.0, 34.0, 72.0) / 255.0;
float aa(float d) { float w = fwidth(d) * 0.75; return 1.0 - smoothstep(-w, w, d); }
float ellipse(vec2 p, vec2 ab) { return (length(p / ab) - 1.0) * min(ab.x, ab.y); }
${PEG_HUE_GLSL}
void main() {
  vec2 q = vec2(vQ.x, -vQ.y); // y down, like the field
  float idx = vData.x, lit = vData.y, flash = vData.z, seed = vData.w;
  bool orange = idx > 0.5 && idx < 1.5, steel = idx > 3.5 && idx < 4.5, ball = idx > 4.5;
  float r = length(vec2(max(abs(q.x) - vLen, 0.0), q.y));
  float outline = ball ? 0.34 : orange ? 0.34 : 0.26;
  float sticker = 1.0 + outline + (orange ? 0.2 : 0.0);
  if (r > sticker + 0.08) discard;
  vec3 col = mix(CREAM, INK, aa(r - 1.0 - outline));
  float alpha = aa(r - sticker);
  if (ball) {
    col = mix(col, vec3(1.0), aa(r - 1.0));
    col = mix(col, CREAM, aa(length(q - vec2(0.3, 0.32)) - 0.5) * 0.8);
    gl_FragColor = vec4(col, alpha);
    return;
  }
  vec3 base = pegHue(idx);
  col = mix(col, base, aa(r - 1.0));
  if (lit > 0.5) col = mix(col, CREAM, aa(r - 0.7));        // coloured ring keeps the peg's identity
  else col = mix(col, mix(base, vec3(1.0), 0.45), aa(length(q - vec2(-0.38 - vLen * 0.8, -0.42)) - 0.22)); // shine
  col = mix(col, vec3(1.0), smoothstep(0.55, 0.9, flash) * aa(r - 1.0));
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
  } else if (steel) {
    for (int i = 0; i < 2; i++) col = mix(col, INK, aa(max(abs(f.x - (float(i) * 0.7 - 0.35)) - 0.17, abs(f.y + 0.18) - 0.06)));
    col = mix(col, INK, aa(max(abs(f.x) - 0.26, abs(f.y - 0.32) - 0.05)));
  } else {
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
    col = mix(col, INK, aa(max(abs(length(f - vec2(0.0, 0.1)) - 0.28) - 0.05, 0.12 - f.y)));
  }
  gl_FragColor = vec4(col, alpha);
}`;

/** One instanced mesh for every peg, brick and ball. */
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
      uniforms: { uTime: { value: 0 }, uCalm: { value: 0 } } });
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
