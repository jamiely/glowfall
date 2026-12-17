import { expect, it } from 'vitest';
import { PHYSICS, RAPID } from '../config';
import { GameCore } from '../game';
import { flightPrompt } from './hud';

it('tells rapid players when to release, recharge, or wait for a live slot', () => {
  const core = new GameCore(42);
  core.press();
  core.press();
  expect(core.liveLaunches).toBe(1);
  expect(core.rapidReady).toBe(false);
  expect(flightPrompt(core, false)).toBe('RAPID RECHARGING');

  for (let i = 0; i < RAPID.cooldown / PHYSICS.dt; i++) core.step();
  expect(core.rapidReady).toBe(true);
  expect(flightPrompt(core, false)).toBe('PRESS SPACE TO FIRE AGAIN');
  expect(flightPrompt(core, true)).toBe('RELEASE TO FIRE AGAIN');

  for (let launch = 1; launch < RAPID.maxLaunches; launch++) {
    core.press();
    for (let i = 0; i < RAPID.cooldown / PHYSICS.dt; i++) core.step();
  }
  expect(core.liveLaunches).toBe(RAPID.maxLaunches);
  expect(core.rapidReady).toBe(false);
  expect(flightPrompt(core, false)).toBe('RAPID FULL · 3 / 3 LIVE');

  core.rules.balls = 0;
  expect(flightPrompt(core, false)).toBe('FINAL SHOTS IN PLAY');
  core.rules.overtime = true;
  expect(flightPrompt(core, false)).toBe('OVERTIME');
  core.rules.overtime = false;
  core.rapid = false;
  expect(flightPrompt(core, false)).toBe('LET IT FALL');
});
