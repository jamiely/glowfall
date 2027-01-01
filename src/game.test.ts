import { expect, it } from 'vitest';
import { BALL_TYPES, type BallType } from './balls';
import { GameCore } from './game';
import { AIM, FIELD, PHYSICS, RULES } from './config';
import { LEVEL_COUNT, loadLevel, type Peg, type Power } from './levels';
import { Rng } from './rng';
import { Physics } from './sim/physics';

it('launches one per press, with a 0.4s cooldown and three live launch cap; single mode waits', () => {
  for (const rapid of [true, false]) {
    const g = new GameCore(42); g.rapid = rapid; g.press();
    g.press(); g.press();
    expect(g.physics.balls).toHaveLength(1);
    expect(g.rules.balls).toBe(RULES.startBalls - 1);
    for (let i = 0; i < 96; i++) g.step();
    g.press();
    expect(g.physics.balls).toHaveLength(rapid ? 2 : 1);
    for (let i = 0; i < 96; i++) g.step();
    g.press();
    expect(g.physics.balls).toHaveLength(rapid ? 3 : 1);
    for (let i = 0; i < 96; i++) g.step();
    g.press();
    expect(g.rules.shotNumber).toBe(rapid ? 3 : 1);
    expect(g.rules.balls).toBe(RULES.startBalls - (rapid ? 3 : 1));
  }
});

it('briefly hit-stops newly lit goal pegs without slowing ordinary or already-lit hits', () => {
  const hit = (color: Peg['color'], lit = false) => {
    const g = new GameCore(42); g.rapid = false; g.press();
    g.rules.level.pegs = [peg(1, 5, 4, color), peg(100, 9, 10, 'orange')];
    g.rules.level.pegs[0]!.lit = lit;
    g.physics = new Physics(g.rules.level.pegs); g.rules.fire();
    const ball = g.physics.spawn(5, 3, 0, 5); ball.shotId = g.rules.shotNumber;
    for (let i = 0; i < 240 && !g.rules.hitOrder.length && !lit; i++) g.step();
    if (lit) for (let i = 0; i < 240; i++) g.step();
    return g;
  };
  const orange = hit('orange');
  expect(orange.rules.hitOrder).toContain(1);
  expect(orange.timeScale).toBeLessThan(1);
  orange.tick(0.03); expect(orange.timeScale).toBeLessThan(1);
  orange.tick(0.03); expect(orange.timeScale).toBe(1);
  expect(hit('blue').timeScale).toBe(1);
  expect(hit('orange', true).timeScale).toBe(1);
});

it('calls LAST 3!, LAST 2! and LAST ONE! once each when aim returns, and a continue re-arms the call', () => {
  const g = new GameCore(42); g.rapid = false; g.press();
  const oranges = g.rules.level.pegs.filter(p => p.color === 'orange');
  const shoot = (count: number) => {
    g.press(); g.step();
    for (const p of g.rules.level.pegs.filter(p => p.color === 'orange' && !p.lit).slice(0, count)) g.rules.hit(p.id);
    for (const b of g.physics.balls) { b.x = 0.3; b.y = FIELD.height + 1; b.vy = 5; }
    for (let i = 0; i < 2400 && g.rules.phase !== 'aim'; i++) g.step();
    expect(g.rules.phase).toBe('aim');
    return g.drainCues().flatMap(c => c.type === 'stamp' && c.text.startsWith('LAST') ? [c.text] : []);
  };
  g.drainCues();
  // Calling the final three targets gives the player one extra aimed shot instead of a late surprise.
  expect(shoot(oranges.length - 4)).toEqual([]);
  expect(shoot(1)).toEqual(['LAST 3!']);
  expect(shoot(1)).toEqual(['LAST 2!']);
  expect(shoot(0)).toEqual([]);
  expect(shoot(1)).toEqual(['LAST ONE!']);
  g.rules.balls = 0; g.rules.phase = 'game-over';
  g.continueRun(0, 5);
  expect(g.rules.lastCall).toBe(false);
  expect(shoot(oranges.length - 2)).toEqual(['LAST 2!']);
});

