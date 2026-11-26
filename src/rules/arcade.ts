/** Cabinet adapters. Time is supplied in seconds; no browser or storage dependencies. */
export class ButtonLatch {
  held = false;
  down(repeat = false) {
    if (repeat || this.held) return false;
    this.held = true;
    return true;
  }
  up() { this.held = false; }
}

/** Hold this long to lock a letter: short, so locking feels instant but a tap never locks by accident. */
export const LOCK_SECONDS = 0.35;

export class InitialsEntry {
  letters = [0, 0, 0];
  index = 0;
  private button = new ButtonLatch();
  private started = 0;
  private locked = false;
  private idle: number;
  constructor(now: number) { this.idle = now; }
  get text() { return this.letters.map(n => String.fromCharCode(65 + n)).join(''); }
  get done() { return this.index === 3; }
  down(now: number, repeat = false) {
    if (this.done || !this.button.down(repeat)) return;
    this.started = now; this.idle = now; this.locked = false;
  }
  up(now: number) {
    if (!this.button.held) return;
    this.tick(now);
    if (!this.done && !this.locked) this.step(1, now);
    this.button.up(); this.idle = now;
  }
  step(direction: number, now: number) {
    if (this.done) return;
    this.letters[this.index] = (this.letters[this.index]! + direction + 26) % 26;
    this.idle = now;
  }
  progress(now: number) { return this.button.held && !this.locked ? Math.min(1, (now - this.started) / LOCK_SECONDS) : 0; }
  tick(now: number) {
    if (this.done) return;
    if (this.button.held && !this.locked && now - this.started >= LOCK_SECONDS) {
      this.index++; this.locked = true; this.idle = now;
    }
    if (now - this.idle >= 10) this.index = 3;
  }
}

export interface HighScore { initials: string; score: number }
export function highScores(value: unknown): HighScore[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is HighScore => typeof v === 'object' && v !== null &&
    typeof v.initials === 'string' && /^[A-Z]{3}$/.test(v.initials) &&
    Number.isSafeInteger(v.score) && v.score > 0).sort((a, b) => b.score - a.score).slice(0, 10);
}
export function qualifies(table: HighScore[], score: number) {
  return score > 0 && (table.length < 10 || score > table[table.length - 1]!.score);
}
/** HI SCORE during a run: the saved best, or the live score once it beats it (a first run shows its own score). */
export function hiScore(table: HighScore[], current: number) { return Math.max(table[0]?.score ?? 0, current); }
export function addHighScore(table: HighScore[], entry: HighScore) { return highScores([...table, entry]); }

export class Credits {
  private button = new ButtonLatch();
  balance: number;
  constructor(readonly enabled: boolean, saved = 0) { this.balance = Number.isSafeInteger(saved) && saved > 0 ? saved : 0; }
  down(repeat = false) {
    if (!this.button.down(repeat) || !this.enabled) return false;
    this.balance++; return true;
  }
  up() { this.button.up(); }
  get canStart() { return !this.enabled || this.balance > 0; }
  spend() {
    if (!this.canStart) return false;
    if (this.enabled) this.balance--;
    return true;
  }
}

/** Free play banks its finished score before opening the ten-second offer. */
export class ContinueOffer {
  readonly needsRecord: boolean;
  private opened: number | null;
  constructor(readonly score: number, readonly creditMode: boolean, now: number) {
    this.needsRecord = !creditMode;
    this.opened = creditMode ? now : null;
  }
  recorded(now: number) { if (this.opened === null) this.opened = now; }
  seconds(now: number) { return this.opened === null ? 10 : Math.max(0, Math.ceil(10 - (now - this.opened))); }
  accept(credits: Credits, now: number): { balls: number; score: number } | null {
    if (this.opened === null || this.seconds(now) === 0 || !credits.spend()) return null;
    return { balls: 5, score: this.creditMode ? this.score : 0 };
  }
}

export type AttractPage = 'title' | 'demo' | 'scores' | 'how';
export class AttractCycle {
  page: AttractPage | null = null;
  private since: number;
  private changed = 0;
  constructor(now: number) { this.since = now; }
  input(now: number) { this.page = null; this.since = now; }
  tick(now: number, eligible: boolean) {
    if (!eligible) { this.input(now); return; }
    if (this.page === null) {
      if (now - this.since >= 30) { this.page = 'title'; this.changed = now; }
    } else {
      const duration = this.page === 'title' ? 6 : this.page === 'demo' ? 30 : 10;
      if (now - this.changed >= duration) {
        const pages: AttractPage[] = ['title', 'demo', 'scores', 'how'];
        this.page = pages[(pages.indexOf(this.page) + 1) % pages.length]!;
        this.changed = now;
      }
    }
  }
}
