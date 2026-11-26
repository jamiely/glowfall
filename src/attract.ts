import { GameCore } from './game';
import { Rng } from './rng';

/** Seeded central bank-shot angles; the demo uses the real rules and physics, never saves. */
export class DemoPlayer {
  readonly core = new GameCore(0x610fa11);
  private rng = new Rng(42);
  private target: number | null = null;
  private wait = 0;
  constructor() { this.core.press(); }
  update(dt: number) {
    const phase = this.core.rules.phase;
    if (phase === 'aim') {
      if (this.target === null) {
        const angles = [-0.62, -0.38, -0.18, 0.16, 0.36, 0.59];
        this.target = angles[Math.floor(this.rng.next() * angles.length)]!;
      }
      if (Math.abs(this.core.angle - this.target) < 0.025) { this.core.press(); this.target = null; }
      this.wait = 0;
    } else if (['level-clear', 'game-over', 'complete'].includes(phase)) {
      this.wait += dt;
      if (this.wait > 2) { this.core.press(); this.wait = 0; }
    }
  }
}