it('locks launches in overtime and settles each in-flight bucket once', () => {
  const g = new GameCore(42); g.press(); g.press();
  for (let i = 0; i < 96; i++) g.step();
  g.press();
  g.rules.overtime = true;
  const stock = g.rules.balls;
  const earned = g.rules.liveScore;
  g.press(); expect(g.rules.balls).toBe(stock);
  for (const b of g.physics.balls) { b.x = 5; b.y = FIELD.height + 1; b.vx = 0; b.vy = 5; }
  g.step();
  expect(g.rules.shots.size).toBe(0);
  expect(g.rules.score).toBe(earned + 200000);
  g.step(); expect(g.rules.score).toBe(earned + 200000);
});

it('two catches pay twice but refund only one stock ball, and a bare rapid refunds once', () => {
  const g = new GameCore(42); g.press(); const stock = g.rules.balls; g.press();
  const child = g.physics.spawn(5, 2, 0, 5); child.shotId = g.rules.shotNumber;
  const survivor = g.physics.spawn(5, 1, 0, 1); survivor.shotId = g.rules.shotNumber;
  for (const b of g.physics.balls.slice(0, 2)) { b.x = g.catcher; b.y = PHYSICS.catcherY - .01; b.vx = 0; b.vy = 5; }
  g.step();
  expect(g.physics.balls).toHaveLength(1);
  expect(g.rules.phase).toBe('flight');
  expect(g.rules.balls).toBe(stock);
  expect(g.rules.shotBonus).toBe(2000);
  const cues = g.drainCues();
  const catches = cues.filter(c => c.type === 'catch');
  expect(catches).toHaveLength(2);
  expect(catches.map(c => [c.refunded, c.points])).toEqual([[true, 1000], [false, 1000]]);
  expect(catches.every(c => Math.abs(c.x - c.catcherX) < PHYSICS.catcherWidth / 2)).toBe(true);
  expect(cues.filter(c => c.type === 'free-ball')).toEqual([{ type: 'free-ball', reason: 'catch' }]);
  g.physics.balls = []; g.step();
  expect(g.rules.balls).toBe(stock);
  const bare = new GameCore(42); bare.press(); bare.press();
  bare.physics.balls = []; bare.step(); bare.step();
  expect(bare.rules.balls).toBe(stock);
  const bareCues = bare.drainCues();
  expect(bareCues.filter(c => c.type === 'stamp' && c.text === 'FREE BALL!')).toHaveLength(1);
  expect(bareCues.filter(c => c.type === 'free-ball')).toEqual([{ type: 'free-ball', reason: 'empty' }]);
});

it('separates score-threshold and empty-shot refunds from catches', () => {
  const g = new GameCore(42); g.press(); g.press();
  g.rules.shotBonus = RULES.freeBallScore;
  g.physics.balls = [];
  g.step();
  const cues = g.drainCues();
  expect(cues.filter(c => c.type === 'free-ball')).toEqual([
    { type: 'free-ball', reason: 'empty' }, { type: 'free-ball', reason: 'score' },
  ]);
  expect(cues.some(c => c.type === 'catch')).toBe(false);
  expect(g.rules.balls).toBe(RULES.startBalls + 1);
  expect(g.rules.score).toBe(RULES.freeBallScore);
});

const peg = (id: number, x: number, y: number, color: Peg['color'] = 'blue'): Peg => ({
  id, x, y, color, orangeCandidate: color === 'orange', radius: 0.18, lit: false, removed: false,
});
function powered(power: Power, pegs: Peg[]) {
  const g = new GameCore(42); g.press();
  g.rules.level = { ...g.rules.level, power, pegs: [peg(99, 9, 3, 'green'), ...pegs, peg(100, 9, 10, 'orange')] };
  g.physics = new Physics(g.rules.level.pegs); g.rules.fire();
  g.physics.spawn(5, 2, 0, 5);
  // Use the real green-hit effects path, without relying on a pendulum angle.
  g.physics.balls[0]!.x = 9; g.physics.balls[0]!.y = 2.7;
  g.step();
  return g;
}

