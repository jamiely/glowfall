import { describe, expect, it } from 'vitest';
import { GameRules, multiplierFor } from './game';
import { RULES } from '../config';

const game = () => { const g = new GameRules(42); g.start(); g.fire(); return g; };
const settle = (g: GameRules) => { g.endShot(); g.tick(10); };

describe('pure game rules', () => {
  it('uses the exact orange multiplier tiers', () => {
    expect([0, 9, 10, 14, 15, 18, 19, 21, 22, 25].map(multiplierFor)).toEqual([1, 1, 2, 2, 3, 3, 5, 5, 10, 10]);
  });
  it('last orange lights Overtime, then wins and pays unused balls without consuming them', () => {
    const g = game();
    const oranges = g.level.pegs.filter(p => p.color === 'orange');
    for (const p of oranges.slice(0, -1)) g.hit(p.id);
    expect(g.overtime).toBe(false);
    g.hit(oranges.at(-1)!.id);
    expect(g.overtime).toBe(true);
    expect(g.bucket(5)).toBe(100_000);
    g.endShot();
    const score = g.score, balls = g.balls;
    g.tick(10);
    expect(g.phase).toBe('level-clear');
    expect(g.score - score).toBe(balls * RULES.unusedBallPay);
    expect(g.balls).toBe(balls + 3);
    g.nextLevel();
    expect(g.level.id).toBe(2);
    expect(g.balls).toBe(balls + 3);
  });
  it('ends a run at zero balls with oranges remaining', () => {
    const g = game();
    g.balls = 0;
    settle(g);
    expect(g.phase).toBe('game-over');
    expect(g.fire()).toBe(false);
  });
  it('awards one free ball at 25k, not below and not repeatedly', () => {
    for (const points of [24_999, 25_000, 100_000]) {
      const g = game();
      g.shotBonus = points;
      const balls = g.balls;
      g.endShot();
      g.endShot();
      expect(g.balls - balls).toBe(points >= 25_000 ? 1 : 0);
    }
  });
  it('lights and scores once, catches for a free ball, and relocates purple', () => {
    const g = game();
    const purple = g.level.pegs.find(p => p.color === 'purple')!;
    g.hit(purple.id);
    const points = g.shotScore;
    g.hit(purple.id);
    expect(g.shotScore).toBe(points);
    const balls = g.balls;
    g.catchBall();
    expect(g.balls).toBe(balls + 1);
    settle(g);
    expect(g.phase).toBe('aim');
    expect(g.level.pegs.filter(p => !p.removed && p.color === 'purple')).toHaveLength(1);
    expect(purple.removed).toBe(true);
  });
  it('guide lasts the next three shots and shockwave lights its neighbours', () => {
    const g = game();
    g.level.power = 'guide';
    g.hit(g.level.pegs.find(p => p.color === 'green')!.id);
    settle(g);
    expect(g.guideShots).toBe(3);
    for (const remaining of [2, 1, 0]) { g.fire(); settle(g); expect(g.guideShots).toBe(remaining); }
    const h = game();
    h.level.power = 'shockwave';
    h.hit(h.level.pegs.find(p => p.color === 'green')!.id);
    expect(h.hitOrder.length).toBeGreaterThan(1);
  });
  it('continue restarts the same level from a full field with the given score and balls', () => {
    const g = game();
    for (const p of g.level.pegs.filter(p => p.color === 'orange').slice(0, 9)) g.hit(p.id);
    g.balls = 0;
    settle(g);
    expect(g.phase).toBe('game-over');
    g.continueRun(0, 5);
    expect([g.phase, g.level.id, g.score, g.balls, g.multiplier]).toEqual(['aim', 1, 0, 5, 1]);
    expect(g.level.pegs.filter(p => p.removed || p.lit)).toEqual([]);
    expect(g.orangesLeft).toBe(g.orangeTotal);
  });
  it('green emits multiball and big-ball powers only once', () => {
    const g = game();
    const green = g.level.pegs.find(p => p.color === 'green')!;
    expect(g.hit(green.id)).toContainEqual({ type: 'power', power: 'multiball' });
    expect(g.hit(green.id)).toEqual([]);
    const h = game();
    h.level.power = 'big-ball';
    expect(h.hit(h.level.pegs.find(p => p.color === 'green')!.id)).toContainEqual({ type: 'power', power: 'big-ball' });
  });
});
