import { PHYSICS } from './config';
import { GameCore } from './game';
import { SoundEngine } from './audio/sound';
import { Stage } from './render/stage';
import { Hud } from './ui/hud';

export class Game {
  readonly core: GameCore;
  readonly sound = new SoundEngine();
  readonly hud: Hud;
  readonly stage: Stage;
  private held = false;
  private last = 0;
  private accumulator = 0;

  constructor(private root: HTMLElement, seed: number, debug = false) {
    this.core = new GameCore(seed);
    this.hud = new Hud(root);
    this.stage = new Stage(this.hud.viewport);
    this.layout();
    addEventListener('resize', () => this.layout());
    this.hud.soundButton.addEventListener('click', e => { e.stopPropagation(); this.sound.unlock(); this.sound.toggleMute(); });
    addEventListener('keydown', e => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) { this.held = true; this.press(); }
      } else if (e.code === 'KeyC' && !e.repeat) {
        // Free-play credit hook: deliberately no credits in this milestone.
      } else if (e.code === 'F11') {
        e.preventDefault();
        if (!e.repeat) {
          if (document.fullscreenElement) void document.exitFullscreen();
          else void root.requestFullscreen();
        }
      }
    });
    addEventListener('keyup', e => { if (e.code === 'Space') this.held = false; });
    root.addEventListener('pointerdown', e => {
      if ((e.target as HTMLElement).closest('button')) return;
      this.held = true; this.press();
    });
    addEventListener('pointerup', () => { this.held = false; });
    addEventListener('pointercancel', () => { this.held = false; });
    addEventListener('blur', () => { this.held = false; this.accumulator = 0; });
    document.addEventListener('visibilitychange', () => { this.last = 0; this.accumulator = 0; this.held = false; });
    if (debug) {
      const status = document.createElement('div'); status.className = 'debug-readout';
      status.textContent = `SEED ${seed} · 240 HZ · DEBUG`; root.append(status);
    }
    requestAnimationFrame(this.frame);
  }
  private press() { this.sound.unlock(); this.core.press(); }
  private layout() { this.root.dataset.layout = innerHeight > innerWidth ? 'portrait' : 'landscape'; }
  private frame = (ms: number) => {
    const now = ms / 1000;
    const elapsed = this.last ? Math.min(0.1, now - this.last) : 0;
    this.last = now;
    if (!document.hidden) {
      const fast = this.held && this.core.rules.phase === 'flight';
      this.accumulator += elapsed * this.core.timeScale * (fast ? 2 : 1);
      let steps = 0;
      while (this.accumulator >= PHYSICS.dt && steps++ < 48) {
        this.core.step(); this.accumulator -= PHYSICS.dt;
      }
      for (const cue of this.core.drainCues()) {
        this.stage.cue(cue);
        if (cue.type === 'fire') this.sound.fire();
        else if (cue.type === 'hit') this.sound.hit();
        else if (cue.type === 'pop') this.sound.pop();
        else if (cue.type === 'clear') this.sound.clear();
      }
      this.stage.render(this.core, now);
      this.hud.update(this.core, this.sound, fast);
    }
    requestAnimationFrame(this.frame);
  };
}
