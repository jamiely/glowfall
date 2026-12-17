import type { GameCore } from '../game';
import type { SoundEngine } from '../audio/sound';
import { RAPID } from '../config';
import { LEVEL_COUNT } from '../levels';
import { motion } from '../render/motion';
import { LOCK_SECONDS, hiScore, type AttractPage, type Credits, type HighScore, type InitialsEntry } from '../rules/arcade';

interface ArcadeView {
  credits: Credits; scores: HighScore[]; initials: InitialsEntry | null;
  continueSeconds: number | null; attract: AttractPage | null; now: number;
}

const number = (n: number) => String(n).padStart(7, '0');

/** The default rapid mode needs to say when another press will actually launch. */
export function flightPrompt(core: GameCore, held: boolean) {
  const g = core.rules;
  if (g.overtime) return 'OVERTIME';
  if (!core.rapid) return 'LET IT FALL';
  if (core.rapidReady) return held ? 'RELEASE TO FIRE AGAIN' : 'PRESS SPACE TO FIRE AGAIN';
  if (g.balls === 0) return core.liveLaunches === 1 ? 'FINAL SHOT IN PLAY' : 'FINAL SHOTS IN PLAY';
  if (core.liveLaunches >= RAPID.maxLaunches) return `RAPID FULL · ${core.liveLaunches} / ${RAPID.maxLaunches} LIVE`;
  return 'RAPID RECHARGING';
}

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
  private displayed = 0;
  private lastTime = 0;
  private lastTally = 0;
  private creditLabel: HTMLElement;
  private extra: HTMLElement;
  private motionLabel: HTMLElement;
  private rapidLabel: HTMLElement;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <header class="hud-top">
        <div class="brand"><span class="brand-mark">◉</span> GLOWFALL <span class="edition">VOL. 01</span></div>
        <div class="scoreboard"><div class="score-block"><span class="eyebrow">SCORE</span><strong id="score">0000000</strong></div>
          <div class="hi-block"><span class="eyebrow">HI SCORE</span><strong id="high">0000000</strong></div></div>
        <div class="metadata"><div><span class="eyebrow">LEVEL</span><strong id="level">01 / ${LEVEL_COUNT}</strong></div>
          <div><span class="eyebrow">MULTIPLIER</span><strong id="multiplier">×1</strong></div>
          <div><span class="eyebrow">BALLS</span><strong id="balls">● 10</strong></div></div>
        <div class="side-note">TIME YOUR SHOT.<br>LIGHT THE ORANGE.<br>LET IT FALL.</div>
      </header>
      <main class="arena"><div id="viewport" aria-label="Glowfall peg field">
        <div id="speed" hidden>HOLDING · ×2</div>
        <div id="overlay" class="overlay"><div class="overlay-card">
          <h1>GLOW<span>FALL</span></h1><p>One shot. A thousand possibilities.</p><div id="arcade-extra"></div><div class="overlay-action">PRESS SPACE TO START</div></div></div>
      </div></main>
      <footer class="hud-bottom"><div class="target-heading"><span class="eyebrow">ORANGE TARGETS</span><strong id="orange"></strong></div>
        <div class="orange-meter"></div>
        <div class="legend"><span class="blue">●</span> LIGHT · <span class="amber">●</span> CLEAR · <span class="lime">●</span> POWER</div>
        <div class="status"><strong id="prompt">PRESS SPACE TO START</strong><span id="subtitle">FREE PLAY · NO CREDITS NEEDED</span></div>
        <div class="utility"><span id="credits">FREE PLAY</span><span id="motion" title="Press R to toggle calm motion">R · WILD</span><span id="rapid" title="Press V to toggle rapid">V · RAPID</span><button id="sound" type="button">SOUND ON</button></div>
      </footer>`;
    const get = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
    this.viewport = get('viewport'); this.soundButton = get('sound') as HTMLButtonElement;
    this.score = get('score'); this.high = get('high'); this.level = get('level');
    this.multiplier = get('multiplier'); this.balls = get('balls'); this.orange = get('orange');
    this.prompt = get('prompt'); this.subtitle = get('subtitle'); this.overlay = get('overlay'); this.speed = get('speed');
    this.segments = [...root.querySelectorAll<HTMLElement>('.orange-meter i')];
    this.creditLabel = get('credits'); this.extra = get('arcade-extra'); this.motionLabel = get('motion'); this.rapidLabel = get('rapid');
  }
  update(core: GameCore, sound: SoundEngine, fastForward: boolean, arcade: ArcadeView) {
    const g = core.rules;
    const dt = Math.min(0.1, arcade.now - this.lastTime); this.lastTime = arcade.now;
    const liveScore = g.score + g.liveScore;
    if (liveScore < this.displayed) this.displayed = liveScore;
    this.displayed = Math.min(liveScore, this.displayed + Math.max(100, (liveScore - this.displayed) * dt * 5));
    if (liveScore - this.displayed < 10) this.displayed = liveScore;
    if (liveScore !== this.displayed && arcade.now - this.lastTally > 0.06 && !arcade.attract) { sound.tally(); this.lastTally = arcade.now; }
    this.score.textContent = number(Math.floor(this.displayed)); this.high.textContent = number(hiScore(arcade.scores, Math.floor(this.displayed)));
    this.level.textContent = `${String(g.level.id).padStart(2, '0')} / ${LEVEL_COUNT}`;
    this.multiplier.textContent = `×${g.multiplier}`;
    if (g.multiplier !== this.lastMultiplier) {
      // Squash-and-stretch pop on the multiplier (scale only in calm motion).
      const pop = motion.calm ? [{ color: '#fff6de' }, { color: '#ffd64a' }] :
        [{ transform: 'scale(1.8, .6) rotate(-8deg)', color: '#fff6de' }, { transform: 'scale(.85, 1.25) rotate(4deg)', offset: .45 }, { transform: 'none', color: '#ffd64a' }];
      this.multiplier.animate(pop, { duration: 500, easing: 'cubic-bezier(.2, 1.6, .4, 1)' });
      // Wild: the meter flashes and stretches. Calm: no brightness flash, only a brief small swell.
      this.orange.parentElement!.parentElement!.querySelector('.orange-meter')!.animate(motion.calm ?
        [{ transform: 'scale(1.04)' }, { transform: 'none' }] :
        [{ filter: 'brightness(1.6)', transform: 'scaleY(1.5)' }, { filter: 'brightness(1)', transform: 'none' }], { duration: 500 });
      this.lastMultiplier = g.multiplier;
    }
    this.balls.textContent = `● ${String(g.balls).padStart(2, '0')}`;
    const cleared = g.orangeTotal - g.orangesLeft;
    this.orange.textContent = `${String(cleared).padStart(2, '0')} / ${g.orangeTotal}`;
    if (this.segments.length !== g.orangeTotal) {
      const meter = this.orange.parentElement!.parentElement!.querySelector('.orange-meter')!;
      meter.innerHTML = '<i></i>'.repeat(g.orangeTotal);
      this.segments = [...meter.querySelectorAll<HTMLElement>('i')];
    }
    this.segments.forEach((s, i) => { s.classList.toggle('lit', i < cleared); });
    const prompts = {
      title: 'PRESS SPACE TO START', aim: 'PRESS SPACE TO FIRE', flight: flightPrompt(core, fastForward),
      clearing: `SHOT +${g.shotScore.toLocaleString('en-US')}`, 'level-clear': 'LEVEL CLEAR · PRESS SPACE',
      'game-over': 'RUN OVER · PRESS SPACE', complete: 'ALL LEVELS CLEARED · PRESS SPACE',
    };
    this.prompt.textContent = prompts[g.phase];
    this.prompt.classList.toggle('rapid-ready', !arcade.attract && g.phase === 'flight' && core.rapidReady);
    this.subtitle.textContent = g.phase === 'flight' ? `${core.rapid && !g.overtime ? `${core.liveLaunches} / ${RAPID.maxLaunches} SHOTS LIVE · ` : ''}HOLD SPACE TO FAST-FORWARD` :
      g.phase === 'aim' ? `NEXT · ${g.nextBall.toUpperCase()}${g.lastCall ? ' · GOLD PATH = ORANGE' : ''}` : g.notice || `${g.level.name.toUpperCase()} · ${g.level.power.toUpperCase()}`;
    this.speed.hidden = !fastForward || g.phase !== 'flight';
    this.soundButton.textContent = sound.muted ? 'SOUND OFF' : 'SOUND ON';
    this.motionLabel.textContent = motion.calm ? 'R · CALM' : 'R · WILD';
    this.rapidLabel.textContent = core.rapid ? 'V · RAPID' : 'V · ONE BY ONE';
    const startPrompt = arcade.credits.canStart ? 'PRESS SPACE TO START' : 'INSERT CREDIT';
    this.creditLabel.textContent = arcade.credits.enabled ? `CREDITS ${arcade.credits.balance}` : 'FREE PLAY';
    if (g.phase === 'title' || g.phase === 'game-over' || arcade.attract) this.prompt.textContent = startPrompt;
    if (arcade.attract === 'demo') this.prompt.textContent = 'DEMO · ' + startPrompt;
    if (arcade.continueSeconds !== null) this.prompt.textContent = `CONTINUE? ${arcade.continueSeconds} · ${arcade.credits.canStart ? 'PRESS SPACE' : 'INSERT CREDIT'}`;
    if (arcade.initials) this.prompt.textContent = 'TAP TO CHANGE · HOLD TO LOCK';
    const banner = arcade.attract !== 'demo' && (['title', 'level-clear', 'game-over', 'complete'].includes(g.phase) || !!arcade.initials || !!arcade.attract);
    this.overlay.hidden = !banner;
    if (banner) {
      this.overlay.dataset.kind = g.phase;
      const title = arcade.initials ? 'HIGH<span>SCORE</span>' : arcade.attract === 'scores' ? 'HALL OF<span>GLOW</span>' : arcade.attract === 'how' ? 'HOW TO<span>PLAY</span>' : g.phase === 'title' || arcade.attract === 'title' ? 'GLOW<span>FALL</span>' : g.phase === 'level-clear' ? 'FIELD<span>CLEARED</span>' : g.phase === 'complete' ? 'ALL ACTS<span>COMPLETE</span>' : 'BEAUTIFUL<span>FALL</span>';
      const heading = this.overlay.querySelector('h1')!;
      if (heading.innerHTML !== title) heading.innerHTML = title;
      // Keep short logos huge, but fit the longest line of every title to the field.
      heading.style.setProperty('--len', String(Math.max(...[...heading.childNodes].map(line => line.textContent?.length ?? 0))));
      this.overlay.querySelector('p')!.textContent = g.phase === 'title' ? 'Time your shot. Light every orange.' :
        g.phase === 'level-clear' ? g.notice : `FINAL SCORE ${g.score.toLocaleString('en-US')}`;
      let extra = '';
      if (arcade.initials) {
        const entry = arcade.initials;
        extra = `<div class="initials" aria-label="Initials ${entry.text}">${[...entry.text].map((letter, i) => `<div class="initial ${i < entry.index ? 'locked' : i === entry.index ? 'current' : ''}">${letter}<i style="transform:scaleX(${i < entry.index ? 1 : i === entry.index ? entry.progress(arcade.now) : 0})"></i></div>`).join('')}</div>`;
        this.overlay.querySelector('p')!.textContent = `Tap to change a letter. Hold ${LOCK_SECONDS} s to lock.\nAfter 10 s idle, initials save as shown.`;
      } else if (arcade.attract === 'scores') {
        extra = `<ol class="high-scores">${arcade.scores.map(s => `<li><span>${s.initials}</span><strong>${number(s.score)}</strong></li>`).join('') || '<li>YOUR NAME COULD BE HERE</li>'}</ol>`;
        this.overlay.querySelector('p')!.textContent = 'THE TOP TEN';
      } else if (arcade.attract === 'how') {
        extra = '<div class="instructions">01 · PRESS WHEN THE ARROW POINTS WHERE YOU WANT<br>02 · LIGHT EVERY ORANGE TARGET<br>03 · CATCH THE BALL FOR ANOTHER SHOT</div>';
        this.overlay.querySelector('p')!.textContent = 'Timing is everything.';
      }
      if (this.extra.innerHTML !== extra) this.extra.innerHTML = extra;
      this.overlay.querySelector('.overlay-action')!.textContent = arcade.initials ? 'TAP · CHANGE / HOLD · LOCK' : arcade.continueSeconds !== null ? `CONTINUE ${arcade.continueSeconds} · ${arcade.credits.canStart ? 'PRESS SPACE' : 'INSERT CREDIT'}` : g.phase === 'level-clear' && !arcade.attract ? 'PRESS SPACE TO CONTINUE' : startPrompt;
      if (arcade.attract === 'title') this.overlay.querySelector('p')!.textContent = 'Time your shot. Light every orange.';
    }
  }
}
