import { FIELD, RULES } from '../config';
import { LEVEL_COUNT, loadLevel, type Peg, type Level, type Power } from '../levels';
import { BALL_TYPES, type BallType } from '../balls';
import { Rng } from '../rng';

type Shot = { id: number; base: number; bonus: number; hits: number[]; lastY: number; long: boolean; touched: boolean; caught: boolean; guide?: boolean; wideCatcher?: boolean };

export type Phase = 'title' | 'aim' | 'flight' | 'clearing' | 'level-clear' | 'game-over' | 'complete';
export type Effect = { type: 'power'; power: Power } | { type: 'bonus'; text: string; points: number };
export function multiplierFor(oranges: number): number {
  return RULES.tiers.find(([threshold]) => oranges >= threshold)![1];
}

/** Pure rules: all time is supplied by the fixed-step caller, all chance by Rng. */
export class GameRules {
  phase: Phase = 'title';
  level: Level;
  levelIndex = 0;
  balls = RULES.startBalls;
  score = 0;
  shots = new Map<number, Shot>();
  private shot: Shot = this.newShot(0);
  private pops: { ids: number[]; time: number; index: number }[] = [];
  get shotBase() { return this.shot.base; }
  set shotBase(n: number) { this.shot.base = n; }
  get shotBonus() { return this.shot.bonus; }
  set shotBonus(n: number) { this.shot.bonus = n; }
  get hitOrder() { return this.shot.hits; }
  set hitOrder(ids: number[]) { this.shot.hits = ids; }
  get liveScore() { return [...this.shots.values()].reduce((n, s) => n + s.base * this.multiplier + s.bonus, 0); }
  selectShot(id = this.shotNumber) { const s = this.shots.get(id); if (s) this.shot = s; }
  clone(): GameRules {
    const copy = Object.assign(Object.create(GameRules.prototype) as GameRules, this);
    copy.rng = Object.assign(Object.create(Rng.prototype) as Rng, this.rng);
    copy.level = { ...this.level, pegs: this.level.pegs.map(p => ({ ...p })) };
    copy.shots = new Map([...this.shots].map(([id, s]) => [id, { ...s, hits: [...s.hits] }]));
    copy.shot = copy.shots.get(this.shot.id) ?? { ...this.shot, hits: [...this.shot.hits] };
    copy.ballQueue = [...this.ballQueue];
    copy.pops = this.pops.map(p => ({ ...p, ids: [...p.ids] }));
    return copy;
  }
  orangeCleared = 0;
  overtime = false;
  private guideLaunches = 0;
  private wideCatcherLaunches = 0;
  // Expose remaining launches, or keep the effect on until the last covered shot settles.
  get guideShots() { return this.guideLaunches || Number([...this.shots.values()].some(s => s.guide)); }
  get wideCatcherShots() { return this.wideCatcherLaunches || Number([...this.shots.values()].some(s => s.wideCatcher)); }
  shotNumber = 0;
  ballQueue: BallType[] = ['comet', 'comet'];
  get currentBall() { return this.ballQueue[0]!; }
  get nextBall() { return this.ballQueue[1]!; }
  private drawBall(): BallType {
    if (this.levelIndex === 0) return 'comet';
    const roll = this.rng.next();
    return roll < 0.4 ? 'comet' : BALL_TYPES[1 + Math.min(4, Math.floor((roll - 0.4) / 0.12))]!;
  }
  notice = '';
  private clearTime = 0;
  private get lastHitY() { return this.shot.lastY; }
  private set lastHitY(n: number) { this.shot.lastY = n; }
  private get longShotPaid() { return this.shot.long; }
  private set longShotPaid(v: boolean) { this.shot.long = v; }
  private get touched() { return this.shot.touched; }
  private set touched(v: boolean) { this.shot.touched = v; }
  private get caught() { return this.shot.caught; }
  private set caught(v: boolean) { this.shot.caught = v; }
  private levelReward = RULES.levelBalls;
  private rng: Rng;

