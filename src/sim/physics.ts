import { catcherX, FIELD, PHYSICS } from '../config';
import type { BallType } from '../balls';
import { closestPoint, type Peg } from '../levels';

export interface Ball {
  shotId: number;
  type: BallType;
  id: number; x: number; y: number; vx: number; vy: number; radius: number;
  /** Seconds the ball has stayed within `stallRadius` of `anchor` without lighting a peg: resting in a cradle. */
  stallTime: number; anchorX: number; anchorY: number;
  /** Seconds without lighting a peg or leaving the box visited so far: circling a moving ring or a bounce loop. */
  idleTime: number; box: { minX: number; maxX: number; minY: number; maxY: number }; dropping: boolean;
  contacts: Set<number>;
  fireball: boolean; magnet: boolean; gumball: boolean;
  gumTime: number; gumVX: number; gumVY: number; gumHits: Set<number>;
}
export type SimEvent =
  | { type: 'hit'; pegId: number; ballId: number; x: number; y: number }
  | { type: 'stuck-clear'; pegIds: number[] }
  | { type: 'exit-bottom' | 'catcher-catch'; ballId: number; x: number };

/** Circle/capsule solver. No ball/ball contacts: multiball cannot form arches. */
export class Physics {
  balls: Ball[] = [];
  time = 0;
  private nextId = 1;
  private disabled = new Set<number>();
  constructor(public pegs: Peg[]) {}

  spawn(x: number, y: number, vx: number, vy: number, radius = PHYSICS.ballRadius): Ball {
    const ball: Ball = { shotId: 0, type: 'comet', id: this.nextId++, x, y, vx, vy, radius, stallTime: 0, anchorX: x, anchorY: y,
      idleTime: 0, box: { minX: x, maxX: x, minY: y, maxY: y }, dropping: false, contacts: new Set(),
      fireball: false, magnet: false, gumball: false, gumTime: 0, gumVX: 0, gumVY: 0, gumHits: new Set() };
    this.balls.push(ball);
    return ball;
  }