it('a stalled rapid ball only early-pops its own shot pegs, leaving other shots collidable', () => {
  const g = new GameCore(42); g.press();
  const a = peg(1, 3, 4), own = peg(2, 7, 4);
  g.rules.level.pegs = [a, own, peg(100, 9, 10, 'orange')];
  g.physics = new Physics(g.rules.level.pegs);
  g.press();
  g.time += 0.4; g.press();
  expect(g.rules.shots.size).toBe(2);
  const [first, b] = g.physics.balls;
  first!.x = 1; first!.y = 1; first!.vx = 0; first!.vy = 0;
  g.rules.selectShot(1); g.rules.hit(a.id);
  g.rules.selectShot(2); g.rules.hit(own.id);
  const stallOn = (p: Peg) => {
    b!.x = p.x; b!.y = p.y - p.radius - b!.radius;
    b!.vx = 0; b!.vy = 0; b!.anchorX = b!.x; b!.anchorY = b!.y;
    b!.stallTime = PHYSICS.earlyPopSeconds;
    b!.contacts.clear();
    g.step();
  };
  stallOn(a);
  expect(a.removed).toBe(false);
  expect(g.drainCues().filter(c => c.type === 'pop')).toHaveLength(0);
  stallOn(own);
  expect(own.removed).toBe(true);
  expect(g.drainCues().filter(c => c.type === 'pop').map(c => c.type === 'pop' && c.peg.id)).toEqual([own.id]);
  // Recontact proves A was not silently disabled in physics either.
  stallOn(a);
  expect(b!.contacts.has(a.id)).toBe(true);
  expect(b!.y).toBeLessThan(a.y - a.radius - b!.radius);
  expect(a.removed).toBe(false);
  expect(g.rules.shots.size).toBe(2);
});

it('fireball lights a row and a brick without bouncing; steel still bounces', () => {
  const g = powered('fireball', [peg(1, 5, 4), { ...peg(2, 4.8, 5), x2: 5.2, y2: 5 }, peg(3, 5, 6), peg(4, 5, 8, 'steel')]);
  const b = g.physics.balls[0]!; expect(b.fireball).toBe(true);
  b.x = 5; b.y = 3; b.vx = 0; b.vy = 5;
  while (b.y < 7) { g.step(); expect(b.vy).toBeGreaterThan(0); }
  expect([1, 2, 3].every(id => g.rules.level.pegs.find(p => p.id === id)!.lit)).toBe(true);
  while (b.vy > 0) g.step();
  expect(b.vy).toBeLessThan(0);
});

it('sugar magnet gently bends toward an unlit orange', () => {
  const g = powered('magnet', [peg(1, 7, 5, 'orange')]);
  const b = g.physics.balls[0]!; expect(b.magnet).toBe(true);
  b.x = 5; b.y = 3; b.vx = 0; b.vy = 2;
  const plain = new Physics(g.rules.level.pegs); const control = plain.spawn(5, 3, 0, 2);
  for (let i = 0; i < 48; i++) { g.step(); plain.step(); }
  expect(b.x).toBeGreaterThan(control.x + 0.02);
  expect(b.vx).toBeLessThan(0.61);
});

it('sticky gum pauses a new hit for a quarter second, then releases its bounce', () => {
  const g = powered('gumball', [peg(1, 5, 4)]);
  const b = g.physics.balls[0]!; expect(b.gumball).toBe(true);
  b.gumTime = 0; b.x = 5; b.y = 3; b.vx = 0; b.vy = 5;
  while (!b.gumHits.has(1)) g.step();
  const y = b.y;
  for (let i = 0; i < 58; i++) g.step();
  expect(b.y).toBe(y); expect(b.vy).toBe(0); expect(b.dropping).toBe(false);
  for (let i = 0; i < 4; i++) g.step();
  expect(b.y).toBeLessThan(y); expect(b.vy).toBeLessThan(0);
});

