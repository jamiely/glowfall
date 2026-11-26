/** Small synthesized SFX bus, adapted from Neon Reef's gesture unlock/envelope pattern. */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private note = 0;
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
  }
  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('glowfall-muted', this.muted ? '1' : '0');
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.35, this.ctx.currentTime, 0.02);
  }
  private tone(frequency: number, duration: number, volume: number, delay = 0, fm = false) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    this.voiceEnds = this.voiceEnds.filter(t => t > ctx.currentTime);
    if (this.voiceEnds.length >= 12) return;
    const at = ctx.currentTime + delay, end = at + duration;
    this.voiceEnds.push(end);
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.setValueAtTime(frequency, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(this.master);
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
}