  step(dt = PHYSICS.dt, overtime = false, catcherPosition?: number, catcherWidth: number = PHYSICS.catcherWidth,
    canEarlyPop: (ball: Ball, peg: Peg) => boolean = () => true): SimEvent[] {
    const events: SimEvent[] = [];
    this.time += dt;
    const catcher = catcherPosition ?? catcherX(this.time);
    for (const ball of [...this.balls]) {
      // Relative travel per microstep is <= half the smaller collision radius.
      // Even a max-speed ball cannot cross the collision diameter between samples.
      const surfaceSpeed = Math.max(0, ...this.pegs.map(p => Math.hypot(p.vx ?? 0, p.vy ?? 0)));
      const minRadius = Math.min(ball.radius, ...this.pegs.map(p => p.radius));
      const steps = Math.max(1, Math.ceil((PHYSICS.maxSpeed + surfaceSpeed) * dt / (minRadius * 0.5)));
      const h = dt / steps;
      const touched = new Set<number>();
      let litNew = false;
      let heldTime = 0;
      // Choose once per fixed tick (240 Hz), not on every collision microstep.
      let magnetTarget: Peg | undefined, nearestDistance = Infinity;
      if (ball.magnet && !ball.dropping) for (const p of this.pegs) {
        if (p.color !== 'orange' || p.lit || p.removed) continue;
        const distance = (p.x - ball.x) ** 2 + (p.y - ball.y) ** 2;
        if (distance < nearestDistance) { nearestDistance = distance; magnetTarget = p; }
      }
      for (let n = 0; n < steps; n++) {
        if (ball.gumTime > 0 && !ball.dropping) {
          ball.gumTime = Math.max(0, ball.gumTime - h); heldTime += h;
          if (ball.gumTime === 0) { ball.vx = ball.gumVX; ball.vy = ball.gumVY; }
          continue;
        }
        const oldY = ball.y;
        if (magnetTarget) {
          const dx = magnetTarget.x - ball.x, dy = magnetTarget.y - ball.y;
          const distance = Math.hypot(dx, dy);
          if (distance > 0.01) {
            const acceleration = Math.min(3, distance * 2);
            ball.vx += dx / distance * acceleration * h;
            ball.vy += dy / distance * acceleration * h;
          }
        }
        ball.vy += PHYSICS.gravity * h;
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > PHYSICS.maxSpeed) { ball.vx *= PHYSICS.maxSpeed / speed; ball.vy *= PHYSICS.maxSpeed / speed; }
        ball.x += ball.vx * h;
        ball.y += ball.vy * h;
        const wallBounce = ball.type === 'bouncy' ? 0.95 : PHYSICS.wallRestitution;
        if (ball.x < ball.radius) { ball.x = ball.radius; ball.vx = Math.abs(ball.vx) * wallBounce; }
        if (ball.x > FIELD.width - ball.radius) { ball.x = FIELD.width - ball.radius; ball.vx = -Math.abs(ball.vx) * wallBounce; }
        if (ball.y < ball.radius) { ball.y = ball.radius; ball.vy = Math.abs(ball.vy) * wallBounce; }
        const contacts = new Set<number>();
        if (!ball.dropping) for (let iteration = 0; iteration < 3; iteration++) for (const p of this.pegs) {
          if (p.removed || this.disabled.has(p.id)) continue;
          const c = closestPoint(p, ball.x, ball.y);
          const dx = ball.x - c.x, dy = ball.y - c.y;
          const distance = Math.hypot(dx, dy), radius = ball.radius + p.radius;
          if (distance > radius + 0.00001) continue;
          if ((ball.fireball || ball.type === 'jawbreaker') && p.color !== 'steel') {
            contacts.add(p.id); touched.add(p.id);
            if (!ball.contacts.has(p.id) && !events.some(e => e.type === 'hit' && e.pegId === p.id && e.ballId === ball.id)) {
              events.push({ type: 'hit', pegId: p.id, ballId: ball.id, x: ball.x, y: ball.y });
              if (ball.type === 'jawbreaker' && !ball.fireball) {
                const nx = dx / (distance || 1), ny = dy / (distance || 1);
                const normal = ball.vx * nx + ball.vy * ny;
                // Heavy candy plows rather than reversing: retain 85% of normal momentum.
                if (normal < 0) { ball.vx -= normal * nx * 0.15; ball.vy -= normal * ny * 0.15; }
                if (ball.gumball && !ball.gumHits.has(p.id)) {
                  ball.gumHits.add(p.id); ball.gumTime = 0.25;
                  ball.gumVX = ball.vx; ball.gumVY = ball.vy; ball.vx = 0; ball.vy = 0;
                }
              }
              if (!p.lit) litNew = true;
            }
            continue;
          }
          if (ball.gumTime > 0) continue;
          let nx = distance > 1e-8 ? dx / distance : 0;
          let ny = distance > 1e-8 ? dy / distance : -1;
          // A dead-centre landing would bounce straight up and down a peg column for ages: tip it off a little.
          if (Math.abs(nx) < 0.05 && Math.abs(ny) > 0.99) {
            nx = ball.id % 2 ? 0.05 : -0.05; ny = Math.sign(ny) * Math.sqrt(1 - nx * nx);
          }
          ball.x += nx * (radius - distance + 0.00001);
          ball.y += ny * (radius - distance + 0.00001);
          const relativeNormal = (ball.vx - (p.vx ?? 0)) * nx + (ball.vy - (p.vy ?? 0)) * ny;
          if (relativeNormal < 0) {
            const restitution = ball.type === 'bouncy' ? 0.95 : p.color === 'steel' ? PHYSICS.steelRestitution : PHYSICS.restitution * (ball.type === 'jawbreaker' ? 0.6 : 1);
            ball.vx -= (1 + restitution) * relativeNormal * nx;
            ball.vy -= (1 + restitution) * relativeNormal * ny;
          }
          if ((ball.gumball || ball.type === 'taffy') && !ball.gumHits.has(p.id)) {
            ball.gumHits.add(p.id); ball.gumTime = ball.gumball ? 0.25 : 0.15;
            ball.gumVX = ball.vx; ball.gumVY = ball.vy; ball.vx = 0; ball.vy = 0;
          }
          contacts.add(p.id);
          touched.add(p.id);
          if (!ball.contacts.has(p.id) && !events.some(e => e.type === 'hit' && e.pegId === p.id && e.ballId === ball.id)) {
            events.push({ type: 'hit', pegId: p.id, ballId: ball.id, x: ball.x, y: ball.y });
            if (!p.lit && p.color !== 'steel') litNew = true;
          }
        }
        ball.contacts = contacts;
        if (oldY < PHYSICS.catcherY && ball.y >= PHYSICS.catcherY &&
            (overtime || Math.abs(ball.x - catcher) < catcherWidth / 2)) {
          events.push({ type: overtime ? 'exit-bottom' : 'catcher-catch', ballId: ball.id, x: ball.x });
          this.balls = this.balls.filter(b => b !== ball);
          break;
        }
        if (ball.y > FIELD.height + ball.radius) {
          events.push({ type: 'exit-bottom', ballId: ball.id, x: ball.x });
          this.balls = this.balls.filter(b => b !== ball);
          break;
        }
      }
      // Two watchdogs. Rolling along a rail, rebounding upward or lighting pegs is progress; staying put
      // (stall) or getting nowhere new for a long time (idle, e.g. riding a moving ring) is not.
      if (litNew || Math.hypot(ball.x - ball.anchorX, ball.y - ball.anchorY) > PHYSICS.stallRadius) {
        ball.anchorX = ball.x; ball.anchorY = ball.y; ball.stallTime = 0;
      } else ball.stallTime += dt - heldTime;
      const box = ball.box, margin = PHYSICS.idleProgress;
      if (litNew || ball.x < box.minX - margin || ball.x > box.maxX + margin || ball.y < box.minY - margin || ball.y > box.maxY + margin) {
        ball.box = { minX: Math.min(box.minX, ball.x), maxX: Math.max(box.maxX, ball.x),
          minY: Math.min(box.minY, ball.y), maxY: Math.max(box.maxY, ball.y) };
        ball.idleTime = 0;
      } else ball.idleTime += dt - heldTime;
      const stuck = Math.max(ball.stallTime, ball.idleTime - (PHYSICS.idleSeconds - PHYSICS.dropSeconds));
      if (stuck + 1e-8 >= PHYSICS.earlyPopSeconds) {
        const pegIds = this.pegs.filter(p => touched.has(p.id) && p.lit && !this.disabled.has(p.id) && canEarlyPop(ball, p)).map(p => p.id);
        pegIds.forEach(id => this.disabled.add(id));
        if (pegIds.length) events.push({ type: 'stuck-clear', pegIds });
      }
      if (stuck + 1e-8 >= PHYSICS.dropSeconds) {
        ball.dropping = true;
        ball.vx = 0;
        ball.vy = 3;
      }
    }
    return events;
  }
}
