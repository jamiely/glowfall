import type { Cue } from '../game';

export type CatchCue = Extract<Cue, { type: 'catch' }>;

/** Aggregate catches from a single render frame, keeping score and stock separate.
 * The anchor uses the actual impact positions, not the catcher on a later frame. */
export function catchSummary(catches: readonly CatchCue[]) {
  if (!catches.length) return null;
  const x = catches.reduce((sum, c) => sum + c.x, 0) / catches.length;
  const points = catches.reduce((sum, c) => sum + c.points, 0);
  const refunded = catches.filter(c => c.refunded).length;
  return {
    x,
    scoreText: `CATCH +${points.toLocaleString('en-US')}`,
    stockText: refunded ? `+${refunded} BALL${refunded > 1 ? 'S' : ''}` : null,
  };
}
