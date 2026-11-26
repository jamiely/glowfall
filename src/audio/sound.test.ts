import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameCore } from '../game';
import { SoundEngine } from './sound';

const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
const node = () => ({ connect: vi.fn((target: unknown) => target), disconnect: vi.fn() });
const oscillator = () => ({
  ...node(), type: 'sine', frequency: param(), detune: param(),
  start: vi.fn(), stop: vi.fn(), onended: null as (() => void) | null,
});
const bandpass = () => ({ ...node(), type: 'lowpass', frequency: param(), Q: param() });
class MockAudioContext {
  currentTime = 10;
  state = 'running';
  destination = node();
  oscillators: ReturnType<typeof oscillator>[] = [];
  filters: ReturnType<typeof bandpass>[] = [];
  createGain() { return { ...node(), gain: param() }; }
  createDynamicsCompressor() { return { ...node(), threshold: param(), ratio: param() }; }
  createOscillator() { const osc = oscillator(); this.oscillators.push(osc); return osc; }
  createBiquadFilter() {
    const filter = bandpass();
    this.filters.push(filter); return filter;
  }
}

let ctx: MockAudioContext, sound: SoundEngine, core: GameCore;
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
  vi.stubGlobal('window', { setInterval: vi.fn() });
  sound = new SoundEngine(); sound.unlock();
  core = new GameCore(42); core.rules.start();
});
afterEach(() => vi.unstubAllGlobals());

describe('synthesized cartoon stingers', () => {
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
    expect(ctx.filters).toHaveLength(3);
    for (const voice of ctx.oscillators.filter(o => o.type === 'sawtooth')) expect(voice.stop).toHaveBeenCalledWith(11);
  });
  it('whistles down once on a drain, but never after a catch, including multiball and same-frame resolution', () => {
    beginShot();
    core.rules.phase = 'clearing'; sound.update(core, true); sound.update(core, true);
    const whistle = startsAt(1200)[0]!;
    expect(startsAt(1200)).toHaveLength(1);
    expect(whistle.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(140, 13.6);
    beginShot();
    sound.cue({ type: 'catch' }); sound.update(core, true); // Other balls are still flying.
    core.rules.phase = 'clearing'; sound.update(core, true);
    expect(startsAt(1200)).toHaveLength(0);
    beginShot();
    sound.cue({ type: 'catch' }); core.rules.phase = 'clearing'; sound.update(core, true);
    expect(startsAt(1200)).toHaveLength(0);
    beginShot(); // Catch state must not leak to the next shot.
    core.rules.phase = 'aim'; sound.update(core, true);
    expect(startsAt(1200)).toHaveLength(1);
  });
  it('layers two rising woo-hoo syllables and a crowd cheer over the original catch', () => {
    sound.cue({ type: 'catch' });
    expect(startsAt(220)).toHaveLength(1);
    expect(startsAt(660)).toHaveLength(1);
    expect(startsAt(330)[0]!.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(580, 10.18);
    expect(startsAt(440)[0]!.start).toHaveBeenCalledWith(10.19);
    expect(startsAt(440)[0]!.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(880, expect.closeTo(10.47));
    expect(ctx.filters).toHaveLength(5);
  });
  it('respects mute and shares the existing 20-voice effect budget', () => {
    sound.toggleMute();
    sound.hit(); sound.cue({ type: 'catch' }); sound.cue({ type: 'overtime' });
    expect(ctx.oscillators).toHaveLength(0);
    sound.toggleMute();
    for (let i = 0; i < 20; i++) sound.pop();
    expect(ctx.oscillators).toHaveLength(20);
    sound.hit(); sound.cue({ type: 'catch' }); sound.cue({ type: 'overtime' });
    expect(ctx.oscillators).toHaveLength(20);
    ctx.currentTime += 1;
    sound.cue({ type: 'catch' });
    expect(ctx.oscillators.length).toBeGreaterThan(20);
  });
});
