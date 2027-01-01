import * as THREE from 'three';
import { BALLS, BALL_TYPES } from '../balls';
import { AIM, FIELD, PHYSICS, RULES } from '../config';
import type { Peg } from '../levels';
import type { GameCore, Cue } from '../game';
import { Physics } from '../sim/physics';
import { Backdrop, SCENE, SCENE_FOR_ACT } from './backdrop';
import { BALL_INDEX, PEG_INDEX, POWER_INDEX, THEME, hex } from './theme';
import { Pieces } from './pegs';
import { makeCatcher, makeLauncher, type CatcherFace, type LauncherFace } from './characters';
import { Shouts } from './shouts';
import { ParticlePool } from './juice/particles';
import { FONT_FAMILY, PopupPool } from './juice/popups';
import { motion } from './motion';
import { catchSummary, type CatchCue } from './catch-feedback';

const circle = new THREE.CircleGeometry(1, 20);
const basic = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false });
const { ink: INK, cream: CREAM, peg: PEG, sprinkles: SPRINKLES } = THEME;
const GOLD = 0xffd64a;
const INK_CSS = hex(INK);
const MAX_SHAKE = 0.32;
const SPEED_LINES = 6;
/** Seconds after the fire cue that the comet always gets speed lines and the camera kicks. */
const LAUNCH_SECONDS = 0.35;
/** Seconds of the clear celebration's fireworks and confetti volleys. */
const PARTY_SECONDS = 3.2;
/** Damped wobble for a 1→0 envelope: squash and stretch without a physics spring. */
const wobble = (t: number) => t * Math.sin((1 - t) * Math.PI * 3);

