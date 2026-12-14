import { PHYSICS } from './config';
import { GameCore } from './game';
import { SoundEngine } from './audio/sound';
import { Stage } from './render/stage';
import { Hud } from './ui/hud';
import { AttractCycle, ButtonLatch, ContinueOffer, Credits, InitialsEntry, addHighScore, highScores, qualifies } from './rules/arcade';
import { DemoPlayer } from './attract';
import { motion } from './render/motion';
import { rapid } from './rapid';

const CLEAR_SKIP_SECONDS = 1.5;

export class Game {
  readonly core: GameCore;
  readonly sound = new SoundEngine();
  readonly hud: Hud;
  readonly stage: Stage;
  readonly credits: Credits;
  readonly attract = new AttractCycle(performance.now() / 1000);
  scores = highScores(JSON.parse(localStorage.getItem('glowfall-scores') || '[]'));
  initials: InitialsEntry | null = null;
  offer: ContinueOffer | null = null;
  private main = new ButtonLatch();
  private keys = new Set<string>();
  private demo: DemoPlayer | null = null;
  private runFinished = false;
  private afterRecord: (() => void) | null = null;
  private finalScore = 0;
  private last = 0;
  private accumulator = 0;
  private clearAt = -Infinity;

  constructor(private root: HTMLElement, seed: number, debug = false) {
    this.core = new GameCore(seed);
    this.core.rapid = rapid.enabled;
    this.credits = new Credits(new URLSearchParams(location.search).get('credits') === '1', Number(localStorage.getItem('glowfall-credits')));
    this.hud = new Hud(root);
    this.stage = new Stage(this.hud.viewport);
    this.layout();
    addEventListener('resize', () => this.layout());
    this.hud.soundButton.addEventListener('click', e => {
      e.stopPropagation(); this.input(); this.sound.unlock(); this.sound.toggleMute();
    });
    addEventListener('keydown', e => {
      if (e.code === 'Space') {
        e.preventDefault(); this.down(e.repeat); return;
      }
      if (e.code === 'KeyC') {
        if (!e.repeat && !this.keys.has(e.code)) this.input();
        if (this.credits.down(e.repeat)) { this.saveCredits(); this.sound.unlock(); this.sound.freeBall(); }
        this.keys.add(e.code); return;
      }
      if (e.repeat || this.keys.has(e.code)) return;
      this.keys.add(e.code); this.input();
      if (e.code.startsWith('Arrow')) {
        e.preventDefault();
        this.initials?.step(e.code === 'ArrowDown' || e.code === 'ArrowLeft' ? -1 : 1, this.now());
      } else if (e.code === 'KeyM') { this.sound.unlock(); this.sound.toggleMute(); }
      else if (e.code === 'KeyR') motion.toggle();
      else if (e.code === 'KeyV') { rapid.toggle(); this.core.rapid = rapid.enabled; }
      else if (e.code === 'F11') {
        e.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen();
        else void root.requestFullscreen();
      }
    });
    addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.up();
      if (e.code === 'KeyC') this.credits.up();
    });
    root.addEventListener('pointerdown', e => {
      if ((e.target as HTMLElement).closest('button')) return;
      this.down(false);
    });
    addEventListener('pointerup', () => this.up());
    addEventListener('pointercancel', () => this.up());
    const release = () => { this.up(); this.keys.clear(); this.credits.up(); this.accumulator = 0; };
    addEventListener('blur', release);
    document.addEventListener('visibilitychange', () => { this.last = 0; release(); });
    if (debug) {
      const status = document.createElement('div'); status.className = 'debug-readout';
      status.textContent = `SEED ${seed} · 240 HZ · DEBUG`; root.append(status);
    }
    requestAnimationFrame(this.frame);
  }
  private now() { return performance.now() / 1000; }
  private saveCredits() { localStorage.setItem('glowfall-credits', String(this.credits.balance)); }
  private input() {
    if (this.attract.page !== null) {
      this.core.rules.phase = 'title'; this.demo = null; this.accumulator = 0;
    }
    this.attract.input(this.now());
  }
  private down(repeat: boolean) {
    if (!this.main.down(repeat)) return;
    this.input(); this.sound.unlock();
    if (this.initials) { this.initials.down(this.now()); return; }
    if (this.offer) {
      const result = this.offer.accept(this.credits, this.now());
      if (result) {
        this.core.continueRun(result.score, result.balls);
        this.offer = null; this.runFinished = false; this.saveCredits();
      }
      return;
    }
    // The clear celebration can only be skipped once it has had about 1.5 s to play.
    if (this.core.rules.phase === 'level-clear' && this.now() - this.clearAt < CLEAR_SKIP_SECONDS) return;
    if (['title', 'game-over', 'complete'].includes(this.core.rules.phase)) {
      if (!this.credits.spend()) return;
      this.runFinished = false; this.saveCredits();
    }
    this.core.press();
  }
  private up() { this.initials?.up(this.now()); this.main.up(); }
  private record(score: number, after: () => void) {
    if (!qualifies(this.scores, score)) { after(); return; }
    this.finalScore = score; this.initials = new InitialsEntry(this.now()); this.afterRecord = after;
  }
  private arcade(now: number) {
    if (this.initials) {
      this.initials.tick(now);
      if (this.initials.done) {
        this.scores = addHighScore(this.scores, { initials: this.initials.text, score: this.finalScore });
        localStorage.setItem('glowfall-scores', JSON.stringify(this.scores));
        this.initials = null;
        const after = this.afterRecord; this.afterRecord = null; after?.();
        this.attract.input(now);
      }
    }
    if (['game-over', 'complete'].includes(this.core.rules.phase) && !this.runFinished) {
      this.runFinished = true;
      if (this.core.rules.phase === 'game-over') {
        const offer = new ContinueOffer(this.core.rules.score, this.credits.enabled, now);
        this.offer = offer;
        if (offer.needsRecord) this.record(offer.score, () => offer.recorded(this.now()));
      } else this.record(this.core.rules.score, () => {});
    }
    if (this.offer && !this.initials && this.offer.seconds(now) === 0) {
      const offer = this.offer; this.offer = null;
      if (offer.creditMode) this.record(offer.score, () => {});
    }
    const previous = this.attract.page;
    this.attract.tick(now, !this.initials && !this.offer && ['title', 'game-over', 'complete'].includes(this.core.rules.phase));
    if (this.attract.page !== previous) {
      this.accumulator = 0;
      this.demo = this.attract.page === 'demo' ? new DemoPlayer() : null;
    }
  }
  private layout() { this.root.dataset.layout = innerHeight > innerWidth ? 'portrait' : 'landscape'; }
  private frame = (ms: number) => {
    const now = ms / 1000;
    const elapsed = this.last ? Math.min(0.1, now - this.last) : 0;
    this.last = now;
    if (!document.hidden) {
      this.arcade(now);
      const core = this.demo?.core ?? this.core;
      core.tick(elapsed);
      const fast = this.main.held && core.rules.phase === 'flight' && !this.demo;
      this.accumulator += elapsed * core.timeScale * (fast ? 2 : 1);
      let steps = 0;
      while (this.accumulator >= PHYSICS.dt && steps++ < 48) {
        const scale = core.timeScale;
        this.demo?.update(PHYSICS.dt); core.step(); this.accumulator -= PHYSICS.dt;
        // A new hit-stop starts at a real frame boundary so every orange hit reads clearly.
        if (core.timeScale < scale) { this.accumulator = 0; break; }
      }
      for (const cue of core.drainCues()) {
        if (cue.type === 'clear' && !this.demo) this.clearAt = now;
        this.stage.cue(cue);
        if (!this.demo) this.sound.cue(cue);
      }
      this.sound.update(core, !this.attract.page && !this.initials && !['title', 'game-over', 'complete'].includes(core.rules.phase));
      this.stage.render(core, now);
      this.hud.update(core, this.sound, fast, {
        credits: this.credits, scores: this.scores, initials: this.initials,
        continueSeconds: this.offer && !this.initials ? this.offer.seconds(now) : null,
        attract: this.attract.page, now,
      });
    }
    requestAnimationFrame(this.frame);
  };
}
