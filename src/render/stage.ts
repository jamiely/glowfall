import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AIM, FIELD, PHYSICS, RULES, VIEW } from '../config';
import type { Color, Peg } from '../levels';
import type { GameCore, Cue } from '../game';
import { Physics } from '../sim/physics';
import { Backdrop, SCENE } from './unhinged/backdrop';
import { COLOR_INDEX, INK, TOON, makePegMesh } from './unhinged/pegs';
import { makeCatcher as toonCatcher, makeLauncher as toonLauncher } from './unhinged/characters';
import { Stamps } from './unhinged/stamps';

/** Prototype art direction, behind ?style=unhinged. Everything else renders exactly as before. */
export const UNHINGED = typeof location !== 'undefined' && new URLSearchParams(location.search).get('style') === 'unhinged';

const COLORS: Record<Color, number> = { blue: 0x24cae5, orange: 0xff922e, purple: 0xc27aff, green: 0x9ffb64, steel: 0x627a92 };
const material = (color: number) => new THREE.MeshBasicMaterial({ color });
const circle = new THREE.CircleGeometry(1, 24);
const ring = new THREE.RingGeometry(0.81, 1, 32);
interface Spark { mesh: THREE.Mesh; vx: number; vy: number; life: number }

/** Orthographic neon stage. Rendering reads core state but never changes it. */
export class Stage {
  readonly renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-5.15, 5.15, 6.695, -6.695, 0.1, 100);
  private composer: EffectComposer;
  private pegs = new THREE.InstancedMesh(circle, material(0xffffff), 200);
  private rims = new THREE.InstancedMesh(ring, material(0xffffff), 200);
  private bricks = new THREE.Group();
  private balls = new Map<number, THREE.Mesh>();
  private trails = new Map<number, { x: number; y: number; radius: number }[]>();
  private trail = new THREE.InstancedMesh(circle, material(0xffffff), 160);
  private launcher = new THREE.Group();
  private catcher = new THREE.Group();
  private buckets = new THREE.Group();
  private bucketLabels: HTMLDivElement[] = [];
  private guide = new THREE.InstancedMesh(circle, material(0x8fc7d5), 160);
  private guideTime = -1;
  private guideAngle = 100;
  private sparks: Spark[] = [];
  private labels: { el: HTMLDivElement; x: number; y: number; life: number }[] = [];
  private flash = new Map<number, number>();
  private pegLevel?: Peg[];
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private lastTime = 0;
  private shake = 0;
  private fireworks = 0;
  private nextFirework = 0;
  private observer: ResizeObserver;
  private backdrop?: Backdrop;
  private toon?: ReturnType<typeof makePegMesh>;
  private stamps?: Stamps;
  private mood = 0;
  private shock = 0;
  private wasOvertime = false;
  private lastHits = 0;

  constructor(private root: HTMLElement) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.scene.background = new THREE.Color(0x050b19);
    root.append(this.renderer.domElement);
    this.camera.position.set(5, -6.5, 20);
    this.camera.lookAt(5, -6.5, 0);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (!UNHINGED) this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(800, 1040), VIEW.bloomStrength, VIEW.bloomRadius, VIEW.bloomThreshold));
    this.composer.addPass(new OutputPass());
    for (const mesh of [this.pegs, this.rims, this.trail, this.guide]) mesh.frustumCulled = false;
    this.scene.add(this.pegs, this.rims, this.bricks, this.trail, this.launcher, this.catcher, this.buckets, this.guide);
    this.pegs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rims.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.makeField();
    if (UNHINGED) this.makeUnhinged();
    else { this.makeLauncher(); this.makeCatcher(); }
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(root);
    this.resize();
  }
  private resize() {
    const { width, height } = this.root.getBoundingClientRect();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
  }
  private line(points: number[][], color: number, parent: THREE.Object3D = this.scene) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(([x, y, z]) => new THREE.Vector3(x, -y!, z ?? 0)));
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }));
    parent.add(line);
  }
  private makeUnhinged() {
    document.documentElement.dataset.style = 'unhinged';
    this.scene.background = new THREE.Color(INK);
    this.backdrop = new Backdrop();
    this.toon = makePegMesh(200);
    this.stamps = new Stamps(this.root);
    this.pegs.visible = this.rims.visible = false;
    this.scene.add(this.backdrop.mesh, this.toon.mesh);
    this.launcher.add(toonLauncher());
    this.launcher.position.set(FIELD.launcherX, -FIELD.launcherY, 0.2);
    this.catcher.add(toonCatcher(PHYSICS.catcherWidth));
    (this.trail.material as THREE.MeshBasicMaterial).transparent = true;
    (this.trail.material as THREE.MeshBasicMaterial).opacity = 0.8;
  }
  /** Backdrop scene per act: sun (1), big face (2), dusk sun (3), orange face (4); the title has its own. */
  private updateUnhinged(core: GameCore, realTime: number, dt: number) {
    const state = core.rules, u = this.backdrop!.uniforms;
    const act = state.level.act;
    const title = state.phase === 'title';
    u.uScene.value = title ? SCENE.title : act % 2 ? SCENE.sun : SCENE.face;
    u.uPal.value = act > 2 ? 1 : 0;
    u.uDim.value = title ? 0.2 : 1;
    u.uTime.value = realTime;
    this.toon!.material.uniforms.uTime!.value = realTime;
    const flying = state.phase === 'flight';
    const hits = flying ? state.hitOrder.length : 0;
    if (hits > this.lastHits) this.shock = 1;
    this.lastHits = hits;
    this.stamps!.hits(hits, state.overtime);
    const target = flying ? Math.min(1, hits / 12) : state.phase === 'clearing' ? 1 : 0;
    this.mood += (target - this.mood) * Math.min(1, dt * (target > this.mood ? 6 : 1.5));
    this.shock = Math.max(0, this.shock - dt * 4);
    u.uMood.value = this.mood;
    u.uShock.value = this.shock;
    u.uHype.value = (state.multiplier - 1) / 9;
    const over = state.overtime && flying;
    u.uOver.value += ((over ? 1 : 0) - u.uOver.value) * Math.min(1, dt * 5);
    if (over && !this.wasOvertime) this.stamps!.overtime();
    if (!over) this.stamps!.hideCutin();
    this.wasOvertime = over;
    const ball = core.physics.balls[0];
    const look = ball ? [ball.x, ball.y] : [FIELD.launcherX + Math.sin(core.angle) * 3, FIELD.launcherY + Math.cos(core.angle) * 3];
    u.uLook.value.lerp(new THREE.Vector2(look[0], look[1]), Math.min(1, dt * 8));
    // Catcher waddles; launcher puffs when it fires.
    this.catcher.rotation.z = Math.sin(realTime * 9) * 0.06;
  }
  private makeField() {
    // A quiet star lattice: no image assets and no random draws from the game's RNG.
    const stars: THREE.Vector3[] = [];
    for (let y = 0.4; y < 13; y += 0.55) for (let x = 0.35; x < 10; x += 0.55) stars.push(new THREE.Vector3(x, -y, -0.3));
    if (!UNHINGED) {
      this.scene.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(stars),
        new THREE.PointsMaterial({ color: 0x112337, size: 1.2, sizeAttenuation: false })));
      this.line([[0.12, 0.2], [0.12, 12.8]], 0x244056);
      this.line([[9.88, 0.2], [9.88, 12.8]], 0x244056);
      this.line([[0.12, 0.2], [2.8, 0.2]], 0x244056);
      this.line([[7.2, 0.2], [9.88, 0.2]], 0x244056);
      this.line([[0.12, 12.8], [9.88, 12.8]], 0x244056);
    }
    for (let i = 0; i < 5; i++) {
      if (!UNHINGED) this.line([[i * 2 + 0.08, 12.1], [i * 2 + 0.08, 12.95], [(i + 1) * 2 - 0.08, 12.95], [(i + 1) * 2 - 0.08, 12.1]], i === 2 ? 0xffc771 : 0x9b66d1, this.buckets);
      const label = document.createElement('div');
      label.className = `bucket-label${i === 2 ? ' jackpot' : ''}`;
      label.textContent = `${RULES.bucketPays[i]! / 1000}K`;
      label.style.left = `${(i * 2 + 1) * 10}%`;
      this.root.append(label); this.bucketLabels.push(label);
    }
  }
  private makeLauncher() {
    const barrel = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.64), material(0xc5f5ff));
    barrel.position.set(0, -0.34, 0.3); this.launcher.add(barrel);
    this.line([[-0.19, 0.54], [0, 0.76], [0.19, 0.54]], 0xc5f5ff, this.launcher);
    const hub = new THREE.Mesh(ring, material(0x79dcea)); hub.scale.setScalar(0.22); this.launcher.add(hub);
    this.launcher.position.set(FIELD.launcherX, -FIELD.launcherY, 0.2);
  }
  private makeCatcher() {
    this.line([[-PHYSICS.catcherWidth / 2, -0.17], [-0.68, 0.15], [0.68, 0.15], [PHYSICS.catcherWidth / 2, -0.17]], 0x75f5da, this.catcher);
    this.line([[-0.6, 0.23], [0.6, 0.23]], 0x24584f, this.catcher);
  }
  private instance(mesh: THREE.InstancedMesh, index: number, x: number, y: number, radius: number, color: number, z = 0, squash = 0) {
    this.dummy.position.set(x, -y, z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(radius * (1 + squash * 0.4), radius * (1 - squash * 0.3), radius);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
    mesh.setColorAt(index, this.color.setHex(color));
  }
  private buildBricks(pegs: Peg[]) {
    for (const object of [...this.bricks.children]) {
      this.bricks.remove(object);
      const mesh = object as THREE.Mesh;
      mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose();
    }
    for (const p of pegs) if (p.x2 !== undefined) {
      const length = Math.hypot(p.x2 - p.x, p.y2! - p.y);
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(this.capsule(length, p.radius)), material(COLORS[p.color]));
      if (UNHINGED) {
        const ink = new THREE.Mesh(new THREE.ShapeGeometry(this.capsule(length + 0.02, p.radius + 0.07)), material(INK));
        ink.position.z = -0.01; mesh.add(ink);
      }
      mesh.position.set((p.x + p.x2) / 2, -(p.y + p.y2!) / 2, 0.05);
      mesh.rotation.z = -Math.atan2(p.y2! - p.y, p.x2 - p.x);
      mesh.userData.pegId = p.id;
      this.bricks.add(mesh);
    }
  }
  private capsule(length: number, radius: number) {
    const shape = new THREE.Shape();
    shape.absarc(length / 2, 0, radius, -Math.PI / 2, Math.PI / 2, false);
    shape.absarc(-length / 2, 0, radius, Math.PI / 2, Math.PI * 1.5, false);
    shape.closePath(); return shape;
  }
  cue(cue: Cue) {
    if (cue.type === 'hit' || cue.type === 'pop') {
      const p = cue.peg, x = (p.x + (p.x2 ?? p.x)) / 2, y = (p.y + (p.y2 ?? p.y)) / 2;
      this.flash.set(p.id, 1);
      if (cue.points) this.label(x, y, `+${cue.points}`, 'points');
      const special = p.color === 'purple' || p.color === 'green';
      this.burst(x, y, COLORS[p.color], special ? 22 : 7, special ? 2.6 : 1.2);
    } else if (cue.type === 'label') this.label(cue.x, cue.y, cue.text, 'bonus');
    else if (cue.type === 'clear') {
      this.shake = 0.14; this.fireworks = 2.5; this.nextFirework = 0;
      if (this.stamps) this.stamps.stamp('CLEAR!!', 'やったー!', 'big');
      else this.label(5, 3.5, 'LEVEL CLEAR', 'celebrate');
    } else if (cue.type === 'overtime') {
      this.shake = 0.12; if (!this.stamps) this.label(5, 8, 'OVERTIME', 'celebrate');
      this.burst(5, 11.7, 0xffce79, 35, 4);
    } else if (cue.type === 'free-ball') { this.shake = 0.08; this.burst(5, 10.5, 0x95e4ce, 25, 3); }
  }
  private burst(x: number, y: number, color: number, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count;
      const mesh = new THREE.Mesh(circle, material(color));
      mesh.position.set(x, -y, 0.5); mesh.scale.setScalar(0.04); this.scene.add(mesh);
      this.sparks.push({ mesh, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 0.75 });
    }
  }
  private label(x: number, y: number, text: string, style: string) {
    const el = document.createElement('div'); el.className = `float ${style}`; el.textContent = text;
    this.root.append(el); this.labels.push({ el, x, y, life: style === 'points' ? 0.8 : 1.8 });
  }
  private updateGuide(core: GameCore) {
    this.guide.visible = core.rules.phase === 'aim';
    if (!this.guide.visible || (Math.abs(core.angle - this.guideAngle) < 0.025 && core.time - this.guideTime < 0.08)) return;
    this.guideTime = core.time; this.guideAngle = core.angle;
    const full = core.rules.guideShots > 0;
    const length = full ? 40 : AIM.guideLengths[core.rules.level.act - 1]!;
    const sim = new Physics(core.rules.level.pegs);
    const b = sim.spawn(FIELD.launcherX, FIELD.launcherY, Math.sin(core.angle) * PHYSICS.fireSpeed, Math.cos(core.angle) * PHYSICS.fireSpeed);
    let travelled = 0, count = 0, bounces = 0, lastX = b.x, lastY = b.y, spacing = 0;
    for (let i = 0; i < 1800 && travelled < length && count < 160; i++) {
      const events = sim.step();
      const distance = Math.hypot(b.x - lastX, b.y - lastY);
      travelled += distance; spacing += distance; lastX = b.x; lastY = b.y;
      if (spacing > 0.23) {
        if (UNHINGED) this.instance(this.guide, count++, b.x, b.y, 0.045, 0xfff6de, 0.01);
        else this.instance(this.guide, count++, b.x, b.y, 0.023, 0x79aab8, 0.01);
        spacing = 0;
      }
      if (events.some(e => e.type === 'hit')) { bounces++; if (!full || bounces > 2) break; }
      if (!sim.balls.length) break;
    }
    this.guide.count = count; this.guide.instanceMatrix.needsUpdate = true;
    if (this.guide.instanceColor) this.guide.instanceColor.needsUpdate = true;
  }
  render(core: GameCore, realTime: number) {
    const dt = Math.min(0.05, realTime - this.lastTime); this.lastTime = realTime;
    const state = core.rules;
    if (this.pegLevel !== state.level.pegs) {
      this.pegLevel = state.level.pegs; this.buildBricks(state.level.pegs);
      this.trails.clear(); this.flash.clear(); this.guideAngle = 100;
      this.fireworks = 0; this.shake = 0;
      for (const label of this.labels) label.el.remove();
      this.labels = [];
      for (const spark of this.sparks) { this.scene.remove(spark.mesh); (spark.mesh.material as THREE.Material).dispose(); }
      this.sparks = [];
    }
    let count = 0;
    for (const p of state.level.pegs) {
      if (p.removed || p.x2 !== undefined) continue;
      const flash = this.flash.get(p.id) ?? 0;
      const pulse = p.color === 'purple' ? 1 + Math.sin(realTime * 4) * 0.06 : 1;
      const r = p.radius * pulse * (1 + flash * 0.2);
      const color = flash > 0.65 ? 0xffffff : p.lit ? 0xffedcc : COLORS[p.color];
      if (this.toon) {
        this.instance(this.toon.mesh, count, p.x, p.y, r * 1.3, color, 0.1, flash * 0.35);
        this.toon.data.setXYZW(count, COLOR_INDEX[p.color], p.lit ? 1 : 0, flash, (p.id * 0.618) % 1);
      }
      this.instance(this.pegs, count, p.x, p.y, r * 0.7, color, 0.1, flash);
      this.instance(this.rims, count, p.x, p.y, r, flash > 0.65 ? 0xffffff : COLORS[p.color], 0.08, flash);
      count++;
    }
    this.pegs.count = this.rims.count = count;
    if (this.toon) { this.toon.mesh.count = count; this.toon.mesh.instanceMatrix.needsUpdate = true; this.toon.data.needsUpdate = true; }
    for (const mesh of [this.pegs, this.rims]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    for (const object of this.bricks.children) {
      const mesh = object as THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
      const p = state.level.pegs.find(p => p.id === mesh.userData.pegId)!;
      const flash = this.flash.get(p.id) ?? 0;
      mesh.visible = !p.removed; mesh.material.color.setHex(flash > 0.65 ? 0xffffff : p.lit ? 0xffedcc : (UNHINGED ? TOON : COLORS)[p.color]);
      mesh.scale.set(1 + flash * 0.2, 1 - flash * 0.3, 1);
    }
    this.launcher.rotation.z = core.angle;
    this.launcher.visible = state.phase !== 'flight' && state.phase !== 'clearing';
    this.catcher.position.set(core.catcher, -PHYSICS.catcherY, 0.1);
    this.catcher.visible = !state.overtime;
    this.buckets.visible = state.overtime;
    for (const label of this.bucketLabels) label.hidden = !state.overtime;
    this.updateGuide(core);
    let trailCount = 0;
    for (const ball of core.physics.balls) {
      let mesh = this.balls.get(ball.id);
      if (!mesh) {
        mesh = new THREE.Mesh(circle, material(0xf2fcff)); this.balls.set(ball.id, mesh); this.scene.add(mesh);
        if (UNHINGED) { const ink = new THREE.Mesh(circle, material(INK)); ink.scale.setScalar(1.45); ink.position.z = -0.01; mesh.add(ink); }
      }
      mesh.position.set(ball.x, -ball.y, 0.4); mesh.scale.setScalar(ball.radius);
      const history = this.trails.get(ball.id) ?? [];
      history.unshift({ x: ball.x, y: ball.y, radius: ball.radius }); history.length = Math.min(22, history.length); this.trails.set(ball.id, history);
      history.forEach((p, i) => {
        if (trailCount < 160) this.instance(this.trail, trailCount++, p.x, p.y, p.radius * 0.65 * (1 - i / 22),
          UNHINGED ? (state.overtime ? 0xff5f8f : 0xfff6de) : state.multiplier >= 5 ? 0xb88a2f : 0x397282, 0.2);
      });
    }
    for (const [id, mesh] of this.balls) if (!core.physics.balls.some(b => b.id === id)) {
      this.scene.remove(mesh); (mesh.material as THREE.Material).dispose(); this.balls.delete(id); this.trails.delete(id);
    }
    this.trail.count = trailCount; this.trail.instanceMatrix.needsUpdate = true;
    if (this.trail.instanceColor) this.trail.instanceColor.needsUpdate = true;
    for (const [id, value] of this.flash) this.flash.set(id, Math.max(0, value - dt * 4));
    if (this.fireworks > 0) {
      this.fireworks -= dt; this.nextFirework -= dt;
      if (this.nextFirework <= 0) {
        const n = Math.floor(this.fireworks * 10);
        this.burst(1.5 + (n * 2.3 % 7), 2 + (n * 1.7 % 7), [0xffbe69, 0xc27aff, 0x9ffb64][n % 3]!, 28, 3);
        this.nextFirework = 0.18;
      }
    }
    this.sparks = this.sparks.filter(s => {
      s.life -= dt;
      if (s.life <= 0) { this.scene.remove(s.mesh); (s.mesh.material as THREE.Material).dispose(); return false; }
      s.mesh.position.x += s.vx * dt; s.mesh.position.y -= s.vy * dt; s.mesh.scale.setScalar(0.04 * s.life / 0.75); return true;
    });
    const zoom = core.lastApproach ? 1.14 : 1;
    this.shake = Math.max(0, this.shake - dt * 0.3);
    this.camera.position.x = 5 + Math.sin(realTime * 71) * this.shake;
    this.camera.position.y = -6.5 + Math.cos(realTime * 83) * this.shake * 0.6;
    this.camera.zoom += (zoom - this.camera.zoom) * Math.min(1, dt * 6);
    this.camera.updateMatrixWorld(); this.camera.updateProjectionMatrix();
    this.labels = this.labels.filter(label => {
      label.life -= dt;
      if (label.life <= 0) { label.el.remove(); return false; }
      label.y -= dt * 0.5;
      const pos = new THREE.Vector3(label.x, -label.y, 0).project(this.camera);
      label.el.style.left = `${(pos.x + 1) * 50}%`; label.el.style.top = `${(1 - pos.y) * 50}%`;
      label.el.style.opacity = `${Math.min(1, label.life * 2)}`; return true;
    });
    if (this.backdrop) { this.updateUnhinged(core, realTime, dt); this.renderer.render(this.scene, this.camera); }
    else this.composer.render();
  }
}
