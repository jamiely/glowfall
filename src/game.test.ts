import { expect, it } from 'vitest';
import { GameCore } from './game';
import { AIM, FIELD, PHYSICS } from './config';
import { LEVEL_COUNT, loadLevel } from './levels';
import { Rng } from './rng';
import { Physics } from './sim/physics';

it('200 seeded shots across levels 1–6 all drain or catch within 20 seconds', () => {
  const rng = new Rng(20261125);
  let maxDuration = 0;
  let catches = 0;
  let multiball = false, bigBall = false;
  for (let shot = 0; shot < 200; shot++) {
    const g = new GameCore(shot + 1);
    g.press();
    g.rules.levelIndex = shot % LEVEL_COUNT;
    g.rules.level = loadLevel(g.rules.levelIndex, rng);
    g.physics = new Physics(g.rules.level.pegs);
    g.rules.fire();
    const angle = rng.range(-AIM.maxAngle, AIM.maxAngle);
    g.physics.spawn(FIELD.launcherX, FIELD.launcherY, Math.sin(angle) * PHYSICS.fireSpeed, Math.cos(angle) * PHYSICS.fireSpeed);
    let elapsed = 0;
    while (g.rules.phase === 'flight' && elapsed < 20) {
      g.step();
      multiball ||= g.physics.balls.length > 1;
      bigBall ||= g.physics.balls.some(b => b.radius === PHYSICS.ballRadius * 2);
      for (const cue of g.drainCues()) if (cue.type === 'label' && cue.text.startsWith('CATCH')) catches++;
      elapsed += PHYSICS.dt;
    }
    expect(g.physics.balls, `shot=${shot} level=${g.rules.level.id} elapsed=${elapsed}`).toHaveLength(0);
    maxDuration = Math.max(maxDuration, elapsed);
  }
  expect(multiball).toBe(true);
  expect(bigBall).toBe(true);
  console.log(`seeded soak: 200/200 shots drained; max=${maxDuration.toFixed(3)}s; catches=${catches}; multiball=${multiball}; bigBall=${bigBall}; seed=20261125`);
}, 30_000);
