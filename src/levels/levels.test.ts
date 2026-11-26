import { expect, it } from 'vitest';
import { LEVEL_COUNT, loadLevel, validateLevel } from './index';
import { Rng } from '../rng';

it('loads all six authored levels: in bounds, non-overlapping, enough candidates, seeded colours', () => {
  expect(LEVEL_COUNT).toBe(6);
  for (let i = 0; i < LEVEL_COUNT; i++) {
    const level = loadLevel(i, new Rng(42));
    expect(validateLevel(level), level.name).toEqual([]);
    expect(level.pegs.filter(p => p.orangeCandidate).length).toBeGreaterThanOrEqual(28);
    expect(loadLevel(i, new Rng(42))).toEqual(level);
    expect(loadLevel(i, new Rng(43)).pegs.map(p => p.color)).not.toEqual(level.pegs.map(p => p.color));
  }
});
