import { expect, it } from 'vitest';
import { LEVEL_COUNT, loadLevel, updateLevelMotion, validateLevel } from './index';
import { Rng } from '../rng';
import { AIM, RULES } from '../config';
import { GameRules } from '../rules/game';

it('loads twelve ordered authored levels: in bounds, non-overlapping, enough candidates, seeded colours', () => {
  expect(LEVEL_COUNT).toBe(12);
  for (let i = 0; i < LEVEL_COUNT; i++) {
    const level = loadLevel(i, new Rng(42));
    expect(level.id).toBe(i + 1);
    expect(level.act).toBe(Math.floor(i / 3) + 1);
    expect(level.pegs.length).toBeGreaterThanOrEqual(i === 0 ? 23 : 60);
    expect(level.pegs.length).toBeLessThanOrEqual(110);
    expect(validateLevel(level), level.name).toEqual([]);
    expect(level.pegs.filter(p => p.orangeCandidate).length).toBeGreaterThanOrEqual((level.orangeCount ?? RULES.orangeCount) + 3);
    expect(loadLevel(i, new Rng(42))).toEqual(level);
    expect(loadLevel(i, new Rng(43)).pegs.map(p => p.color)).not.toEqual(level.pegs.map(p => p.color));
  }
});

it('introduces eight accessible targets, a longer guide, and proportional multiplier tiers', () => {
  const game = new GameRules(42);
  expect(game.orangeTotal).toBe(8);
  expect(game.level.pegs).toHaveLength(23);
  expect(game.level.pegs.filter(p => p.color === 'orange').every(p => p.y <= 4)).toBe(true);
  expect(game.level.guide).toBeGreaterThan(AIM.guideLengths[0]!);
  expect([0, 3, 4, 5, 6, 7, 8].map(n => {
    game.orangeCleared = n;
    return game.multiplier;
  })).toEqual([1, 1, 2, 3, 3, 5, 10]);
});

it('moves authored rings and rails with analytic velocities and no overlaps through a minute', () => {
  for (let i = 6; i < LEVEL_COUNT; i++) {
    const level = loadLevel(i, new Rng(42));
    expect(level.pegs.some(p => p.motion), level.name).toBe(true);
    for (let time = 0; time <= 60; time += 0.5) {
      updateLevelMotion(level, time);
      expect(validateLevel(level), `${level.name} at ${time}s`).toEqual([]);
    }
    updateLevelMotion(level, 2);
    const before = level.pegs.map(p => ({ x: p.x, y: p.y, vx: p.vx ?? 0, vy: p.vy ?? 0 }));
    updateLevelMotion(level, 2 + 1e-5);
    for (const peg of level.pegs) {
      expect((peg.x - before[peg.id]!.x) / 1e-5).toBeCloseTo(before[peg.id]!.vx, 3);
      expect((peg.y - before[peg.id]!.y) / 1e-5).toBeCloseTo(before[peg.id]!.vy, 3);
    }
  }
});
