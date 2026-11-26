import { describe, expect, it } from 'vitest';
import { AIM, PHYSICS } from '../config';
import { GameCore } from '../game';
import { LEVEL_COUNT, loadLevel, type Peg } from '../levels';
import { Rng } from '../rng';
import { Physics } from './physics';

const peg = (id: number, x: number, y: number, extra: Partial<Peg> = {}): Peg => ({
  id, x, y, radius: 0.16, color: 'orange', orangeCandidate: true, lit: false, removed: false, ...extra,
});

describe('custom fixed-step physics', () => {
  it('never tunnels through a row at max speed, including grazing trajectories', () => {
    const row = Array.from({ length: 9 }, (_, i) => peg(i, i + 1, 5));
    for (const p of row) for (const offset of [-0.2, 0, 0.2]) {
      const sim = new Physics(row);
      sim.spawn(p.x + offset, 4, 0, PHYSICS.maxSpeed);
      const hits: number[] = [];
      for (let i = 0; i < 25; i++) for (const e of sim.step()) if (e.type === 'hit') hits.push(e.pegId);
      expect(hits).toContain(p.id);
    }
  });
  it('resolves a ball cradled between two unlit steel pegs within 3 seconds', () => {
    const sim = new Physics([peg(1, 4.8, 5, { color: 'steel' }), peg(2, 5.2, 5, { color: 'steel' })]);
    const ball = sim.spawn(5, 5 - Math.sqrt((0.16 + PHYSICS.ballRadius) ** 2 - 0.2 ** 2), 0, 0);
    for (let i = 0; i < 3 / PHYSICS.dt; i++) sim.step();
    expect(ball.dropping || ball.y > 5).toBe(true);
  });
  it('pops lit supports at 1.5 seconds before the forced drop', () => {
    const sim = new Physics([peg(1, 4.8, 5, { lit: true }), peg(2, 5.2, 5, { lit: true })]);
    sim.spawn(5, 5 - Math.sqrt((0.16 + PHYSICS.ballRadius) ** 2 - 0.2 ** 2), 0, 0);
    const removed: number[] = [];
    for (let i = 0; i < 2 / PHYSICS.dt; i++) for (const e of sim.step()) if (e.type === 'stuck-clear') removed.push(...e.pegIds);
    expect(removed).toEqual(expect.arrayContaining([1, 2]));
  });
  it('frees a ball trapped by a moving ring (level 9, seed 5) instead of flying forever', () => {
    const core = new GameCore(5);
    core.press();
    core.rules.levelIndex = 8;
    core.rules.level = loadLevel(8, new Rng(5));
    core.physics = new Physics(core.rules.level.pegs);
    for (let i = 0; i < 240; i++) core.step();
    core.press();
    let steps = 0;
    while (core.rules.phase === 'flight' && steps < 30 / PHYSICS.dt) { core.step(); core.drainCues(); steps++; }
    expect(core.rules.phase).not.toBe('flight');
  });
  it('lets a ball roll the length of a flat rail without popping or dropping it', () => {
    // Slow enough (8 s end to end) to outlast both watchdogs.
    const sim = new Physics([peg(1, 1, 5, { x2: 9, y2: 5, lit: true })]);
    const ball = sim.spawn(1, 5 - 0.16 - PHYSICS.ballRadius, 1, 0);
    const events: string[] = [];
    for (let i = 0; i < 12 / PHYSICS.dt && ball.x < 9; i++) for (const e of sim.step()) events.push(e.type);
    expect(ball.x).toBeGreaterThan(9);
    expect(ball.dropping).toBe(false);
    expect(events).not.toContain('stuck-clear');
  });
  it('does not force-drop a ball that keeps lighting pegs (level 7, seed 42)', () => {
    const core = new GameCore(42);
    core.press();
    core.rules.levelIndex = 6;
    core.rules.level = loadLevel(6, new Rng(42));
    core.physics = new Physics(core.rules.level.pegs);
    for (let i = 0; i < 1008; i++) core.step();
    core.press();
    for (let i = 0; i < 3.4 / PHYSICS.dt && core.rules.phase === 'flight'; i++) {
      core.step(); core.drainCues();
      expect(core.physics.balls.some(b => b.dropping)).toBe(false);
    }
  });
  it('defines an aim guide length for every act', () => {
    const acts = new Set(Array.from({ length: LEVEL_COUNT }, (_, i) => loadLevel(i, new Rng(1)).act));
    for (const act of acts) expect(AIM.guideLengths[act - 1]).toBeGreaterThan(0);
  });
  it('collides with capsules and responds to kinematic surface velocity', () => {
    const sim = new Physics([peg(1, 3, 5, { x2: 7, y2: 5, vy: -2 })]);
    const ball = sim.spawn(5, 4.6, 0, 10);
    let hit = false;
    for (let i = 0; i < 6; i++) hit ||= sim.step().some(e => e.type === 'hit');
    expect(hit).toBe(true);
    expect(ball.vy).toBeLessThan(-2);
  });
});
