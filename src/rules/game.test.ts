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
    expect(g.balls).toBe(balls + RULES.levelBalls);
    g.nextLevel();
    expect(g.level.id).toBe(2);
    expect(g.balls).toBe(balls + RULES.levelBalls);
  });
  it('last call: the full guide turns on at three unlit oranges and off in Overtime', () => {
    const g = game();
    const oranges = g.level.pegs.filter(p => p.color === 'orange');
    for (const p of oranges.slice(0, -4)) g.hit(p.id);
    expect([g.orangesLeft, g.lastCall, g.fullGuide]).toEqual([4, false, false]);
    g.hit(oranges.at(-4)!.id);
    expect([g.orangesLeft, g.lastCall, g.fullGuide]).toEqual([3, true, true]);
    g.hit(oranges.at(-3)!.id);
    expect([g.orangesLeft, g.lastCall, g.fullGuide]).toEqual([2, true, true]);
    g.hit(oranges.at(-2)!.id);
    expect(g.lastCall).toBe(true);
    g.hit(oranges.at(-1)!.id);
    expect([g.overtime, g.lastCall, g.fullGuide]).toEqual([true, false, false]);
  });
  it('ends a run at zero balls with oranges remaining', () => {
    const g = game();
    g.hit(g.level.pegs.find(p => p.color === 'blue')!.id);
    g.balls = 0;
    settle(g);
    expect(g.phase).toBe('game-over');
    expect(g.fire()).toBe(false);
  });
  it('awards one free ball at 25k, not below and not repeatedly', () => {
    for (const points of [24_999, 25_000, 100_000]) {
      const g = game();
      g.hit(g.level.pegs.find(p => p.color === 'blue')!.id);
      g.shotBase = 0; g.shotBonus = points;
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
  it.each(['guide', 'wide-catcher'] as const)('%s covers three new launches, not older settlements', power => {
    const g = game(); g.fire(true); g.fire(true);
    g.level.power = power;
    g.hit(g.level.pegs.find(p => p.color === 'green')!.id);
    const charges = () => power === 'guide' ? g.guideShots : g.wideCatcherShots;
    expect(charges()).toBe(3);
    g.endShot(1); g.endShot(2);
    expect(charges()).toBe(3);
    g.endShot(3); g.tick(10);
    expect(charges()).toBe(3);
    for (const remaining of [2, 1, 1]) {
      expect(charges()).toBeGreaterThan(0); // guide available before each launch
      expect(g.fire(true)).toBe(true);
      expect(charges()).toBe(remaining); // stays on during the last covered flight
    }
    // Settling the newest covered shot first must not end the effect on earlier ones.
    g.endShot(6);
    expect(charges()).toBe(1);
    expect(g.fire(true)).toBe(true); // uncovered launch 7
    g.endShot(4);
    expect(charges()).toBe(1);
    g.endShot(5);
    expect(charges()).toBe(0);
    expect(g.shots.has(7)).toBe(true); // uncovered flight does not extend the effect
  });
  it('continue restarts the same level from a full field with the given score and balls', () => {
    const g = game();
    g.hit(g.level.pegs.find(p => p.color === 'orange')!.id);
    g.balls = 0;
    settle(g);
    expect(g.phase).toBe('game-over');
    g.continueRun(0, 5);
    expect([g.phase, g.level.id, g.score, g.balls, g.multiplier]).toEqual(['aim', 1, 0, 5, 1]);
    expect(g.level.pegs.filter(p => p.removed || p.lit)).toEqual([]);
    expect(g.orangesLeft).toBe(g.orangeTotal);
  });
  it('refunds a shot that touches nothing, once, but not after a catch, a touch or in Overtime', () => {
    const bare = game(), balls = bare.balls;
    expect(bare.endShot()).toContainEqual({ type: 'bonus', text: 'FREE BALL!', points: 0 });
    bare.endShot();
    expect(bare.balls).toBe(balls + 1);
    const caught = game();
    caught.catchBall();
    expect(caught.endShot().map(e => e.type === 'bonus' && e.text)).not.toContain('FREE BALL!');
    const steel = game();
    steel.level.pegs[0]!.color = 'steel';
    steel.hit(0);
    expect(steel.endShot().map(e => e.type === 'bonus' && e.text)).not.toContain('FREE BALL!');
    const overtime = game();
    overtime.overtime = true;
    expect(overtime.endShot().map(e => e.type === 'bonus' && e.text)).not.toContain('FREE BALL!');
  });
  it.each([1, 2])('keeps bare refunds and pop ownership separate (touched launch %i)', touched => {
    const g = game(); g.fire(true);
    const blue = g.level.pegs.find(p => p.color === 'blue')!;
    g.selectShot(touched); g.hit(blue.id);
    const bare = 3 - touched;
    const stock = g.balls;
    expect(g.endShot(bare)).toContainEqual({ type: 'bonus', text: 'FREE BALL!', points: 0 });
    g.tick(1);
    expect(blue.removed).toBe(false);
    expect(g.balls).toBe(stock + 1);
    g.endShot(touched);
    const score = g.score;
    expect(score).toBeGreaterThan(0);
    expect(g.liveScore).toBe(0);
    g.endShot(touched); g.endShot(bare);
    expect(g.score).toBe(score);
    g.tick(1); expect(blue.removed).toBe(true);
  });
  it('refunds one catcher ball for each launch, and pays every overtime bucket while locked', () => {
    const g = game(); g.fire(true);
    const stock = g.balls;
    for (const id of [1, 2]) { g.selectShot(id); g.catchBall(); g.catchBall(); }
    expect(g.balls).toBe(stock + 2);
    expect(g.liveScore).toBe(4000);
    g.overtime = true;
    expect(g.fire(true)).toBe(false);
    for (const id of [1, 2]) { g.selectShot(id); expect(g.bucket(5)).toBe(100000); }
    g.endShot(1); g.endShot(2);
    expect(g.score).toBe(204000);
    g.endShot(1); expect(g.score).toBe(204000);
  });
  it('clones queue and RNG before forecasting a launch', () => {
    const g = new GameRules(42); g.start();
    g.phase = 'level-clear'; g.nextLevel();
    const queue = [...g.ballQueue];
    const a = g.clone(), b = g.clone();
    a.fire(); expect(g.ballQueue).toEqual(queue);
    b.fire(); expect(a.ballQueue).toEqual(b.ballQueue);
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
