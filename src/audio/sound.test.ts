import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameCore } from '../game';
import { SoundEngine } from './sound';

const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), cancelAndHoldAtTime: vi.fn() });
const node = () => ({ connect: vi.fn((target: unknown) => target), disconnect: vi.fn() });
const oscillator = () => ({
  ...node(), type: 'sine', frequency: param(), detune: param(),
  start: vi.fn(), stop: vi.fn(), onended: null as (() => void) | null,
});
const bandpass = () => ({ ...node(), type: 'lowpass', frequency: param(), Q: param() });
const gainNode = () => ({ ...node(), gain: param() });
const bufferSource = () => ({ ...node(), buffer: null, start: vi.fn(), stop: vi.fn(), onended: null });
class MockAudioContext {
  currentTime = 10;
  sampleRate = 48000;
  state = 'running';
  destination = node();
  oscillators: ReturnType<typeof oscillator>[] = [];
  filters: ReturnType<typeof bandpass>[] = [];
  gains: ReturnType<typeof gainNode>[] = [];
  noiseSources: ReturnType<typeof bufferSource>[] = [];
  createGain() { const gain = gainNode(); this.gains.push(gain); return gain; }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return { numberOfChannels: channels, length, sampleRate, getChannelData: () => data };
  }
  createBufferSource() { const source = bufferSource(); this.noiseSources.push(source); return source; }
  createDynamicsCompressor() { return { ...node(), threshold: param(), ratio: param() }; }
  createOscillator() { const osc = oscillator(); this.oscillators.push(osc); return osc; }
  createBiquadFilter() {
    const filter = bandpass();
    this.filters.push(filter); return filter;
  }
}

