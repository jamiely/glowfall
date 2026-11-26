import { expect, it } from 'vitest';
import { AIM, FIELD, PHYSICS, RULES } from '../config';
import { GameCore } from '../game';
import { GameRules } from '../rules/game';
import { Physics } from '../sim/physics';
import { Rng } from '../rng';
import { LEVEL_COUNT, loadLevel, type Peg } from './index';

function settle(core: GameCore) {
  while (core.rules.phase === 'clearing') { core.step(); core.drainCues(); }
}

/** Earliest time the real pendulum reaches an angle; no teleporting the aim. */
function waitForAngle(time: number, angle: number): number {
  const phase = Math.asin(angle / AIM.maxAngle);
  const period = 2 * AIM.sweepSeconds;
  return Math.min(...[phase, Math.PI - phase].map(p => {
    const target = p * AIM.sweepSeconds / Math.PI;
    return ((target - time) % period + period) % period;
  }));
}

/** Direct ballistic aim is useful once only isolated orange pegs remain. */
function directAngle(peg: Peg): number {
  let low = -AIM.maxAngle, high = AIM.maxAngle;
  for (let i = 0; i < 24; i++) {
    const angle = (low + high) / 2;
    const vy = Math.cos(angle) * PHYSICS.fireSpeed;
    const time = (Math.sqrt(vy * vy + 2 * PHYSICS.gravity * (peg.y - FIELD.launcherY)) - vy) / PHYSICS.gravity;
    const x = FIELD.launcherX + Math.sin(angle) * PHYSICS.fireSpeed * time;
    if (x < peg.x) low = angle; else high = angle;
  }
  return (low + high) / 2;
}

/** Forecast one shot through the real coordinator, powers, catcher and scoring.
 * Rules' RNG is shared read-only: stop in clearing, before purple relocation.
 * The winning shot is then played on the original core, never the forecast.
 */
function forecast(core: GameCore, wait: number) {
  const copy = Object.assign(Object.create(GameCore.prototype) as GameCore, core, {
    rules: Object.assign(Object.create(GameRules.prototype) as GameRules, core.rules, {
      level: { ...core.rules.level, pegs: core.rules.level.pegs.map(p => ({ ...p })) },
      hitOrder: [...core.rules.hitOrder],
    }),
    cues: [],
  });
  copy.physics = new Physics(copy.rules.level.pegs);
  copy.step(wait);
  copy.press();
  const duration = drain(copy);
  const oranges = core.rules.orangesLeft - copy.rules.orangesLeft;
  const rank = oranges * 1000 + copy.rules.hitOrder.length * 5 + (copy.rules.balls - core.rules.balls) * 400;
  return { wait, rank, duration, oranges };
}

function drain(core: GameCore): number {
  let steps = 0;
  while (core.rules.phase === 'flight' && steps < 20 / PHYSICS.dt) {
    core.step();
    core.drainCues();
    steps++;
  }
  if (core.physics.balls.length) {
    throw new Error(`Level ${core.rules.level.id} shot ${core.rules.shotNumber} did not drain in 20s`);
  }
  return steps * PHYSICS.dt;
}

// One test per level keeps each under its timeout on slower CI runners.
it.each(Array.from({ length: LEVEL_COUNT }, (_, level) => level))('a sampled-angle bot clears level %i (0-based) with the default volley stock plus earned rewards, for three seeds', level => {
  const stats = Array.from({ length: LEVEL_COUNT }, () => ({ shots: 0, minShots: Infinity, maxDuration: 0, pegs: 0, candidates: 0 }));
  for (const seed of [42, 137, 2026]) {
    {
      // Independent default-stock trials, not a proof of carry-over run balance.
      const core = new GameCore(seed);
      core.press();
      // Prepare the real level's seeded ball queue as well as its authored field.
      Object.assign(core.rules, { levelIndex: level - 1, phase: 'level-clear' });
      core.rules.nextLevel();
      core.rules.level = loadLevel(level, new Rng(seed));
      core.physics = new Physics(core.rules.level.pegs);
      expect(core.rules.balls).toBe(RULES.volleyStartBalls);
      expect(core.rules.level.id).toBe(level + 1);
      const stat = stats[level]!;
      stat.pegs = core.rules.level.pegs.length;
      stat.candidates = core.rules.level.pegs.filter(p => p.orangeCandidate).length;
      let shots = 0;
      while (core.rules.phase === 'aim' && shots < 30) {
        const angles: number[] = [];
        if (core.rules.orangesLeft <= 8) {
          for (const peg of core.rules.level.pegs) if (peg.color === 'orange' && !peg.removed) angles.push(directAngle(peg));
        }
        angles.push(...Array.from({ length: 15 }, (_, i) => (i / 14 * 2 - 1) * AIM.maxAngle * 0.95));
        const waits = [...new Set(angles.map(angle => waitForAngle(core.time, angle)))];
        let best = { wait: 0, rank: -Infinity, duration: 0 };
        for (const wait of waits) {
          const shot = forecast(core, wait);
          stat.maxDuration = Math.max(stat.maxDuration, shot.duration);
          if (shot.rank > best.rank) best = shot;
          if (shot.oranges === core.rules.orangesLeft || best.rank >= 5000) break;
        }
        core.step(best.wait);
        core.press();
        stat.maxDuration = Math.max(stat.maxDuration, drain(core));
        settle(core);
        shots++;
      }
      stat.shots += shots;
      stat.minShots = Math.min(stat.minShots, shots);
      console.log(`bot seed=${seed} level=${level + 1} shots=${shots} balls=${core.rules.balls} left=${core.rules.orangesLeft} phase=${core.rules.phase}`);
      expect(core.rules.phase, `seed=${seed} level=${level + 1} shots=${shots} left=${core.rules.orangesLeft}`).toBe('level-clear');
      expect(core.rules.orangesLeft).toBe(0);
    }
  }
  const stat = stats[level]!, average = stat.shots / 3;
  console.log(`level ${level + 1}: pegs=${stat.pegs}, candidates=${stat.candidates}, average balls fired=${average.toFixed(2)}, max shot=${stat.maxDuration.toFixed(3)}s`);
}, 60_000);
