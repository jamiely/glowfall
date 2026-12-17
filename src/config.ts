/** World units: field is 10 wide × 13 tall; positive y points down. */
export const FIELD = { width: 10, height: 13, launcherX: 5, launcherY: 0.55 };
export const PHYSICS = {
  dt: 1 / 240,
  gravity: 12,
  ballRadius: 0.115,
  pegRadius: 0.16,
  fireSpeed: 11,
  maxSpeed: 30,
  restitution: 0.76,
  steelRestitution: 0.94,
  wallRestitution: 0.8,
  /** Stall: a ball staying within this radius for earlyPopSeconds/dropSeconds without lighting a peg is stuck. */
  stallRadius: 0.5,
  /** Idle: no peg lit and no step this far outside the area visited so far, for idleSeconds, forces the drop (pops 1.5 s earlier). */
  idleProgress: 0.25,
  idleSeconds: 7,
  earlyPopSeconds: 1.5,
  dropSeconds: 3,
  catcherY: 12.55,
  catcherWidth: 1.65,
  catcherPeriod: 5.5,
};
export const RULES = {
  startBalls: 10,
  levelBalls: 4,
  unusedBallPay: 10_000,
  freeBallScore: 25_000,
  orangeCount: 25,
  points: { blue: 10, orange: 100, purple: 500, green: 10, steel: 0 },
  tiers: [[22, 10], [19, 5], [15, 3], [10, 2], [0, 1]] as const,
  longShotDistance: 6.5,
  longShotBonus: 2500,
  catcherBonus: 1000,
  streakBonus: 1000,
  clearInterval: 0.04,
  bucketPays: [10_000, 25_000, 100_000, 25_000, 10_000],
  shockwaveRadius: 1.4,
  /** At this many unlit oranges or fewer, the aim guide shows the full path so the final targets are findable. */
  lastCallOranges: 3,
};
/** Rapid-fire launches are independent shots; blocked presses are never queued. */
export const RAPID = { cooldown: 0.4, maxLaunches: 3 } as const;
export const AIM = { maxAngle: 80 * Math.PI / 180, sweepSeconds: 2.4, guideLengths: [6, 3.8, 3, 2.4] };
export const VIEW = { slowMotion: 0.2 };

export function launcherAngle(time: number): number {
  return Math.sin(time * Math.PI / AIM.sweepSeconds) * AIM.maxAngle;
}
export function catcherX(time: number): number {
  return 5 + 3.8 * Math.sin(time * Math.PI * 2 / PHYSICS.catcherPeriod);
}
