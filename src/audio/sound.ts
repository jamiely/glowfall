import type { Cue, GameCore } from '../game';
import { AIM } from '../config';

type Timbre = {
  wave: OscillatorType; detune: number[]; filter: BiquadFilterType; bands: number[];
  q: number; vibrato: number; attack: number; volume: number;
};

/**
 * Sugar Comet Fanfare: an original space-candy theme written for Glowfall. A bouncy four-bar tune at 144 BPM,
 * sung by squeaky alien "la la" voices over glockenspiel and celesta arpeggios and a bubbly synth bass. The second
 * half repeats it a whole step up (the triumphant key change) and lands on a sparkling chord.
 * Melody notes are [semitones above the tonic, beats]; chords are one per bar (four beats).
 */
const FANFARE = {
  tempo: 144, tonic: 261.63, finalBeats: 3, vibratoHz: 7.5, keyChange: 2,
  phrase: [
    [7, 0.5], [12, 0.5], [11, 0.5], [12, 0.5], [16, 1], [14, 0.5], [12, 0.5],
    [9, 0.5], [12, 0.5], [14, 0.5], [16, 0.5], [14, 1.5], [11, 0.5],
    [12, 0.5], [16, 0.5], [19, 0.5], [16, 0.5], [21, 1], [19, 0.5], [16, 0.5],
    [17, 0.5], [16, 0.5], [14, 0.5], [11, 0.5], [12, 2],
  ] as [number, number][],
  chords: [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [7, 11, 14]],
  /** Squeaky alien "la": a buzzy square through a bright vowel band, fast wobble. */
  voices: { wave: 'square', detune: [-14, 0, 14], filter: 'bandpass', bands: [1500, 2600], q: 4, vibrato: 30, attack: 0.02, volume: 0.1 } satisfies Timbre,
  /** Glockenspiel and celesta: bright sine pings with a short tail, an octave apart. */
  glock: { wave: 'sine', detune: [0], filter: 'highpass', bands: [600], q: 0.5, vibrato: 0, attack: 0.003, volume: 0.05 } satisfies Timbre,
  celesta: { wave: 'triangle', detune: [0, 4], filter: 'lowpass', bands: [4000], q: 0.5, vibrato: 0, attack: 0.004, volume: 0.04 } satisfies Timbre,
  /** Bubbly bass: a round triangle that blips up into each note. */
  bass: { wave: 'triangle', detune: [0], filter: 'lowpass', bands: [700], q: 6, vibrato: 0, attack: 0.006, volume: 0.13 } satisfies Timbre,
};
/** The whole tune: the phrase, then the phrase a whole step up. */
const MELODY: [number, number][] = [...FANFARE.phrase, ...FANFARE.phrase.map(([n, b]) => [n + FANFARE.keyChange, b] as [number, number])];
const PHRASE_BEATS = FANFARE.phrase.reduce((beats, note) => beats + note[1], 0);
type Celebration = {
  bus: GainNode; sources: Set<OscillatorNode>; mode: 'swell' | 'theme';
  at: number; next: number; index: number; beat: number; end: number; volume: number;
};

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
  private phase: GameCore['rules']['phase'] = 'title';
  private caught = false;
  private stampTier = 0;
  private noise: AudioBuffer | null = null;
  private finale: Celebration | null = null;
  private tallyNote = 0;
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
    if (this.muted) this.stopFinale();
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.35, this.ctx.currentTime, 0.02);
  }
  private reserveVoice(end: number, music = false) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return false;
    this.voiceEnds = this.voiceEnds.filter(t => t > ctx.currentTime);
    if (!music && this.voiceEnds.length >= 20) return false;
    if (!music) this.voiceEnds.push(end);
    return true;
  }
  private tone(frequency: number, duration: number, volume: number, delay = 0, fm = false, music = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = ctx.currentTime + delay, end = at + duration;
    if (!this.reserveVoice(end, music)) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.setValueAtTime(frequency, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(music ? this.music! : this.master!);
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
  /** One capped voice; optional formant and cents vibrato give it a cartoon vowel. */
  private bend(from: number, to: number, duration: number, volume: number, options: {
    mid?: number; delay?: number; type?: OscillatorType; formant?: [number, number]; vibrato?: number; attack?: number;
  } = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = ctx.currentTime + (options.delay ?? 0), end = at + duration;
    if (!this.reserveVoice(end)) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = options.type ?? 'sine';
    osc.frequency.setValueAtTime(from, at);
    if (options.mid) osc.frequency.exponentialRampToValueAtTime(options.mid, at + duration * 0.45);
    osc.frequency.exponentialRampToValueAtTime(to, end);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + (options.attack ?? 0.012));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    let filter: BiquadFilterNode | undefined;
    if (options.formant) {
      filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = 2;
      filter.frequency.setValueAtTime(options.formant[0], at);
      filter.frequency.exponentialRampToValueAtTime(options.formant[1], end);
      osc.connect(filter).connect(gain);
    } else osc.connect(gain);
    gain.connect(this.master!);
    let vibrato: OscillatorNode | undefined, depth: GainNode | undefined;
    if (options.vibrato) {
      vibrato = ctx.createOscillator(); depth = ctx.createGain();
      vibrato.frequency.value = 6; depth.gain.value = options.vibrato;
      vibrato.connect(depth).connect(osc.detune);
      vibrato.start(at); vibrato.stop(end);
    }
    osc.start(at); osc.stop(end);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); filter?.disconnect(); vibrato?.disconnect(); depth?.disconnect(); };
  }
  private noiseBurst(duration: number, volume: number, from: number, peak: number, to: number, delay = 0, attack = 0.006) {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = ctx.currentTime + delay, end = at + duration;
    if (!this.reserveVoice(end)) return;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.4), ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = this.noise;
    filter.type = 'bandpass'; filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(peak, at + duration * 0.3);
    filter.frequency.exponentialRampToValueAtTime(to, end);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(filter).connect(gain).connect(this.master!);
    source.start(at); source.stop(end);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }
  /** Finale voices use their own bus, never the 20 effect slots. */
  private ensemble(frequency: number, at: number, duration: number, timbre: Timbre, to?: number) {
    const ctx = this.ctx, finale = this.finale;
    if (!ctx || !finale || this.muted) return;
    const end = at + duration;
    for (const cents of timbre.detune) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = timbre.wave; osc.detune.value = cents;
      osc.frequency.setValueAtTime(frequency, at);
      if (to) osc.frequency.exponentialRampToValueAtTime(to, end);
      const volume = timbre.volume / timbre.detune.length;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + Math.min(duration / 3, timbre.attack));
      if (!to) gain.gain.setValueAtTime(volume, end - Math.min(0.08, duration / 3));
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      const filters = timbre.bands.map(band => {
        const filter = ctx.createBiquadFilter();
        filter.type = timbre.filter; filter.frequency.value = band; filter.Q.value = timbre.q;
        osc.connect(filter).connect(gain); return filter;
      });
      if (!filters.length) osc.connect(gain);
      gain.connect(finale.bus);
      let vibrato: OscillatorNode | undefined, depth: GainNode | undefined;
      if (timbre.vibrato) {
        vibrato = ctx.createOscillator(); depth = ctx.createGain();
        vibrato.frequency.value = FANFARE.vibratoHz; depth.gain.value = timbre.vibrato;
        vibrato.connect(depth).connect(osc.detune);
        finale.sources.add(vibrato); vibrato.start(at); vibrato.stop(end);
      }
      finale.sources.add(osc); osc.start(at); osc.stop(end);
      osc.onended = () => {
        osc.disconnect(); gain.disconnect(); filters.forEach(f => f.disconnect());
        vibrato?.disconnect(); depth?.disconnect();
        finale.sources.delete(osc); if (vibrato) finale.sources.delete(vibrato);
        if (this.finale !== finale && !finale.sources.size) finale.bus.disconnect();
      };
    }
  }
  private swell(volume: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || this.finale?.mode === 'theme') return;
    if (!this.finale) {
      const bus = ctx.createGain(); bus.gain.value = 0.0001; bus.connect(this.master);
      this.finale = { bus, sources: new Set(), mode: 'swell', at: ctx.currentTime, next: ctx.currentTime + 0.01, index: 0, beat: 0, end: Infinity, volume: 0 };
      this.music!.gain.setTargetAtTime(0.12, ctx.currentTime, 0.08);
    }
    if (this.finale.volume !== volume) {
      this.finale.volume = volume;
      this.finale.bus.gain.setTargetAtTime(volume, ctx.currentTime, 0.45);
    }
    this.scheduleFinale();
  }
  private stopFinale() {
    const ctx = this.ctx, finale = this.finale;
    if (!ctx || !finale) return;
    this.finale = null; // No more lookahead notes, even if the interval runs during the fade.
    finale.bus.gain.cancelAndHoldAtTime(ctx.currentTime);
    finale.bus.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
    for (const source of finale.sources) source.stop(ctx.currentTime + 0.07);
    if (!finale.sources.size) finale.bus.disconnect();
    this.music!.gain.setTargetAtTime(0.45, ctx.currentTime, 0.06);
  }
  /** One bar of backing: a rolling glockenspiel/celesta arpeggio and a bouncing bass, in the current key. */
  private sparkleBar(chord: number[], key: number, at: number, beatSeconds: number) {
    const tone = (semitone: number) => FANFARE.tonic * 2 ** ((semitone + key) / 12);
    const arpeggio = [...chord, chord[0]! + 12, chord[2]!, chord[1]!, chord[0]! + 12, chord[1]! + 12];
    arpeggio.forEach((n, i) => {
      const t = at + i * beatSeconds / 2;
      this.ensemble(tone(n) * 4, t, 0.35, i % 2 ? FANFARE.celesta : FANFARE.glock);
    });
    for (let beat = 0; beat < 4; beat++) {
      const root = tone(chord[0]!) / (beat % 2 ? 2 : 4);
      this.ensemble(root * 0.84, at + beat * beatSeconds, beatSeconds * 0.6, FANFARE.bass, root);
    }
  }
  private scheduleFinale() {
    const ctx = this.ctx, finale = this.finale;
    if (!ctx || !finale || this.muted) return;
    if (ctx.currentTime >= finale.end) { this.stopFinale(); return; }
    const beatSeconds = 60 / FANFARE.tempo;
    // After a suspended/throttled tab, skip missed events rather than bunching them up.
    while (finale.next < ctx.currentTime + 0.12) {
      const at = finale.next;
      if (finale.mode === 'swell') {
        // The approach: a soft, wobbling "laaa" from the alien choir on the home chord.
        if (at >= ctx.currentTime) for (const semitone of [0, 4, 7]) {
          this.ensemble(FANFARE.tonic / 2 * 2 ** (semitone / 12), at, 1.3, FANFARE.voices);
        }
        finale.next += 1;
      } else {
        const note = MELODY[finale.index];
        if (finale.index > MELODY.length) break;
        const finalChord = !note;
        const key = finale.beat >= PHRASE_BEATS ? FANFARE.keyChange : 0;
        const duration = (finalChord ? FANFARE.finalBeats : note[1]) * beatSeconds;
        if (at >= ctx.currentTime) {
          if (finalChord) {
            for (const n of [0, 4, 7, 12]) this.ensemble(FANFARE.tonic * 2 ** ((n + key) / 12), at, duration, FANFARE.voices);
            for (const [i, n] of [12, 16, 19, 24, 28].entries()) this.ensemble(FANFARE.tonic * 2 ** ((n + key) / 12) * 2, at + i * 0.06, 1.2, FANFARE.glock);
          } else {
            this.ensemble(FANFARE.tonic * 2 ** (note[0] / 12), at, duration * 0.9, FANFARE.voices);
            if (finale.beat % 4 === 0) this.sparkleBar(FANFARE.chords[(finale.beat / 4) % FANFARE.chords.length]!, key, at, beatSeconds);
          }
        }
        finale.beat += finalChord ? FANFARE.finalBeats : note[1];
        finale.index++;
        finale.next = finale.at + finale.beat * beatSeconds;
      }
    }
  }
  private crowd(duration: number, from: number, to: number) {
    for (const detune of [0.97, 1, 1.04]) this.bend(155 * detune, 210 * detune, duration, 0.025, {
      type: 'sawtooth', formant: [from, to], vibrato: 18,
    });
  }
  private squeal(tier: number) {
    const pitch = 280 * 1.3 ** tier;
    this.bend(pitch, pitch * 2.2, 0.35 + tier * 0.03, 0.075, {
      type: 'sawtooth', formant: [900, 2400], vibrato: 45,
    });
  }
  fire() {
    this.stopFinale();
    this.note = 0; this.caught = false; this.stampTier = 0; this.tallyNote = 0;
    // Remember even a flight that starts and ends between two render frames.
    this.phase = 'flight';
    this.bend(120, 50, 0.22, 0.26, { attack: 0.004 });
    this.noiseBurst(0.07, 0.15, 900, 1800, 650);
    this.tone(2400, 0.012, 0.055);
    this.noiseBurst(0.32, 0.12, 350, 3200, 180, 0.025, 0.075);
  }
  hit() {
    const scale = [0, 2, 4, 7, 9];
    const n = this.note++;
    const semitone = scale[n % 5]! + Math.min(3, Math.floor(n / 5)) * 12;
    this.tone(330 * 2 ** (semitone / 12), 0.22, 0.14, 0, true);
    this.bend(240, 180, 0.16, 0.065, { mid: 95 });
  }
  pop() { this.tone(1100, 0.035, 0.035); }
  clear() {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    this.swell(0.6);
    const finale = this.finale!;
    finale.mode = 'theme'; finale.at = ctx.currentTime + 0.02;
    finale.next = finale.at; finale.index = 0; finale.beat = 0;
    finale.end = finale.at + (PHRASE_BEATS * 2 + FANFARE.finalBeats) * 60 / FANFARE.tempo;
    finale.bus.gain.setTargetAtTime(0.8, ctx.currentTime, 0.08);
    this.music!.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
    this.tallyNote = 0;
    this.scheduleFinale();
  }
  tally() {
    if (this.phase !== 'clearing' && this.phase !== 'level-clear') { this.tone(1700, 0.025, 0.025); return; }
    const pitch = 1300 * 2 ** (Math.min(12, this.tallyNote++) / 12);
    [1, 1.12, 1.26].forEach((ratio, i) => this.tone(pitch * ratio, 0.018, 0.055, i * 0.012));
  }
  freeBall() { [0, 7, 12, 16].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 0.22, 0.1, i * 0.08, true)); }
  private stinger(green: boolean) {
    (green ? [0, 7, 14] : [0, 3, 10]).forEach((n, i) => this.tone(523 * 2 ** (n / 12), 0.4, 0.09, i * 0.035, true));
  }
  cue(cue: Cue) {
    if (cue.type === 'stamp' && this.ctx && !this.muted) {
      if (cue.text === 'FIREBALL!') {
        this.noiseBurst(0.55, 0.13, 200, 3600, 500, 0, 0.1);
        this.noiseBurst(0.12, 0.09, 4000, 6000, 1800, 0.2);
      } else if (cue.text === 'MAGNET!') this.bend(180, 780, 0.65, 0.13, { vibrato: 90, type: 'triangle' });
      else if (cue.text === 'STICKY!') this.bend(440, 260, 0.65, 0.14, { mid: 70, vibrato: 30 });
      else if (cue.text.startsWith('LAST ')) {
        // Last call: a rising two-note horn over a snare roll, a 'here we go' before the final shots.
        this.noiseBurst(0.5, 0.08, 1800, 4200, 900);
        [0, 5, 12].forEach((n, i) => this.tone(392 * 2 ** (n / 12), 0.3, 0.11, 0.12 + i * 0.13, true));
      } else if (cue.text === 'BIG MOUTH!') {
        [110, 138.6, 165].forEach(f => this.bend(f, f * 0.5, 0.4, 0.07, { mid: f * 1.4, formant: [650, 180] }));
      }
    } else if (cue.type === 'fire') {
      this.fire();
      const pitches = { comet: 0, jawbreaker: 110, bouncy: 520, sprinkle: 1400, taffy: 260, splitter: 740 };
      const pitch = pitches[cue.ballType ?? 'comet'];
      if (pitch) this.bend(pitch, pitch * 1.8, 0.18, 0.12, { type: 'triangle', vibrato: cue.ballType === 'taffy' ? 60 : 0 });
    } else if (cue.type === 'split') {
      this.bend(950, 190, 0.14, 0.16, { type: 'triangle' });
      this.noiseBurst(0.06, 0.1, 1200, 2400, 400);
    } else if (cue.type === 'hit') {
      this.hit();
      if (cue.peg.color === 'purple' || cue.peg.color === 'green') this.stinger(cue.peg.color === 'green');
    } else if (cue.type === 'pop') this.pop();
    else if (cue.type === 'clear') this.clear();
    else if (cue.type === 'catch') {
      this.caught = true;
      this.tone(220, 0.15, 0.16); this.tone(660, 0.25, 0.1, 0.05, true);
      this.bend(330, 580, 0.18, 0.07, { formant: [500, 1000] });
      this.bend(440, 880, 0.28, 0.07, { delay: 0.19, formant: [650, 1500] });
      this.crowd(0.45, 800, 1800);
    } else if (cue.type === 'free-ball') { this.caught = true; this.freeBall(); }
    else if (cue.type === 'overtime') {
      this.swell(0.4);
      // Inharmonic, slowly decaying gong beneath the choir swell.
      [1, 1.47, 2.09, 2.63].forEach((ratio, i) => this.tone(90 * ratio, 2.4 - i * 0.3, 0.1 / (i + 1)));
      this.crowd(1, 350, 950);
      [0, 4, 7, 12, 19, 24].forEach((n, i) => this.tone(262 * 2 ** (n / 12), 0.65, 0.13, i * 0.1, true));
    } else if (cue.type === 'steel' && this.ctx && this.ctx.currentTime - this.steelAt > 0.07) {
      this.steelAt = this.ctx.currentTime;
      this.tone(247, 0.16, 0.1, 0, true); this.tone(247 * 2.76, 0.09, 0.07, 0, true);
    }
  }
  update(core: GameCore, active: boolean) {
    // Read before this frame's update: an Overtime ball lands in a paying bucket, never a drain.
    const overtime = this.overtime;
    this.active = active; this.tier = core.rules.multiplier;
    this.overtime = core.rules.overtime; this.roll = core.lastApproach;
    const phase = core.rules.phase;
    if (!active || (this.finale?.mode === 'theme' && phase !== 'level-clear') ||
      (this.finale?.mode === 'swell' && ((!this.roll && !this.overtime) || !['flight', 'clearing'].includes(phase)))) this.stopFinale();
    if (active && ['flight', 'clearing'].includes(phase) && (this.roll || this.overtime)) {
      this.swell(this.overtime ? (phase === 'clearing' ? 0.6 : 0.4) : 0.1);
    }
    if (phase === 'flight' || this.phase === 'flight') {
      const tier = Math.min(4, Math.floor(core.rules.hitOrder.length / 5));
      while (this.stampTier < tier) {
        this.stampTier++;
        if (active) this.squeal(this.stampTier);
      }
    }
    if (active && this.phase === 'flight' && phase !== 'flight' && !this.caught && !overtime && !core.rules.overtime) this.bend(1200, 140, 0.6, 0.09);
    this.phase = phase;
    const sweep = Math.floor((core.time + AIM.sweepSeconds / 2) / AIM.sweepSeconds);
    if (active && core.rules.phase === 'aim' && this.sweep >= 0 && sweep !== this.sweep) this.tone(850, 0.035, 0.025);
    this.sweep = sweep;
  }
  /** 120 ms lookahead, polled every 25 ms: audio-clock timing, never frame-rate notes. */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.scheduleFinale();
    if (this.nextBeat < ctx.currentTime) this.nextBeat = ctx.currentTime + 0.025;
    while (this.nextBeat < ctx.currentTime + 0.12) {
      const delay = this.nextBeat - ctx.currentTime;
      const duration = this.overtime ? 0.17 : 0.32;
      if (this.active && !document.hidden && this.finale?.mode !== 'theme') {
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
