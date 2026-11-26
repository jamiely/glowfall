import type { Cue, GameCore } from '../game';
import { AIM } from '../config';

/** Synthesized cabinet audio; gesture unlock, envelopes and lookahead adapted from Neon Reef. */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private note = 0;
  private music: GainNode | null = null;
  private active = false;
  private tier = 1;
  private overtime = false;
  private roll = false;
  private beat = 0;
  private nextBeat = 0;
  private sweep = -1;
  private steelAt = -1;
  private voiceEnds: number[] = [];
  muted = localStorage.getItem('glowfall-muted') === '1';
  get unlocked() { return this.ctx !== null; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.35;
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -6; limiter.ratio.value = 12;
    this.master.connect(limiter).connect(this.ctx.destination);
    this.music = this.ctx.createGain(); this.music.gain.value = 0.45; this.music.connect(this.master);
    this.nextBeat = this.ctx.currentTime + 0.05;
    window.setInterval(() => this.schedule(), 25);
  }
  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('glowfall-muted', this.muted ? '1' : '0');
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.35, this.ctx.currentTime, 0.02);
  }
  private tone(frequency: number, duration: number, volume: number, delay = 0, fm = false, music = false) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    this.voiceEnds = this.voiceEnds.filter(t => t > ctx.currentTime);
    if (!music && this.voiceEnds.length >= 20) return;
    const at = ctx.currentTime + delay, end = at + duration;
    if (!music) this.voiceEnds.push(end);
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.setValueAtTime(frequency, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(music ? this.music! : this.master);
    let mod: OscillatorNode | undefined;
    let depth: GainNode | undefined;
    if (fm) {
      mod = ctx.createOscillator(); depth = ctx.createGain();
      mod.frequency.value = frequency * 2; depth.gain.setValueAtTime(frequency * 0.7, at);
      depth.gain.exponentialRampToValueAtTime(1, end);
      mod.connect(depth).connect(osc.frequency); mod.start(at); mod.stop(end);
    }
    osc.start(at); osc.stop(end);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); mod?.disconnect(); depth?.disconnect(); };
  }
  fire() { this.note = 0; this.tone(160, 0.12, 0.24); this.tone(320, 0.08, 0.12, 0.03); }
  hit() {
    const scale = [0, 2, 4, 7, 9];
    const n = this.note++;
    const semitone = scale[n % 5]! + Math.min(3, Math.floor(n / 5)) * 12;
    this.tone(330 * 2 ** (semitone / 12), 0.22, 0.14, 0, true);
  }
  pop() { this.tone(1100, 0.035, 0.035); }
  clear() { [0, 4, 7, 12].forEach((n, i) => this.tone(440 * 2 ** (n / 12), 0.5, 0.15, i * 0.11, true)); }
  tally() { this.tone(1700, 0.025, 0.025); }
  freeBall() { [0, 7, 12, 16].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 0.22, 0.1, i * 0.08, true)); }
  private stinger(green: boolean) {
    (green ? [0, 7, 14] : [0, 3, 10]).forEach((n, i) => this.tone(523 * 2 ** (n / 12), 0.4, 0.09, i * 0.035, true));
  }
  cue(cue: Cue) {
    if (cue.type === 'fire') this.fire();
    else if (cue.type === 'hit') {
      this.hit();
      if (cue.peg.color === 'purple' || cue.peg.color === 'green') this.stinger(cue.peg.color === 'green');
    } else if (cue.type === 'pop') this.pop();
    else if (cue.type === 'clear') this.clear();
    else if (cue.type === 'catch') { this.tone(220, 0.15, 0.16); this.tone(660, 0.25, 0.1, 0.05, true); }
    else if (cue.type === 'free-ball') this.freeBall();
    else if (cue.type === 'overtime') {
      [0, 4, 7, 12, 19, 24].forEach((n, i) => this.tone(262 * 2 ** (n / 12), 0.65, 0.13, i * 0.1, true));
    } else if (cue.type === 'steel' && this.ctx && this.ctx.currentTime - this.steelAt > 0.07) {
      this.steelAt = this.ctx.currentTime;
      this.tone(247, 0.16, 0.1, 0, true); this.tone(247 * 2.76, 0.09, 0.07, 0, true);
    }
  }
  update(core: GameCore, active: boolean) {
    this.active = active; this.tier = core.rules.multiplier;
    this.overtime = core.rules.overtime; this.roll = core.lastApproach;
    const sweep = Math.floor((core.time + AIM.sweepSeconds / 2) / AIM.sweepSeconds);
    if (active && core.rules.phase === 'aim' && this.sweep >= 0 && sweep !== this.sweep) this.tone(850, 0.035, 0.025);
    this.sweep = sweep;
  }
  /** 120 ms lookahead, polled every 25 ms: audio-clock timing, never frame-rate notes. */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.nextBeat < ctx.currentTime) this.nextBeat = ctx.currentTime + 0.025;
    while (this.nextBeat < ctx.currentTime + 0.12) {
      const delay = this.nextBeat - ctx.currentTime;
      const duration = this.overtime ? 0.17 : 0.32;
      if (this.active && !document.hidden) {
        const roots = [130.81, 110, 87.31, 98];
        const root = roots[Math.floor(this.beat / 8) % 4]!;
        if (this.beat % 8 === 0) [1, 2 ** (4 / 12), 1.5].forEach(r => this.tone(root * r, duration * 7, 0.035, delay, false, true));
        if (this.beat % 2 === 0) this.tone(root / 2, duration * 1.6, 0.08, delay, false, true);
        if (this.tier >= 5 || this.overtime) this.tone(root * [2, 2.5, 3, 4][this.beat % 4]!, duration * 0.9, 0.045, delay, true, true);
        if (this.tier >= 10 || this.overtime) this.tone(this.beat % 2 ? 1800 : 75, 0.045, 0.05, delay, true, true);
        if (this.roll) for (let i = 0; i < 4; i++) this.tone(85 + i * 12, 0.04, 0.12, delay + i * duration / 4, true, true);
      }
      this.beat = (this.beat + 1) % 32;
      this.nextBeat += duration;
    }
  }
}