let ctx: MockAudioContext, sound: SoundEngine, core: GameCore, poll: () => void;
/** The alien 'la' voices: the detuned-up copy of each sung note. */
const choirNotes = () => ctx.oscillators.filter(o => o.type === 'square' && o.detune.value === 14);
const celebrationBus = () => ctx.gains.find(g => g.gain.setTargetAtTime.mock.calls.some(([value]) => value === 0.8))!;
const startsAt = (frequency: number) => ctx.oscillators.filter(o => o.frequency.setValueAtTime.mock.calls.some(([value]) => value === frequency));
const beginShot = () => {
  core.rules.phase = 'flight'; core.rules.hitOrder = [];
  sound.cue({ type: 'fire' }); sound.update(core, true);
  ctx.currentTime += 3;
  ctx.oscillators = []; ctx.filters = [];
};
beforeEach(() => {
  ctx = new MockAudioContext();
  vi.stubGlobal('AudioContext', vi.fn(function () { return ctx; }));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  vi.stubGlobal('window', { setInterval: vi.fn((callback: () => void) => { poll = callback; }) });
  vi.stubGlobal('document', { hidden: false });
  sound = new SoundEngine(); sound.unlock();
  core = new GameCore(42); core.rules.start();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('synthesized cartoon stingers', () => {
  it('gives each new power distinct synthesized voices', () => {
    const signatures = ['FIREBALL!', 'MAGNET!', 'STICKY!', 'BIG MOUTH!'].map(text => {
      ctx.currentTime += 3; ctx.oscillators = []; ctx.noiseSources = [];
      sound.cue({ type: 'stamp', text });
      const signature = { noise: ctx.noiseSources.length, voices: ctx.oscillators.map(o => ({
        type: o.type, start: o.frequency.setValueAtTime.mock.calls.map(([value]) => value),
        bends: o.frequency.exponentialRampToValueAtTime.mock.calls.map(([value]) => value),
      })) };
      expect(signature.noise + signature.voices.length).toBeGreaterThan(0);
      return JSON.stringify(signature);
    });
    expect(new Set(signatures).size).toBe(4);
  });
  it('launches a dropping thunk, cannon noise and click, and an up/away noise whoosh', () => {
    sound.cue({ type: 'fire' });
    expect(startsAt(120)[0]!.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(50, 10.22);
    expect(startsAt(2400)[0]!.stop).toHaveBeenCalledWith(10.012);
    expect(ctx.noiseSources).toHaveLength(2);
    expect(ctx.noiseSources[0]!.start).toHaveBeenCalledWith(10);
    expect(ctx.noiseSources[0]!.stop).toHaveBeenCalledWith(10.07);
    expect(ctx.noiseSources[1]!.start).toHaveBeenCalledWith(10.025);
    expect(ctx.noiseSources[1]!.stop).toHaveBeenCalledWith(expect.closeTo(10.345));
    expect(ctx.filters[1]!.frequency.exponentialRampToValueAtTime.mock.calls.map(([value]) => value)).toEqual([3200, 180]);
    expect(ctx.noiseSources[0]!.buffer).toBe(ctx.noiseSources[1]!.buffer);
  });
  it('layers a down/up boing under the original peg melody', () => {
    sound.cue({ type: 'hit', peg: core.rules.level.pegs[0]!, points: 10 });
    expect(startsAt(330)).toHaveLength(1);
    const boing = startsAt(240)[0]!;
    expect(boing.frequency.exponentialRampToValueAtTime.mock.calls).toEqual([[95, 10.072], [180, 10.16]]);
    expect(boing.start).toHaveBeenCalledWith(10);
    expect(boing.stop).toHaveBeenCalledWith(10.16);
    boing.onended!();
    expect(boing.disconnect).toHaveBeenCalled();
  });
  it('squeals once at each crossed stamp tier, rising in pitch and resetting each shot', () => {
    beginShot();
    for (const count of [4, 5, 5, 10, 15, 20, 25]) {
      core.rules.hitOrder = Array.from({ length: count }, (_, i) => i);
      sound.update(core, true);
      expect(ctx.filters).toHaveLength(Math.min(4, Math.floor(count / 5)));
    }
    const voices = ctx.oscillators.filter(o => o.type === 'sawtooth');
    expect(voices.map(o => o.frequency.setValueAtTime.mock.calls[0]![0])).toEqual([1, 2, 3, 4].map(t => 280 * 1.3 ** t));
    expect(ctx.filters.every(f => f.type === 'bandpass')).toBe(true);
    expect(ctx.oscillators.filter(o => o.frequency.value === 6)).toHaveLength(4);
    beginShot();
    core.rules.hitOrder = Array.from({ length: 20 }, (_, i) => i);
    sound.update(core, true); // A shockwave can cross several tiers in a single frame.
    expect(ctx.filters).toHaveLength(4);
  });
  it('adds inharmonic gong partials and a one-second crowd to the Overtime arpeggio', () => {
    sound.cue({ type: 'overtime' });
    expect(startsAt(90)[0]!.stop).toHaveBeenCalledWith(12.4);
    for (const ratio of [1.47, 2.09, 2.63]) expect(startsAt(90 * ratio)).toHaveLength(1);
    expect(startsAt(262)).toHaveLength(1);
    expect(ctx.filters.filter(f => f.frequency.setValueAtTime.mock.calls.length)).toHaveLength(3);
    const crowd = ctx.oscillators.filter(o => o.type === 'sawtooth' && o.frequency.exponentialRampToValueAtTime.mock.calls.length);
    expect(crowd).toHaveLength(3);
    for (const voice of crowd) expect(voice.stop).toHaveBeenCalledWith(11);
  });
  it('whistles down once on a drain, but never after a catch, including multiball and same-frame resolution', () => {
    beginShot();
    core.rules.phase = 'clearing'; sound.update(core, true); sound.update(core, true);
    const whistle = startsAt(1200)[0]!;
    expect(startsAt(1200)).toHaveLength(1);
    expect(whistle.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(140, 13.6);
    beginShot();
    sound.cue({ type: 'catch', x: 5, catcherX: 5, points: 1000, refunded: false }); sound.update(core, true); // Other balls are still flying.
    core.rules.phase = 'clearing'; sound.update(core, true);
    expect(startsAt(1200)).toHaveLength(0);
    beginShot();
    sound.cue({ type: 'catch', x: 5, catcherX: 5, points: 1000, refunded: false }); core.rules.phase = 'clearing'; sound.update(core, true);
    expect(startsAt(1200)).toHaveLength(0);
    beginShot(); // Catch state must not leak to the next shot.
    core.rules.phase = 'aim'; sound.update(core, true);
    expect(startsAt(1200)).toHaveLength(1);
  });
  it('layers two rising woo-hoo syllables and a crowd cheer over the original catch', () => {
    sound.cue({ type: 'catch', x: 5, catcherX: 5, points: 1000, refunded: false });
    expect(startsAt(220)).toHaveLength(1);
    expect(startsAt(660)).toHaveLength(1);
    expect(startsAt(330)[0]!.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(580, 10.18);
    expect(startsAt(440)[0]!.start).toHaveBeenCalledWith(10.19);
    expect(startsAt(440)[0]!.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(880, expect.closeTo(10.47));
    expect(ctx.filters).toHaveLength(5);
  });
  it('respects mute and shares the existing 20-voice effect budget', () => {
    sound.toggleMute();
    sound.fire(); sound.hit(); sound.cue({ type: 'catch', x: 5, catcherX: 5, points: 1000, refunded: false }); sound.cue({ type: 'overtime' });
    expect(ctx.oscillators).toHaveLength(0);
    expect(ctx.noiseSources).toHaveLength(0);
    sound.toggleMute();
    for (let i = 0; i < 20; i++) sound.pop();
    expect(ctx.oscillators).toHaveLength(20);
    sound.fire(); sound.hit(); sound.cue({ type: 'catch', x: 5, catcherX: 5, points: 1000, refunded: false });
    expect(ctx.oscillators).toHaveLength(20);
    expect(ctx.noiseSources).toHaveLength(0);
    ctx.currentTime += 1;
    sound.cue({ type: 'catch', x: 5, catcherX: 5, points: 1000, refunded: false });
    expect(ctx.oscillators.length).toBeGreaterThan(20);
  });
});

describe('Sugar Comet Fanfare celebration', () => {
  it('sings the tune, then again a whole step up, over arpeggios and bass on the audio clock, outside the effect cap', () => {
    for (let i = 0; i < 20; i++) sound.pop();
    core.rules.phase = 'level-clear';
    sound.cue({ type: 'clear' }); sound.update(core, true);
    const start = 10.02, beat = 60 / 144;
    expect(choirNotes().some(o => o.start.mock.calls[0]![0] === start)).toBe(true);
    expect(ctx.gains[1]!.gain.setTargetAtTime).toHaveBeenCalledWith(0, 10, 0.025); // Beat bus is ducked.
    // Only the interval/audio clock advances: no frame updates drive the notes.
    for (let tick = 1; tick <= 720; tick++) { ctx.currentTime = 10 + tick * 0.025; poll(); }
    const sung = choirNotes().filter(o => o.start.mock.calls[0]![0] >= start).map(o => o.frequency.setValueAtTime.mock.calls[0]!);
    const phrase = sung.slice(0, 25), lifted = sung.slice(25, 50);
    expect(phrase[0]![0]).toBeCloseTo(261.63 * 2 ** (7 / 12));
    // The key change: the second half is the same tune two semitones higher.
    lifted.forEach(([frequency], i) => expect(frequency / phrase[i]![0]).toBeCloseTo(2 ** (2 / 12)));
    expect(lifted[0]![1]).toBeCloseTo(start + 16 * beat);
    expect(sung.length).toBe(50 + 4); // Plus the four-voice final chord.
    expect(ctx.oscillators.some(o => o.type === 'sine' && (o.frequency.setValueAtTime.mock.calls[0]?.[0] ?? 0) > 2000)).toBe(true); // Glockenspiel.
    expect(ctx.oscillators.some(o => o.type === 'triangle' && o.frequency.exponentialRampToValueAtTime.mock.calls.length)).toBe(true); // Bubbly bass.
    expect(ctx.oscillators.some(o => o.type === 'sawtooth' && o.detune.value === 9)).toBe(false); // No classical choir/orchestra left.
    expect(celebrationBus().gain.setTargetAtTime).toHaveBeenCalledWith(0, expect.closeTo(start + 35 * beat, 1), 0.012);
  });
  it.each(['aim', 'title'] as const)('fades on leaving level-clear for %s, cancels queued voices and schedules no more finale notes', phase => {
    core.rules.phase = 'level-clear';
    sound.cue({ type: 'clear' }); sound.update(core, true);
    ctx.currentTime = 10.5; poll();
    const bus = celebrationBus(), voices = [...ctx.oscillators], count = choirNotes().length;
    core.rules.phase = phase; sound.update(core, phase === 'aim');
    expect(bus.gain.cancelAndHoldAtTime).toHaveBeenCalledWith(10.5);
    expect(bus.gain.setTargetAtTime).toHaveBeenCalledWith(0, 10.5, 0.012);
    for (const voice of voices) expect(voice.stop).toHaveBeenLastCalledWith(10.57);
    for (let tick = 1; tick <= 80; tick++) { ctx.currentTime = 10.5 + tick * 0.025; poll(); }
    expect(choirNotes()).toHaveLength(count);
    voices.forEach(voice => voice.onended?.());
    expect(bus.disconnect).toHaveBeenCalled();
  });
  it('builds a quiet approach choir through Overtime and bucket landing into the clear', () => {
    core.rules.phase = 'flight';
    const approach = vi.spyOn(core, 'lastApproach', 'get').mockReturnValue(true);
    sound.update(core, true);
    const bus = ctx.gains.find(g => g.gain.setTargetAtTime.mock.calls.some(([value]) => value === 0.1))!;
    expect(choirNotes()).toHaveLength(3);
    expect(bus.gain.setTargetAtTime).toHaveBeenCalledWith(0.1, 10, 0.45);
    approach.mockReturnValue(false); core.rules.overtime = true;
    sound.cue({ type: 'overtime' }); sound.update(core, true);
    expect(bus.gain.setTargetAtTime).toHaveBeenCalledWith(0.4, 10, 0.45);
    core.rules.phase = 'clearing'; sound.update(core, true);
    expect(bus.gain.setTargetAtTime).toHaveBeenCalledWith(0.6, 10, 0.45);
    expect(startsAt(1200)).toHaveLength(0); // Bucket landings are still not drains.
    core.rules.phase = 'level-clear'; sound.cue({ type: 'clear' }); sound.update(core, true);
    expect(celebrationBus()).toBe(bus);
  });
  it('cancels the theme on mute and does not resume it on unmute', () => {
    core.rules.phase = 'level-clear';
    sound.cue({ type: 'clear' }); sound.update(core, true);
    const bus = celebrationBus(), count = choirNotes().length;
    sound.toggleMute();
    expect(bus.gain.setTargetAtTime).toHaveBeenCalledWith(0, 10, 0.012);
    ctx.currentTime += 1; poll();
    sound.toggleMute(); ctx.currentTime += 1; poll();
    expect(choirNotes()).toHaveLength(count);
  });
  it('keeps a quick ascending score ratchet on the effect bus above the celebration', () => {
    core.rules.phase = 'level-clear';
    sound.cue({ type: 'clear' }); sound.update(core, true);
    const before = ctx.oscillators.length;
    sound.tally();
    const ticks = ctx.oscillators.slice(before);
    expect(ticks.map(o => o.frequency.setValueAtTime.mock.calls[0]![0])).toEqual([1300, 1300 * 1.12, 1300 * 1.26]);
    expect(ticks.map(o => o.start.mock.calls[0]![0])).toEqual([10, 10.012, 10.024]);
    for (const tick of ticks) {
      const gain = tick.connect.mock.calls[0]![0] as ReturnType<typeof gainNode>;
      expect(gain.connect).toHaveBeenCalledWith(ctx.gains[0]); // Not the ducked finale/music buses.
      expect(gain.gain.exponentialRampToValueAtTime).toHaveBeenCalledWith(0.055, expect.any(Number));
    }
    ctx.currentTime += 0.06; sound.tally();
    expect(ctx.oscillators.at(-3)!.frequency.setValueAtTime.mock.calls[0]![0]).toBeGreaterThan(1300);
  });
});
