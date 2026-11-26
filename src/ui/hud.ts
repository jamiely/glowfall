import type { GameCore } from '../game';
import type { SoundEngine } from '../audio/sound';

const number = (n: number) => n.toLocaleString('en-US').padStart(7, '0');

export class Hud {
  readonly viewport: HTMLElement;
  readonly soundButton: HTMLButtonElement;
  private score: HTMLElement;
  private high: HTMLElement;
  private level: HTMLElement;
  private multiplier: HTMLElement;
  private balls: HTMLElement;
  private orange: HTMLElement;
  private segments: HTMLElement[];
  private prompt: HTMLElement;
  private subtitle: HTMLElement;
  private overlay: HTMLElement;
  private speed: HTMLElement;
  private lastMultiplier = 1;
  private best = 0;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <header class="hud-top">
        <div class="brand"><span class="brand-mark">◉</span> GLOWFALL <span class="edition">VOL. 01</span></div>
        <div class="scoreboard"><div class="score-block"><span class="eyebrow">SCORE</span><strong id="score">0000000</strong></div>
          <div class="hi-block"><span class="eyebrow">SESSION HI</span><strong id="high">0000000</strong></div></div>
        <div class="metadata"><div><span class="eyebrow">LEVEL</span><strong id="level">01 / 06</strong></div>
          <div><span class="eyebrow">MULTIPLIER</span><strong id="multiplier">×1</strong></div>
          <div><span class="eyebrow">BALLS</span><strong id="balls">● 10</strong></div></div>
        <div class="side-note">TIME YOUR SHOT.<br>LIGHT THE ORANGE.<br>LET IT FALL.</div>
      </header>
      <main class="arena"><div id="viewport" aria-label="Glowfall peg field">
        <div id="speed" hidden>HOLDING · ×2</div>
        <div id="overlay" class="overlay"><div class="overlay-card"><div class="eyebrow">A ONE-BUTTON ARCADE</div>
          <h1>GLOW<span>FALL</span></h1><p>One shot. A thousand possibilities.</p><div class="overlay-action">PRESS SPACE TO START</div></div></div>
      </div></main>
      <footer class="hud-bottom"><div class="target-heading"><span class="eyebrow">ORANGE TARGETS</span><strong id="orange">0 / 25</strong></div>
        <div class="orange-meter">${'<i></i>'.repeat(25)}</div>
        <div class="legend"><span class="blue">●</span> LIGHT · <span class="amber">●</span> CLEAR · <span class="lime">●</span> POWER</div>
        <div class="status"><strong id="prompt">PRESS SPACE TO START</strong><span id="subtitle">FREE PLAY · NO CREDITS NEEDED</span></div>
        <div class="utility"><span>FREE PLAY</span><button id="sound" type="button">SOUND ON</button></div>
      </footer>`;
    const get = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
    this.viewport = get('viewport'); this.soundButton = get('sound') as HTMLButtonElement;
    this.score = get('score'); this.high = get('high'); this.level = get('level');
    this.multiplier = get('multiplier'); this.balls = get('balls'); this.orange = get('orange');
    this.prompt = get('prompt'); this.subtitle = get('subtitle'); this.overlay = get('overlay'); this.speed = get('speed');
    this.segments = [...root.querySelectorAll<HTMLElement>('.orange-meter i')];
  }
  update(core: GameCore, sound: SoundEngine, fastForward: boolean) {
    const g = core.rules;
    const liveScore = g.score + (g.phase === 'flight' ? g.shotScore : 0);
    this.best = Math.max(this.best, liveScore);
    this.score.textContent = number(liveScore); this.high.textContent = number(this.best);
    this.level.textContent = `${String(g.level.id).padStart(2, '0')} / 06`;
    this.multiplier.textContent = `×${g.multiplier}`;
    if (g.multiplier !== this.lastMultiplier) {
      this.multiplier.animate([{ transform: 'scale(1.5)', color: '#fff' }, { transform: 'scale(1)', color: '#ffc36c' }], { duration: 500 });
      this.lastMultiplier = g.multiplier;
    }
    this.balls.textContent = `● ${String(g.balls).padStart(2, '0')}`;
    const cleared = g.orangeTotal - g.orangesLeft;
    this.orange.textContent = `${String(cleared).padStart(2, '0')} / ${g.orangeTotal}`;
    this.segments.forEach((s, i) => { s.classList.toggle('lit', i < cleared); });
    const prompts = {
      title: 'PRESS SPACE TO START', aim: 'PRESS SPACE TO FIRE', flight: g.overtime ? 'OVERTIME' : 'LET IT FALL',
      clearing: `SHOT +${g.shotScore.toLocaleString('en-US')}`, 'level-clear': 'LEVEL CLEAR · PRESS SPACE',
      'game-over': 'RUN OVER · PRESS SPACE', complete: 'SIX LEVELS CLEARED · PRESS SPACE',
    };
    this.prompt.textContent = prompts[g.phase];
    this.subtitle.textContent = g.phase === 'flight' ? 'HOLD SPACE TO FAST-FORWARD' :
      g.notice || `${g.level.name.toUpperCase()} · ${g.level.power.toUpperCase()}`;
    this.speed.hidden = !fastForward || g.phase !== 'flight';
    this.soundButton.textContent = sound.muted ? 'SOUND OFF' : 'SOUND ON';
    const banner = ['title', 'level-clear', 'game-over', 'complete'].includes(g.phase);
    this.overlay.hidden = !banner;
    if (banner) {
      const title = g.phase === 'title' ? 'GLOW<span>FALL</span>' : g.phase === 'level-clear' ? 'FIELD<span>CLEARED</span>' : g.phase === 'complete' ? 'ACT II<span>COMPLETE</span>' : 'BEAUTIFUL<span>FALL</span>';
      const heading = this.overlay.querySelector('h1')!;
      if (heading.innerHTML !== title) heading.innerHTML = title;
      this.overlay.querySelector('p')!.textContent = g.phase === 'title' ? 'Time your shot. Light every orange.' :
        g.phase === 'level-clear' ? g.notice : `FINAL SCORE ${g.score.toLocaleString('en-US')}`;
      this.overlay.querySelector('.overlay-action')!.textContent = g.phase === 'level-clear' ? 'PRESS SPACE TO CONTINUE' : 'PRESS SPACE TO START';
    }
  }
}
