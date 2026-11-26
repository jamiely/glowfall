import { catcherX, FIELD, PHYSICS } from '../config';
import { closestPoint, type Peg } from '../levels';

export interface Ball {
  id: number; x: number; y: number; vx: number; vy: number; radius: number;
  /** Seconds since the ball last got `PHYSICS.stallProgress` deeper; contact and motion never reset it. */
  stallTime: number; deepest: number; dropping: boolean;
  contacts: Set<number>;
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
    const ball: Ball = { id: this.nextId++, x, y, vx, vy, radius, stallTime: 0, deepest: y,
      dropping: false, contacts: new Set() };
    this.balls.push(ball);
    return ball;
  }

  step(dt = PHYSICS.dt, overtime = false, catcherPosition?: number): SimEvent[] {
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
      for (let n = 0; n < steps; n++) {
        const oldY = ball.y;
        ball.vy += PHYSICS.gravity * h;
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > PHYSICS.maxSpeed) { ball.vx *= PHYSICS.maxSpeed / speed; ball.vy *= PHYSICS.maxSpeed / speed; }
        ball.x += ball.vx * h;
        ball.y += ball.vy * h;
        if (ball.x < ball.radius) { ball.x = ball.radius; ball.vx = Math.abs(ball.vx) * PHYSICS.wallRestitution; }
        if (ball.x > FIELD.width - ball.radius) { ball.x = FIELD.width - ball.radius; ball.vx = -Math.abs(ball.vx) * PHYSICS.wallRestitution; }
        if (ball.y < ball.radius) { ball.y = ball.radius; ball.vy = Math.abs(ball.vy) * PHYSICS.wallRestitution; }
        const contacts = new Set<number>();
        if (!ball.dropping) for (let iteration = 0; iteration < 3; iteration++) for (const p of this.pegs) {
          if (p.removed || this.disabled.has(p.id)) continue;
          const c = closestPoint(p, ball.x, ball.y);
          const dx = ball.x - c.x, dy = ball.y - c.y;
          const distance = Math.hypot(dx, dy), radius = ball.radius + p.radius;
          if (distance > radius + 0.00001) continue;
          const nx = distance > 1e-8 ? dx / distance : 0;
          const ny = distance > 1e-8 ? dy / distance : -1;
          ball.x += nx * (radius - distance + 0.00001);
          ball.y += ny * (radius - distance + 0.00001);
          const relativeNormal = (ball.vx - (p.vx ?? 0)) * nx + (ball.vy - (p.vy ?? 0)) * ny;
          if (relativeNormal < 0) {
            const restitution = p.color === 'steel' ? PHYSICS.steelRestitution : PHYSICS.restitution;
            ball.vx -= (1 + restitution) * relativeNormal * nx;
            ball.vy -= (1 + restitution) * relativeNormal * ny;
          }
          contacts.add(p.id);
          touched.add(p.id);
          if (!ball.contacts.has(p.id) && !events.some(e => e.type === 'hit' && e.pegId === p.id && e.ballId === ball.id)) {
            events.push({ type: 'hit', pegId: p.id, ballId: ball.id, x: ball.x, y: ball.y });
          }
        }
        ball.contacts = contacts;
        if (oldY < PHYSICS.catcherY && ball.y >= PHYSICS.catcherY &&
            (overtime || Math.abs(ball.x - catcher) < PHYSICS.catcherWidth / 2)) {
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
      // Stuck = not getting deeper, whether resting in a cradle or riding a moving ring.
      if (ball.y > ball.deepest + PHYSICS.stallProgress) { ball.deepest = ball.y; ball.stallTime = 0; }
      else ball.stallTime += dt;
      if (ball.stallTime + 1e-8 >= PHYSICS.earlyPopSeconds) {
        const pegIds = this.pegs.filter(p => touched.has(p.id) && p.lit && !this.disabled.has(p.id)).map(p => p.id);
        pegIds.forEach(id => this.disabled.add(id));
        if (pegIds.length) events.push({ type: 'stuck-clear', pegIds });
      }
      if (ball.stallTime + 1e-8 >= PHYSICS.dropSeconds) {
        ball.dropping = true;
        ball.vx = 0;
        ball.vy = 3;
      }
    }
    return events;
  }
}
