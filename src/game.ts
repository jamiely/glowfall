import { catcherX, FIELD, launcherAngle, PHYSICS, RAPID, RULES, VIEW } from './config';
import { BALLS, type BallType } from './balls';
import { GameRules, type Effect } from './rules/game';
import { Physics, type Ball } from './sim/physics';
import { updateLevelMotion, type Peg } from './levels';

export type Cue =
  | { type: 'hit' | 'pop'; peg: Peg; points: number }
  | { type: 'label'; x: number; y: number; text: string }
  /** A big shout across the field (power names, FREE BALL!). */
  | { type: 'stamp'; text: string }
  | { type: 'fire'; ballType?: BallType }
  | { type: 'split' }
  | { type: 'catch'; x: number; catcherX: number; points: number; refunded: boolean }
  | { type: 'free-ball'; reason: 'catch' | 'empty' | 'score' }
  | { type: 'clear' | 'steel' | 'overtime' };

/** Platform-independent coordinator, shared by the browser and headless soak test. */
export class GameCore {
  rules: GameRules;
  physics: Physics;
  rapid = true;
  private lastFire = -Infinity;
  private announced = 0;
  /** Real-time seconds remaining for the tiny impact pause on an objective hit. */
  private hitStop = 0;
  time = 0;
  cues: Cue[] = [];
  constructor(seed: number) {
    this.rules = new GameRules(seed);
    this.physics = new Physics(this.rules.level.pegs);
  }
  get angle() { return launcherAngle(this.time); }
  get catcher() { return catcherX(this.time); }
  get catcherWidth() { return PHYSICS.catcherWidth * (this.rules.wideCatcherShots ? 2 : 1); }
  get liveLaunches() { return this.rules.shots.size; }
  /** Player-facing rapid readiness: useful while other launches are still falling. */
  get rapidReady() {
    return this.rapid && this.rules.phase === 'flight' && !this.rules.overtime && this.rules.balls > 0 &&
      this.liveLaunches < RAPID.maxLaunches && this.time - this.lastFire >= RAPID.cooldown - 1e-9;
  }
  get lastApproach() {
    if (this.rules.phase !== 'flight' || this.rules.overtime || this.rules.orangesLeft !== 1) return false;
    const peg = this.rules.level.pegs.find(p => p.color === 'orange' && !p.lit && !p.removed)!;
    return this.physics.balls.some(b => Math.hypot(b.x - peg.x, b.y - peg.y) < 2.2 &&
      (peg.x - b.x) * b.vx + (peg.y - b.y) * b.vy > 0);
  }
  get timeScale() { return this.hitStop > 0 ? 0.1 : this.lastApproach ? VIEW.slowMotion : 1; }
  press() {
    const phase = this.rules.phase;
    const type = this.rules.currentBall;
    if (phase === 'title' || phase === 'game-over' || phase === 'complete') {
      this.rules.start(); this.resetPhysics();
    } else if (phase === 'level-clear') {
      this.rules.nextLevel(); this.resetPhysics();
    } else if ((phase === 'aim' || this.rapidReady) && this.rules.fire(this.rapid)) {
      this.lastFire = this.time;
      const angle = this.angle, spec = BALLS[type];
      const ball = this.physics.spawn(FIELD.launcherX, FIELD.launcherY, Math.sin(angle) * PHYSICS.fireSpeed * spec.speed, Math.cos(angle) * PHYSICS.fireSpeed * spec.speed, PHYSICS.ballRadius * spec.size);
      ball.type = type;
      ball.shotId = this.rules.shotNumber;
      this.cues.push({ type: 'fire', ballType: type });
      if (BALLS[type].stamp) this.cues.push({ type: 'stamp', text: BALLS[type].stamp });
    }
  }
  /** Continue on the level the run ended on, with physics rebuilt on its fresh field. */
  continueRun(score: number, balls: number) {
    this.rules.continueRun(score, balls); this.resetPhysics();
  }
  private resetPhysics() {
    this.physics = new Physics(this.rules.level.pegs);
    this.time = 0;
    this.lastFire = -Infinity;
    this.announced = 0;
    this.hitStop = 0;
  }
  private effects(effects: Effect[], ball?: Ball) {
    for (const e of effects) {
      if (e.type === 'bonus') {
        if (e.text.includes('FREE BALL')) this.cues.push({ type: 'free-ball', reason: e.text === 'FREE BALL!' ? 'empty' : 'score' });
        if (e.text === 'FREE BALL!') { this.cues.push({ type: 'stamp', text: e.text }); continue; }
        this.cues.push({ type: 'label', x: ball?.x ?? 5, y: ball?.y ?? 6,
          text: `${e.text}${e.points ? ` +${e.points.toLocaleString('en-US')}` : ''}` });
      } else {
        if (e.power === 'multiball' && ball) {
          const copy = this.physics.spawn(ball.x, ball.y, -ball.vx + 1, -Math.max(3, Math.abs(ball.vy)), ball.radius);
          copy.type = ball.type;
          copy.shotId = ball.shotId;
          copy.fireball = ball.fireball; copy.magnet = ball.magnet; copy.gumball = ball.gumball;
        } else if (e.power === 'big-ball') {
          for (const b of this.physics.balls) b.radius = Math.max(b.radius, PHYSICS.ballRadius * 2);
        } else if (e.power === 'fireball' || e.power === 'magnet' || e.power === 'gumball') {
          for (const b of this.physics.balls) b[e.power] = true;
        }
        const stamps = { multiball: 'MULTIBALL!', 'big-ball': 'BIG BALL!', guide: 'GUIDE!', shockwave: 'SHOCKWAVE!',
          fireball: 'FIREBALL!', magnet: 'MAGNET!', gumball: 'STICKY!', 'wide-catcher': 'BIG MOUTH!' };
        this.cues.push({ type: 'stamp', text: stamps[e.power] });
      }
    }
  }
  tick(elapsed: number) { this.hitStop = Math.max(0, this.hitStop - elapsed); }
  step(dt = PHYSICS.dt) {
    this.time += dt;
    updateLevelMotion(this.rules.level, this.time);
    if (this.rules.phase === 'flight') {
      const owners = new Map(this.physics.balls.map(b => [b.id, b.shotId || this.rules.shotNumber]));
      for (const e of this.physics.step(dt, this.rules.overtime, this.catcher, this.catcherWidth,
        (ball, peg) => this.rules.shots.get(owners.get(ball.id)!)?.hits.includes(peg.id) ?? false)) {
        if ('ballId' in e) this.rules.selectShot(owners.get(e.ballId));
        if (e.type === 'hit') {
          const ball = this.physics.balls.find(b => b.id === e.ballId);
          const before = new Set(this.rules.hitOrder);
          const overtime = this.rules.overtime;
          const peg = this.rules.level.pegs.find(p => p.id === e.pegId)!;
          if (peg.color === 'steel') this.cues.push({ type: 'steel' });
          if (peg.color === 'orange' && !peg.lit) this.hitStop = Math.max(this.hitStop, 0.06);
          this.effects(this.rules.hit(e.pegId), ball);
          if (ball?.type === 'splitter') {
            ball.type = 'comet';
            // Shards are small, unless a big-ball power on this same hit made the ball big: that size stays.
            if (ball.radius < PHYSICS.ballRadius * 2) ball.radius *= 0.7;
            for (const angle of [-0.45, 0.45]) {
              const copy = this.physics.spawn(ball.x, ball.y,
                ball.vx * Math.cos(angle) - ball.vy * Math.sin(angle),
                ball.vx * Math.sin(angle) + ball.vy * Math.cos(angle), ball.radius);
              copy.shotId = ball.shotId;
              copy.fireball = ball.fireball; copy.magnet = ball.magnet; copy.gumball = ball.gumball;
            }
            this.cues.push({ type: 'stamp', text: 'SPLIT!' }, { type: 'split' });
          }
          if (!overtime && this.rules.overtime) this.cues.push({ type: 'overtime' });
          for (const id of this.rules.hitOrder) if (!before.has(id)) {
            const peg = this.rules.level.pegs.find(p => p.id === id)!;
            this.cues.push({ type: 'hit', peg, points: this.rules.multiplier * RULES.points[peg.color] });
          }
        } else if (e.type === 'stuck-clear') {
          this.rules.removeEarly(e.pegIds);
          for (const id of e.pegIds) this.cues.push({ type: 'pop', peg: this.rules.level.pegs.find(p => p.id === id)!, points: 0 });
        } else if (e.type === 'catcher-catch' && !this.rules.overtime) {
          // The ball has already been removed by Physics. Capture its real crossing
          // position and the actual stock delta rather than placing a label at (5, 6).
          const stock = this.rules.balls;
          const bonus = this.rules.catchBall().find(e => e.type === 'bonus');
          if (bonus?.type === 'bonus') {
            const refunded = this.rules.balls > stock;
            this.cues.push({ type: 'catch', x: e.x, catcherX: this.catcher, points: bonus.points, refunded });
            if (refunded) this.cues.push({ type: 'free-ball', reason: 'catch' });
          }
        } else if (this.rules.overtime) {
          const points = this.rules.bucket(e.x);
          this.cues.push({ type: 'label', x: e.x, y: 11.8, text: `+${points.toLocaleString('en-US')}` });
        }
      }
      const alive = new Set(this.physics.balls.map(b => b.shotId || this.rules.shotNumber));
      for (const id of this.rules.shots.keys()) if (!alive.has(id)) this.effects(this.rules.endShot(id));
    }
    const oldPhase = this.rules.phase;
    for (const peg of this.rules.tick(dt)) this.cues.push({ type: 'pop', peg, points: RULES.points[peg.color] * this.rules.multiplier });
    if (oldPhase === 'clearing' && this.rules.phase === 'level-clear') this.cues.push({ type: 'clear' });
    // Entering aim with only the last oranges left: call it out once per count, so the endgame has a beat.
    if (oldPhase !== 'aim' && this.rules.phase === 'aim') {
      const left = this.rules.lastCall ? this.rules.orangesLeft : 0;
      if (left && left !== this.announced) this.cues.push({ type: 'stamp', text: left === 1 ? 'LAST ONE!' : `LAST ${left}!` });
      this.announced = left;
    }
  }
  drainCues() { return this.cues.splice(0); }
}