/** Orthographic cartoon stage. Rendering reads core state but never changes it. */
export class Stage {
  readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-5.15, 5.15, 6.695, -6.695, 0.1, 100);
  private backdrop = new Backdrop();
  private pieces = new Pieces(260);
  private particles = new ParticlePool(1800);
  private popups = new PopupPool(24);
  private shouts: Shouts;
  private trails = new Map<number, { x: number; y: number }[]>();
  private trail = new THREE.InstancedMesh(circle, basic(0xffffff, 0.9), 160);
  private lines = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), basic(INK, 0.55), 64);
  private launcher = new THREE.Group();
  private launcherFace = makeLauncher();
  private catcher = new THREE.Group();
  private catcherFace = makeCatcher(PHYSICS.catcherWidth);
  private bucketLabels: HTMLDivElement[] = [];
  private guide = new THREE.InstancedMesh(circle, basic(CREAM), 160);
  private guideTime = -1;
  private guideAngle = 100;
  private flash = new Map<number, number>();
  private pegLevel?: Peg[];
  private dummy = new THREE.Object3D();
  private trailColor = new THREE.Color();
  private look = new THREE.Vector2();
  private hot = new THREE.Color(0xff5f8f);
  private lastTime = 0;
  private now = 0;
  private trauma = 0;
  private punch = 0;
  private focus = new THREE.Vector2(5, 6.5);
  private fireworks = 0;
  private nextFirework = 0;
  private mood = 0;
  private shock = 0;
  private wasOvertime = false;
  private lastHits = 0;
  private lastPhase = '';
  private caught = false;
  private pendingCatches: CatchCue[] = [];
  private recoil = 0;
  private launchAt = -10;
  private kick = new THREE.Vector2();
  private gulp = 0;
  private partyAt = -10;
  private partyLevel?: Peg[];
  private nextVolley = 0;
  private tallyFrom = 0;
  private launcherMood: { face: LauncherFace; until: number } = { face: 'calm', until: 0 };
  private catcherMood: { face: CatcherFace; until: number } = { face: 'grin', until: 0 };
  private observer: ResizeObserver;

  constructor(private root: HTMLElement) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.scene.background = new THREE.Color(INK);
    root.append(this.renderer.domElement);
    this.camera.position.set(5, -6.5, 20);
    this.camera.lookAt(5, -6.5, 0);
    this.shouts = new Shouts(root);
    for (const mesh of [this.trail, this.guide, this.lines]) {
      mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.trail.setColorAt(0, new THREE.Color(CREAM));
    this.trail.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.trail.renderOrder = 1; this.lines.renderOrder = 1; this.guide.renderOrder = 2;
    this.pieces.mesh.renderOrder = 3; this.launcher.renderOrder = 4;
    this.scene.add(this.backdrop.mesh, this.trail, this.lines, this.guide, this.pieces.mesh, this.launcher, this.catcher,
      this.particles.mesh, this.popups.group);
    this.launcher.add(this.launcherFace.mesh);
    this.launcher.position.set(FIELD.launcherX, -FIELD.launcherY, 0.2);
    this.catcher.add(this.catcherFace.mesh);
    for (let i = 0; i < 5; i++) {
      const label = document.createElement('div');
      label.className = `bucket-label${i === 2 ? ' jackpot' : ''}`;
      label.textContent = `${RULES.bucketPays[i]! / 1000}K`;
      label.style.left = `${(i * 2 + 1) * 10}%`;
      root.append(label); this.bucketLabels.push(label);
    }
    void document.fonts?.load(`40px ${FONT_FAMILY}`);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(root);
    this.resize();
  }
  private resize() {
    const { width, height } = this.root.getBoundingClientRect();
    this.renderer.setSize(width, height);
  }
  private shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }
  /** A close-up zoom punch towards a field point (render only). */
  private zoomTo(x: number, y: number, amount: number) {
    if (motion.calm) return;
    this.focus.set(x, y); this.punch = Math.max(this.punch, amount);
  }
  private ballY(core: GameCore) { return core.physics.balls[0]?.y ?? 6; }
  private core?: GameCore;
  cue(cue: Cue) {
    const core = this.core;
    const ballY = core ? this.ballY(core) : 6;
    if (cue.type === 'hit' || cue.type === 'pop') {
      const p = cue.peg, x = (p.x + (p.x2 ?? p.x)) / 2, y = (p.y + (p.y2 ?? p.y)) / 2;
      this.flash.set(p.id, 1);
      if (cue.points) this.popups.show(`+${cue.points}`, { x, y: -y + 0.35, z: 1 }, { fill: '#ffd64a', ink: INK_CSS, size: 0.34, life: 0.8 });
      const special = p.color === 'purple' || p.color === 'green';
      const at = { x, y: -y, z: 0.6 };
      this.particles.burst({ at, count: special ? 26 : cue.type === 'pop' ? 6 : 9, color: PEG[p.color], speed: special ? 5 : 3, life: 0.45 });
      if (special) this.particles.burst({ at, count: 14, color: CREAM, speed: 4, shape: 'chip', spin: true, size: 0.12, life: 0.7 });
      if (cue.type === 'hit') this.shake(special ? 0.3 : p.color === 'orange' ? 0.16 : 0.09);
    } else if (cue.type === 'label') {
      this.popups.show(cue.text, { x: Math.min(8, Math.max(2, cue.x)), y: -cue.y - 0.5, z: 1 }, { fill: '#ff8fb0', ink: INK_CSS, size: 0.46, life: 1.1, rise: 0.6 });
    } else if (cue.type === 'clear') {
      this.celebrate(core);
    } else if (cue.type === 'overtime') {
      this.shake(0.75); this.zoomTo(core?.physics.balls[0]?.x ?? 5, ballY, 0.22);
      for (const color of SPRINKLES) this.particles.burst({ at: { x: 5, y: -11.7, z: 0.6 }, count: 10, color, speed: 7, shape: 'chip', spin: true, size: 0.16, life: 1 });
    } else if (cue.type === 'catch') {
      this.caught = true; this.gulp = 1; this.catcherMood = { face: 'gulp', until: this.now + 0.6 };
      this.shake(0.35); this.zoomTo(cue.catcherX, PHYSICS.catcherY - 0.6, 0.16);
      this.pendingCatches.push(cue);
      this.particles.burst({ at: { x: cue.x, y: -PHYSICS.catcherY + 0.15, z: 0.6 },
        count: motion.calm ? 9 : cue.refunded ? 24 : 14, color: cue.refunded ? THEME.peg.green : CREAM,
        dir: { x: 0, y: 1, z: 0 }, spread: 0.85, speed: motion.calm ? 2 : 6,
        shape: 'chip', spin: !motion.calm, size: 0.14, gravity: -6, life: 0.8 });
    } else if (cue.type === 'stamp') {
      this.shouts.stamp(cue.text, ballY, this.now);
    } else if (cue.type === 'free-ball') {
      // A free ball is never a drain: the launcher does not cry.
      this.caught = true; this.shake(0.3);
      // A catch already got its spatial burst. Empty-shot and score refunds belong
      // at the launcher, not at an unrelated moving catcher.
      if (cue.reason !== 'catch') this.particles.burst({
        at: { x: FIELD.launcherX, y: -FIELD.launcherY - 0.6, z: 0.6 },
        count: motion.calm ? 9 : 24, color: 0xa5e496, speed: motion.calm ? 2 : 4,
        shape: 'chip', spin: !motion.calm, size: 0.14, life: 0.7 });
    } else if (cue.type === 'fire') this.launch(core);
    else if (cue.type === 'steel') this.shake(0.06);
  }
  /** Fire: a hard recoil squash, a muzzle puff of sugar smoke and sprinkles, a camera kick, launch speed lines. */
  private launch(core?: GameCore) {
    this.recoil = 1; this.launchAt = this.now; this.caught = false;
    this.launcherMood = { face: 'puff', until: this.now + 0.4 };
    const angle = core?.angle ?? 0, ux = Math.sin(angle), uy = Math.cos(angle);
    const tip = { x: FIELD.launcherX + ux * 1.05, y: -(FIELD.launcherY + uy * 1.05), z: 0.6 };
    const dir = { x: ux, y: -uy, z: 0 };
    this.particles.burst({ at: tip, count: 16, color: THEME.puff, speed: 2.6, dir, spread: 1.3, size: 0.34, gravity: 0.6, drag: 5, life: 0.55 });
    for (const color of SPRINKLES) this.particles.burst({ at: tip, count: 5, color, speed: 8, dir, spread: 0.45, shape: 'chip', spin: true, size: 0.1, gravity: -6, life: 0.6 });
    if (!motion.calm) { this.kick.set(-ux, -uy).multiplyScalar(0.22); this.shake(0.18); }
  }
  /** Level clear: a giant stamp, a rainbow sweep and the alien choir in the scene, bottom-up volleys, confetti, a tally. */
  private celebrate(core?: GameCore) {
    this.partyAt = this.now; this.partyLevel = core?.rules.level.pegs; this.nextVolley = 0;
    this.fireworks = PARTY_SECONDS; this.nextFirework = 0.35;
    this.shake(0.7); this.zoomTo(5, 6.5, 0.12);
    this.shouts.shout(THEME.clearStamp.text, 13, this.now, THEME.clearStamp.flavour, 'big party');
    if (core) {
      const pay = Math.max(0, core.rules.balls - core.rules.levelBalls) * RULES.unusedBallPay;
      this.tallyFrom = core.rules.score - pay;
      this.shouts.tally([`UNUSED BALLS +${pay.toLocaleString('en-US')}`, `+${core.rules.levelBalls} BALLS`]);
    }
    for (let i = 0; i < 6; i++) this.particles.burst({ at: { x: 0.8 + i * 1.7, y: 0.6, z: 0.7 }, count: 30, color: SPRINKLES[i % SPRINKLES.length]!,
      speed: 3, dir: { x: 0, y: -1, z: 0 }, spread: 0.9, shape: 'chip', spin: true, size: 0.15, gravity: -2.5, drag: 1.2, life: 2.6 });
  }
  private updateParty(core: GameCore, dt: number) {
    const u = this.backdrop.uniforms;
    const t = this.now - this.partyAt;
    const on = core.rules.phase === 'level-clear' && this.partyLevel === core.rules.level.pegs;
    u.uParty.value += ((on ? 1 : 0) - u.uParty.value) * Math.min(1, dt * 4);
    u.uPartyTime.value = t;
    if (on) this.shouts.tallyScore(Math.round(this.tallyFrom + (core.rules.score - this.tallyFrom) * Math.min(1, t / 1.2)));
    if (!on || t > PARTY_SECONDS) return;
    // Bottom-up volleys of sprinkle rockets, one every 0.3 s across the floor.
    this.nextVolley -= dt;
    if (this.nextVolley <= 0) {
      this.nextVolley = 0.3;
      const n = Math.floor(t / 0.3);
      const x = 1 + (n * 3.7) % 8;
      this.particles.burst({ at: { x, y: -12.8, z: 0.7 }, count: 18, color: SPRINKLES[n % SPRINKLES.length]!, speed: 13, dir: { x: (5 - x) * 0.05, y: 1, z: 0 },
        spread: 0.18, shape: 'chip', spin: true, size: 0.13, gravity: -12, drag: 0.6, life: 1.1 });
    }
  }
  private updateGuide(core: GameCore) {
    this.guide.visible = core.rules.phase === 'aim';
    if (!this.guide.visible || (Math.abs(core.angle - this.guideAngle) < 0.025 && core.time - this.guideTime < 0.08)) return;
    this.guideTime = core.time; this.guideAngle = core.angle;
    const full = core.rules.fullGuide;
    const length = full ? 40 : (core.rules.level.guide ?? AIM.guideLengths[core.rules.level.act - 1]!);
    const sim = new Physics(core.rules.level.pegs);
    const spec = BALLS[core.rules.currentBall];
    const b = sim.spawn(FIELD.launcherX, FIELD.launcherY, Math.sin(core.angle) * PHYSICS.fireSpeed * spec.speed, Math.cos(core.angle) * PHYSICS.fireSpeed * spec.speed, PHYSICS.ballRadius * spec.size);
    b.type = core.rules.currentBall;
    let travelled = 0, count = 0, bounces = 0, lastX = b.x, lastY = b.y, spacing = 0, onTarget = false;
    for (let i = 0; i < 1800 && travelled < length && count < 160; i++) {
      const events = sim.step();
      const distance = Math.hypot(b.x - lastX, b.y - lastY);
      travelled += distance; spacing += distance; lastX = b.x; lastY = b.y;
      if (spacing > 0.23) { this.place(this.guide, count++, b.x, b.y, 0.05, 0.05); spacing = 0; }
      const hits = events.filter(e => e.type === 'hit');
      if (hits.some(e => core.rules.level.pegs.find(p => p.id === e.pegId && p.color === 'orange' && !p.lit))) onTarget = true;
      if (hits.length) { bounces++; if (!full || bounces > 2) break; }
      if (!sim.balls.length) break;
    }
    this.guide.count = count; this.guide.instanceMatrix.needsUpdate = true;
    // Last call: the dots turn gold when this angle reaches an orange, so the endgame reads at a glance.
    (this.guide.material as THREE.MeshBasicMaterial).color.set(core.rules.lastCall && onTarget ? GOLD : CREAM);
  }
  private place(mesh: THREE.InstancedMesh, i: number, x: number, y: number, sx: number, sy: number, angle = 0) {
    this.dummy.position.set(x, -y, 0.05);
    this.dummy.rotation.set(0, 0, -angle);
    this.dummy.scale.set(sx, sy, 1);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(i, this.dummy.matrix);
  }
  private newLevel(pegs: Peg[]) {
    // Only the step from a cleared field to the next one gets the wipe (not a new run or a continue).
    const next = this.lastPhase === 'level-clear';
    this.pegLevel = pegs;
    this.trails.clear(); this.flash.clear(); this.guideAngle = 100;
    this.fireworks = 0; this.trauma = 0; this.punch = 0; this.partyLevel = undefined;
    this.shouts.reset();
    if (next) this.shouts.levelWipe();
  }
  /** Scene reactions: backdrop uniforms, shouts and character moods. */
  private react(core: GameCore, realTime: number, dt: number) {
    const state = core.rules, u = this.backdrop.uniforms;
    const title = state.phase === 'title';
    u.uScene.value = title ? SCENE.title : SCENE_FOR_ACT[(state.level.act - 1) % 4]!;
    u.uDim.value = title ? 0.2 : 1;
    u.uTime.value = realTime;
    u.uCalm.value = motion.calm ? 1 : 0;
    this.pieces.material.uniforms.uTime!.value = realTime;
    this.pieces.material.uniforms.uCalm!.value = u.uCalm.value;
    const flying = state.phase === 'flight';
    const hits = flying ? state.hitOrder.length : 0;
    if (hits > this.lastHits) this.shock = 1;
    this.lastHits = hits;
    const ball = core.physics.balls[0];
    if (!state.overtime && this.shouts.hits(hits, this.ballY(core), this.now)) {
      this.shake(0.4); if (ball) this.zoomTo(ball.x, ball.y, 0.14);
    }
    const target = flying ? Math.min(1, hits / 12) : state.phase === 'clearing' ? 1 : 0;
    this.mood += (target - this.mood) * Math.min(1, dt * (target > this.mood ? 6 : 1.5));
    this.shock = Math.max(0, this.shock - dt * 4);
    u.uMood.value = this.mood;
    u.uShock.value = this.shock;
    u.uHype.value = (state.multiplier - 1) / 9;
    const over = state.overtime && flying;
    u.uOver.value += ((over ? 1 : 0) - u.uOver.value) * Math.min(1, dt * 5);
    if (over && !this.wasOvertime) this.shouts.overtime(this.ballY(core), this.now);
    if (!over) this.shouts.hideCutin();
    this.wasOvertime = over;
    if (ball) this.look.set(ball.x, ball.y);
    else this.look.set(FIELD.launcherX + Math.sin(core.angle) * 3, FIELD.launcherY + Math.cos(core.angle) * 3);
    u.uLook.value.lerp(this.look, Math.min(1, dt * 8));
    // The title spiral's phase only advances in wild motion, so calm holds it still.
    if (!motion.calm) u.uSpin.value += dt;
    // A shot that ends without a catch (and outside Overtime) is a drained ball: the launcher cries.
    if (this.lastPhase === 'flight' && !flying && !this.caught && !state.overtime) {
      this.launcherMood = { face: 'sad', until: this.now + 1.6 };
      this.particles.burst({ at: { x: FIELD.launcherX, y: -FIELD.launcherY - 0.2, z: 0.6 }, count: 10, color: 0x8fd3ff, speed: 2.5, gravity: -9, life: 0.9, size: 0.1 });
    }
    this.lastPhase = state.phase;
    // Catcher gasps when a ball falls just past its rim.
    for (const b of core.physics.balls) {
      const dx = Math.abs(b.x - core.catcher) - core.catcherWidth / 2;
      if (!state.overtime && b.vy > 0 && b.y > 11 && dx > -0.05 && dx < 1) this.catcherMood = { face: 'gasp', until: this.now + 0.4 };
    }
    this.launcherFace.set(this.now < this.launcherMood.until ? this.launcherMood.face : 'calm');
    this.catcherFace.set(this.now < this.catcherMood.until ? this.catcherMood.face : 'grin');
  }
  render(core: GameCore, realTime: number) {
    const dt = Math.min(0.05, realTime - this.lastTime); this.lastTime = realTime; this.now = realTime;
    this.core = core;
    const state = core.rules;
    if (this.pegLevel !== state.level.pegs) this.newLevel(state.level.pegs);
    this.react(core, realTime, dt);
    this.updateParty(core, dt);
    const pieces = this.pieces;
    pieces.material.uniforms.uPower!.value = POWER_INDEX[state.level.power];
    pieces.begin();
    // During the clear party the leftover candies pop away one by one, so the choir and the tally own the field.
    const party = state.phase === 'level-clear' && this.partyLevel === state.level.pegs ? this.now - this.partyAt : -1;
    for (const p of state.level.pegs) {
      if (p.removed) continue;
      const gone = party < 0 ? 1 : 1 - Math.min(1, Math.max(0, (party - 0.15 - ((p.id * 0.618) % 1) * 0.6) * 5));
      if (gone <= 0) continue;
      const flash = this.flash.get(p.id) ?? 0;
      // Wild: a squash-and-stretch boing. Calm: one brief, even swell, no oscillation (the shader adds a gold rim).
      const w = motion.calm ? 0 : wobble(flash) * 0.45;
      const swell = motion.calm ? 1 + flash * 0.12 : 1;
      // The last oranges throb (calm: hold a little bigger) so they are easy to find on a thinned field.
      const last = state.lastCall && p.color === 'orange' && !p.lit;
      const pulse = last ? (motion.calm ? 1.2 : 1.22 + Math.sin(realTime * 6) * 0.12) :
        p.color === 'purple' && !motion.calm ? 1 + Math.sin(realTime * 4) * 0.06 : 1;
      const seed = (p.id * 0.618) % 1;
      if (p.x2 === undefined) pieces.add(p.x, p.y, p.radius * pulse * swell * gone, 0, 1 + w, 1 - w, PEG_INDEX[p.color], p.lit, flash, seed);
      else {
        const half = Math.hypot(p.x2 - p.x, p.y2! - p.y) / 2;
        pieces.add((p.x + p.x2) / 2, (p.y + p.y2!) / 2, p.radius * (last ? pulse : 1) * swell * gone, Math.atan2(p.y2! - p.y, p.x2 - p.x), 1 + w * 0.3, 1 - w,
          PEG_INDEX[p.color], p.lit, flash, seed, half / p.radius);
      }
    }
    // Comets stretch along their velocity, with speed lines behind fast ones (and always just after launch) and a
    // sprinkle tail.
    if (state.phase === 'aim') {
      pieces.add(FIELD.launcherX + Math.sin(core.angle) * 1.1, FIELD.launcherY + Math.cos(core.angle) * 1.1, PHYSICS.ballRadius * BALLS[state.currentBall].size, 0, 1, 1, BALL_INDEX, false, 0, BALL_TYPES.indexOf(state.currentBall));
      pieces.add(FIELD.launcherX + 1.15, FIELD.launcherY, 0.32, 0, 1, 1, BALL_INDEX, false, 0, 0);
      pieces.add(FIELD.launcherX + 1.15, FIELD.launcherY, 0.19 * BALLS[state.nextBall].size, 0, 1, 1, BALL_INDEX, false, 0, BALL_TYPES.indexOf(state.nextBall));
    }
    let trailCount = 0, lineCount = 0;
    const launching = this.now - this.launchAt < LAUNCH_SECONDS;
    for (const ball of core.physics.balls) {
      const speed = Math.hypot(ball.vx, ball.vy), angle = Math.atan2(ball.vy, ball.vx);
      const stretch = Math.min(0.45, speed * 0.025);
      pieces.add(ball.x, ball.y, ball.radius, angle, 1 + stretch, 1 - stretch * 0.6, BALL_INDEX, false, 0, BALL_TYPES.indexOf(ball.type));
      const history = this.trails.get(ball.id) ?? [];
      history.unshift({ x: ball.x, y: ball.y }); history.length = Math.min(22, history.length); this.trails.set(ball.id, history);
      history.forEach((p, i) => {
        if (i < 2 || trailCount >= 160) return;
        // Tail: sprinkles in candy colours that wiggle off the path and shrink, faster balls trail longer.
        const fade = 1 - i / 22, wig = motion.calm ? 0 : Math.sin(i * 2.1 + realTime * 9) * 0.06 * (i / 22);
        const r = ball.radius * (0.62 * fade + 0.08);
        const palette = BALLS[ball.type].trail;
        const c = this.trailColor.setHex(palette[i % palette.length]!);
        this.place(this.trail, trailCount, p.x + wig, p.y - wig, r, r);
        this.trail.setColorAt(trailCount++, state.overtime ? c.lerp(this.hot, 0.5) : c);
      });
      if ((speed > 7 || launching) && lineCount + SPEED_LINES <= 64) {
        const ux = ball.vx / speed, uy = ball.vy / speed, length = Math.min(1.6, speed * 0.07) * (launching ? 1.5 : 1);
        for (let i = 0; i < SPEED_LINES; i++) {
          const side = (i / (SPEED_LINES - 1) - 0.5) * ball.radius * 3.2;
          const back = ball.radius * 2.2 + length / 2 + ((i * 0.37 + realTime * 3) % 1) * 0.25;
          this.place(this.lines, lineCount++, ball.x - ux * back - uy * side, ball.y - uy * back + ux * side, length * (1 - Math.abs(side) * 0.8), 0.035, angle);
        }
      }
    }
    for (const id of this.trails.keys()) if (!core.physics.balls.some(b => b.id === id)) this.trails.delete(id);
    pieces.end();
    this.trail.count = trailCount; this.trail.instanceMatrix.needsUpdate = true; this.trail.instanceColor!.needsUpdate = true;
    this.lines.count = lineCount; this.lines.instanceMatrix.needsUpdate = true;
    for (const [id, value] of this.flash) this.flash.set(id, Math.max(0, value - dt * 3.2));
    // Launcher: recoil squash on fire; catcher: waddle, gulp squash.
    this.recoil = Math.max(0, this.recoil - dt * 3);
    // Calm motion keeps the gags readable without the springy wobble: no squash at all.
    const r = motion.calm ? 0 : wobble(this.recoil);
    this.launcher.rotation.z = core.angle;
    this.launcherFace.mesh.position.y = -0.12 + this.recoil * this.recoil * 0.4;
    this.launcherFace.mesh.scale.set(1 + r * 0.42, 1 - r * 0.36, 1);
    this.launcher.visible = state.phase !== 'clearing';
    this.gulp = Math.max(0, this.gulp - dt * 2.5);
    const g = motion.calm ? 0 : wobble(this.gulp) * 0.4;
    this.catcher.position.set(core.catcher, -PHYSICS.catcherY, 0.1);
    this.catcher.rotation.z = motion.calm ? 0 : Math.sin(realTime * 9) * 0.06;
    this.catcherFace.mesh.scale.set((1 + g) * core.catcherWidth / PHYSICS.catcherWidth, 1 - g, 1);
    this.catcher.visible = !state.overtime;
    const buckets = state.overtime && (state.phase === 'flight' || state.phase === 'clearing');
    for (const label of this.bucketLabels) label.hidden = !buckets;
    this.updateGuide(core);
    if (this.fireworks > 0) {
      // Fireworks burst where the volleys peak: a sprinkle ring plus cream sparks.
      this.fireworks -= dt; this.nextFirework -= dt;
      if (this.nextFirework <= 0) {
        const n = Math.floor(this.fireworks * 10);
        const at = { x: 1.3 + (n * 2.3 % 7.4), y: -(2 + (n * 1.7 % 6)), z: 0.6 };
        this.particles.burst({ at, count: 34, color: SPRINKLES[n % SPRINKLES.length]!, speed: 6, shape: 'chip', spin: true, size: 0.14, life: 1 });
        this.particles.burst({ at, count: 12, color: CREAM, speed: 3.5, size: 0.12, life: 0.6 });
        if (!motion.calm) this.shake(0.12);
        this.nextFirework = 0.16;
      }
    }
    // Multiple children may be caught in one render frame: one summed score text
    // and one exact stock reward, instead of unreadable overlapping labels.
    const caught = catchSummary(this.pendingCatches.splice(0));
    if (caught) {
      const style = { ink: INK_CSS, size: 0.42, life: 1.25, rise: motion.calm ? 0.2 : 0.65, tilt: motion.calm ? 0 : 0.08 };
      this.popups.show(caught.scoreText, { x: caught.x, y: -PHYSICS.catcherY + 1.25, z: 1 }, { ...style, fill: '#ffd64a' });
      if (caught.stockText) this.popups.show(caught.stockText, { x: caught.x, y: -PHYSICS.catcherY + 2.0, z: 1 }, { ...style, fill: '#a5e496' });
    }
    this.particles.still = motion.calm;
    this.particles.update(dt, this.camera);
    this.popups.update(dt, (_x, y) => -this.shouts.clear(-y, this.now));
    this.updateCamera(core, dt, realTime);
    this.renderer.render(this.scene, this.camera);
  }
  /** Trauma shake (offset ∝ trauma²) plus zoom: the last-orange approach and close-up punches. */
  private updateCamera(core: GameCore, dt: number, t: number) {
    if (motion.calm) {
      // Calm (including R pressed mid-effect): drop any shake, kick or zoom in progress and hold the frame.
      this.trauma = 0; this.punch = 0; this.kick.set(0, 0);
      this.camera.zoom = 1; this.camera.position.set(5, -6.5, 20); this.camera.rotation.z = 0;
      this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
      return;
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    this.punch = Math.max(0, this.punch - dt * 0.8);
    const s = this.trauma * this.trauma * MAX_SHAKE;
    this.kick.multiplyScalar(Math.exp(-dt * 14));
    const approach = core.lastApproach ? 0.14 : 0;
    const zoom = 1 + approach + this.punch;
    this.camera.zoom += (zoom - this.camera.zoom) * Math.min(1, dt * 10);
    const pull = 1 - 1 / this.camera.zoom;
    const fx = this.punch > 0.001 ? this.focus.x : 5, fy = this.punch > 0.001 ? this.focus.y : 6.5;
    this.camera.position.x = 5 + (fx - 5) * pull + (Math.sin(t * 71) + Math.sin(t * 37) * 0.5) * s + this.kick.x;
    this.camera.position.y = -6.5 - (fy - 6.5) * pull + (Math.cos(t * 83) + Math.cos(t * 29) * 0.5) * s * 0.7 - this.kick.y;
    this.camera.rotation.z = Math.sin(t * 47) * s * 0.06;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
}