it('big mouth catches beyond the normal rim for four shots then reverts', () => {
  const g = powered('wide-catcher', []);
  expect(g.rules.wideCatcherShots).toBe(3);
  for (let shot = 0; shot < 5; shot++) {
    expect(g.catcherWidth).toBe(PHYSICS.catcherWidth * (shot < 4 ? 2 : 1));
    g.physics.balls = [];
    const b = g.physics.spawn(5 + PHYSICS.catcherWidth * 0.75, PHYSICS.catcherY - 0.01, 0, 5);
    const events = g.physics.step(PHYSICS.dt, false, 5, g.catcherWidth);
    expect(events.some(e => e.type === 'catcher-catch')).toBe(shot < 4);
    if (shot === 4) expect(g.physics.balls).toContain(b);
    g.rules.endShot(); g.rules.tick(10); g.rules.fire();
  }
});

it('continue rebuilds physics on the fresh field, so restored pegs collide again', () => {
  const g = new GameCore(42);
  g.press(); g.rules.fire();
  for (const p of g.rules.level.pegs.filter(p => p.color === 'blue').slice(0, 10)) g.rules.hit(p.id);
  g.rules.balls = 0; g.rules.endShot(); g.rules.tick(10);
  expect(g.physics.pegs.some(p => p.removed)).toBe(true);
  expect(g.rules.phase).toBe('game-over');
  g.continueRun(0, 5);
  expect(g.physics.pegs).toBe(g.rules.level.pegs);
  expect(g.physics.pegs.some(p => p.removed)).toBe(false);
});

it.each([false, true])('seeded soak across all 12 levels drains within 20 seconds (rapid=%s)', rapid => {
  const rng = new Rng(20261125);
  let maxDuration = 0;
  let catches = 0;
  let multiball = false, bigBall = false;
  const fired = new Set<string>();
  const shots = rapid ? 40 : 200;
  for (let shot = 0; shot < shots; shot++) {
    const g = new GameCore(shot + 1);
    g.press();
    g.rules.levelIndex = shot % LEVEL_COUNT;
    g.rules.level = loadLevel(g.rules.levelIndex, rng);
    g.physics = new Physics(g.rules.level.pegs);
    if (rapid) {
      // Cover default rapids through the real coordinator, including per-ball watchdogs.
      g.rules.ballQueue = [BALL_TYPES[shot % BALL_TYPES.length]!, 'comet'];
      g.time = rng.range(0, 2 * AIM.sweepSeconds);
      g.press();
    } else {
      // Retain the original 200-shot single-ball physics/power coverage.
      g.rules.fire();
      const angle = rng.range(-AIM.maxAngle, AIM.maxAngle);
      g.physics.spawn(FIELD.launcherX, FIELD.launcherY, Math.sin(angle) * PHYSICS.fireSpeed, Math.cos(angle) * PHYSICS.fireSpeed);
    }
    let elapsed = 0;
    while (g.rules.phase === 'flight' && elapsed < 20) {
      g.step();
      if (rapid && g.rules.shotNumber < 3 && elapsed >= g.rules.shotNumber * 0.4) g.press();
      multiball ||= g.physics.balls.length > 1;
      bigBall ||= g.physics.balls.some(b => b.radius === PHYSICS.ballRadius * 2);
      for (const cue of g.drainCues()) {
        if (cue.type === 'catch') catches++;
        if (cue.type === 'stamp') fired.add(cue.text);
      }
      elapsed += PHYSICS.dt;
    }
    expect(g.physics.balls, `shot=${shot} level=${g.rules.level.id} elapsed=${elapsed}`).toHaveLength(0);
    maxDuration = Math.max(maxDuration, elapsed);
  }
  for (const stamp of ['FIREBALL!', 'MAGNET!', 'STICKY!', 'BIG MOUTH!']) expect(fired.has(stamp), stamp).toBe(true);
  expect(multiball).toBe(true);
  expect(bigBall).toBe(true);
  console.log(`seeded soak: rapid=${rapid} ${shots}/${shots} shots drained; max=${maxDuration.toFixed(3)}s; catches=${catches}; multiball=${multiball}; bigBall=${bigBall}; seed=20261125`);
}, 30_000);