  constructor(private seed: number) {
    this.rng = new Rng(seed);
    this.level = loadLevel(0, this.rng);
  }
  get multiplier() { return multiplierFor(this.orangeCleared * RULES.orangeCount / (this.level.orangeCount ?? RULES.orangeCount)); }
  get levelBalls() { return this.levelReward; }
  get shotScore() { return this.shotBase * this.multiplier + this.shotBonus; }
  get orangesLeft() { return this.level.pegs.filter(p => p.color === 'orange' && !p.lit && !p.removed).length; }
  get orangeTotal() { return this.level.pegs.filter(p => p.color === 'orange').length; }
  /** The last few oranges: the aim guide shows the full path, so the endgame is aiming, not blind firing. */
  get lastCall() { const left = this.orangesLeft; return !this.overtime && left > 0 && left <= RULES.lastCallOranges; }
  get fullGuide() { return this.guideShots > 0 || this.lastCall; }

  start() {
    this.rng = new Rng(this.seed);
    this.balls = RULES.startBalls;
    this.levelReward = RULES.levelBalls;
    this.score = 0;
    this.levelIndex = 0;
    this.shotNumber = 0;
    this.prepareLevel();
  }
  continueRun(score: number, balls: number) {
    if (this.phase !== 'game-over') return;
    // A continue replays the level it ended on from a full field: a fresh start, not the half-cleared leftovers.
    this.prepareLevel();
    this.score = score;
    this.balls = balls;
    this.notice = 'BACK IN THE GLOW';
  }
  private prepareLevel() {
    this.level = loadLevel(this.levelIndex, this.rng);
    this.orangeCleared = 0;
    this.overtime = false;
    this.guideLaunches = 0;
    this.wideCatcherLaunches = 0;
    this.shots.clear(); this.pops = [];
    this.resetShot();
    this.ballQueue = [this.drawBall(), this.drawBall()];
    this.phase = 'aim';
    this.notice = this.level.name;
  }
  nextLevel() {
    if (this.phase !== 'level-clear') return;
    // After the last level the run keeps going from Act 2 (level 4).
    this.levelIndex = this.levelIndex + 1 >= LEVEL_COUNT ? 3 : this.levelIndex + 1;
    this.prepareLevel();
  }
  private newShot(id: number): Shot { return { id, base: 0, bonus: 0, hits: [], lastY: 0, long: false, touched: false, caught: false }; }
  private resetShot() {
    this.shot = this.newShot(this.shotNumber);
    this.shotBase = 0;
    this.shotBonus = 0;
    this.hitOrder = [];
    this.lastHitY = 0;
    this.longShotPaid = false;
    this.touched = false;
    this.caught = false;
  }
  fire(rapid = false): boolean {
    if ((this.phase !== 'aim' && !(rapid && this.phase === 'flight')) || this.balls <= 0 || this.overtime) return false;
    this.balls--;
    this.shotNumber++;
    this.resetShot();
    if (this.guideLaunches > 0) { this.shot.guide = true; this.guideLaunches--; }
    if (this.wideCatcherLaunches > 0) { this.shot.wideCatcher = true; this.wideCatcherLaunches--; }
    this.shots.set(this.shotNumber, this.shot);
    this.ballQueue = [this.nextBall, this.drawBall()];
    this.phase = 'flight';
    this.notice = '';
    return true;
  }
  hit(pegId: number): Effect[] {
    if (this.phase !== 'flight') return [];
    const peg = this.level.pegs.find(p => p.id === pegId);
    if (peg) this.touched = true;
    if (!peg || peg.lit || peg.removed || peg.color === 'steel') return [];
    peg.lit = true;
    this.hitOrder.push(peg.id);
    this.shotBase += RULES.points[peg.color];
    if (peg.color === 'orange') this.orangeCleared++;
    const effects: Effect[] = [];
    if (!this.longShotPaid && peg.y - this.lastHitY > RULES.longShotDistance) {
      this.shotBonus += RULES.longShotBonus;
      effects.push({ type: 'bonus', text: 'LONG SHOT', points: RULES.longShotBonus });
      this.longShotPaid = true;
    }
    this.lastHitY = peg.y;
    if (peg.color === 'green') {
      effects.push({ type: 'power', power: this.level.power });
      if (this.level.power === 'wide-catcher') { this.shot.wideCatcher = true; this.wideCatcherLaunches = 3; }
      if (this.level.power === 'guide') { this.shot.guide = true; this.guideLaunches = 3; }
      if (this.level.power === 'shockwave') {
        for (const other of this.level.pegs) {
          if (!other.lit && !other.removed && other.color !== 'steel' && Math.hypot(other.x - peg.x, other.y - peg.y) < RULES.shockwaveRadius) {
            effects.push(...this.hit(other.id));
          }
        }
      }
    }
    if (this.orangesLeft === 0) { this.overtime = true; this.notice = 'OVERTIME'; }
    return effects;
  }
  removeEarly(ids: number[]) {
    for (const peg of this.level.pegs) if (ids.includes(peg.id) && peg.lit) peg.removed = true;
  }
  catchBall(): Effect[] {
    if (this.phase !== 'flight' || this.overtime) return [];
    const first = !this.caught;
    if (first) this.balls++;
    this.caught = true;
    this.shotBonus += RULES.catcherBonus;
    return [{ type: 'bonus', text: first ? 'CATCH · FREE BALL' : 'CATCH', points: RULES.catcherBonus }];
  }
  bucket(x: number): number {
    if (!this.overtime || this.phase !== 'flight') return 0;
    const index = Math.max(0, Math.min(4, Math.floor(x / FIELD.width * 5)));
    const pay = RULES.bucketPays[index]!;
    this.shotBonus += pay;
    this.notice = `OVERTIME +${pay.toLocaleString('en-US')}`;
    return pay;
  }
  endShot(id = this.shotNumber): Effect[] {
    if (this.phase !== 'flight' || !this.shots.has(id)) return [];
    this.selectShot(id);
    const effects: Effect[] = [];
    // A shot that touches nothing gets its ball back (never in Overtime, never on top of a catch).
    if (!this.touched && !this.caught && !this.overtime) {
      this.balls++;
      effects.push({ type: 'bonus', text: 'FREE BALL!', points: 0 });
    }
    if (this.hitOrder.length >= 8) {
      const points = (this.hitOrder.length - 7) * RULES.streakBonus;
      this.shotBonus += points;
      effects.push({ type: 'bonus', text: `${this.hitOrder.length} PEG STREAK`, points });
    }
    if (this.shotScore >= RULES.freeBallScore) {
      this.balls++;
      effects.push({ type: 'bonus', text: '25K · FREE BALL', points: 0 });
    }
    this.score += this.shotScore;
    this.pops.push({ ids: [...this.hitOrder], time: 0, index: 0 });
    this.shots.delete(id);
    if (!this.shots.size) { this.phase = 'clearing'; this.clearTime = 0; }
    return effects;
  }
  tick(dt: number): Peg[] {
    const popped: Peg[] = [];
    for (const pop of this.pops) {
      pop.time += dt;
      while (pop.index < pop.ids.length && pop.time >= pop.index * RULES.clearInterval) {
        const id = pop.ids[pop.index++]!;
        const peg = this.level.pegs.find(p => p.id === id)!;
        if (!peg.removed) { peg.removed = true; popped.push(peg); }
      }
    }
    this.pops = this.pops.filter(p => p.time < p.ids.length * RULES.clearInterval + 0.55);
    if (this.phase !== 'clearing') return popped;
    this.clearTime += dt;
    if (!this.pops.length && this.clearTime >= 0.55) {
      if (this.orangesLeft === 0) {
        const pay = this.balls * RULES.unusedBallPay;
        this.score += pay;
        this.notice = `UNUSED BALLS +${pay.toLocaleString('en-US')} · +${this.levelReward} BALLS`;
        this.balls += this.levelReward;
        this.phase = 'level-clear';
      } else if (this.balls === 0) {
        this.phase = 'game-over';
        this.notice = 'A BEAUTIFUL FALL';
      } else {
        this.relocatePurple();
        this.phase = 'aim';
        this.notice = '';
      }
    }
    return popped;
  }
  private relocatePurple() {
    for (const p of this.level.pegs) if (p.color === 'purple' && !p.removed) p.color = 'blue';
    const blue = this.level.pegs.filter(p => !p.removed && p.color === 'blue');
    if (blue.length) blue[Math.floor(this.rng.next() * blue.length)]!.color = 'purple';
  }
}