function candy(type: BallType) {
  const g = new GameCore(42); g.rapid = false; g.press();
  g.rules.level.pegs = [peg(1, 5, 4), peg(100, 9, 10, 'orange')];
  g.physics = new Physics(g.rules.level.pegs);
  g.rules.ballQueue = [type, 'comet']; g.press();
  return g;
}
function firstHit(g: GameCore) {
  const b = g.physics.balls[0]!; b.x = 5; b.y = 3; b.vx = 0; b.vy = 5;
  for (let i = 0; i < 240 && !g.rules.hitOrder.length; i++) g.step();
  expect(g.rules.hitOrder).toContain(1);
  return b;
}
it('comet is the unchanged default launch', () => {
  const g = candy('comet'), b = g.physics.balls[0]!;
  expect(b.radius).toBe(PHYSICS.ballRadius);
  expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(PHYSICS.fireSpeed);
});
it('jawbreaker plows through a peg with more speed than a comet', () => {
  const heavy = firstHit(candy('jawbreaker')), plain = firstHit(candy('comet'));
  expect(heavy.radius).toBe(PHYSICS.ballRadius * 1.5);
  expect(heavy.vy).toBeGreaterThan(0);
  expect(Math.hypot(heavy.vx, heavy.vy)).toBeGreaterThan(Math.hypot(plain.vx, plain.vy));
});
it('bouncy rebounds higher than comet', () => {
  expect(firstHit(candy('bouncy')).vy).toBeLessThan(firstHit(candy('comet')).vy);
});
it('sprinkle is smaller and fires faster', () => {
  const b = candy('sprinkle').physics.balls[0]!;
  expect(b.radius).toBe(PHYSICS.ballRadius * 0.6);
  expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(PHYSICS.fireSpeed * 1.25);
});
it('taffy holds each new peg for about 0.15 seconds', () => {
  const g = candy('taffy'), b = firstHit(g), y = b.y;
  expect(b.gumTime).toBeCloseTo(0.15, 2);
  for (let i = 0; i < 34; i++) g.step();
  expect(b.y).toBe(y);
  for (let i = 0; i < 4; i++) g.step();
  expect(b.y).toBeLessThan(y);
});
it('splitter becomes three small plain comets only on its first hit', () => {
  const g = candy('splitter'); firstHit(g);
  expect(g.physics.balls).toHaveLength(3);
  expect(g.physics.balls.every(b => b.type === 'comet' && b.radius === PHYSICS.ballRadius * 0.7)).toBe(true);
  for (let i = 0; i < 120; i++) g.step();
  expect(g.physics.balls.length).toBeLessThanOrEqual(3);
});
it('a splitter that hits a big-ball green keeps the big size in all three shards', () => {
  const g = candy('splitter');
  g.rules.level.power = 'big-ball'; g.rules.level.pegs[0]!.color = 'green';
  firstHit(g);
  expect(g.physics.balls.map(b => b.radius)).toEqual([0, 0, 0].map(() => PHYSICS.ballRadius * 2));
});
it('queue replays by seed and level one is always comet', () => {
  const sequence = (seed: number, level: number) => {
    const g = new GameCore(seed); g.press(); g.rules.levelIndex = level;
    const result = [];
    for (let i = 0; i < 40; i++) {
      result.push(g.rules.currentBall); g.rules.fire(); g.rules.endShot(); g.rules.tick(10);
    }
    return result;
  };
  expect(sequence(42, 1)).toEqual(sequence(42, 1));
  expect(new Set(sequence(42, 1)).size).toBeGreaterThan(1);
  expect(sequence(42, 0).every(t => t === 'comet')).toBe(true);
});
