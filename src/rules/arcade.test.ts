import { describe, expect, it } from 'vitest';
import { InitialsEntry, Credits, ContinueOffer, addHighScore, hiScore, highScores, qualifies } from './arcade';

describe('one-button initials', () => {
  it('taps to advance and holds to lock while still down, once per release', () => {
    const entry = new InitialsEntry(0);
    entry.down(0); entry.up(0.3); expect(entry.text).toBe('BAA');
    entry.down(1); entry.tick(1.34); expect(entry.index).toBe(0);
    entry.tick(1.35); expect(entry.index).toBe(1);
    entry.tick(2); expect(entry.index).toBe(1);
    entry.up(2); expect(entry.text).toBe('BAA');
    entry.down(3); entry.up(3.2); expect(entry.text).toBe('BBA');
  });
  it.each([true, false])('ignores duplicate keydowns repeat=%s without resetting a hold', repeat => {
    const entry = new InitialsEntry(0);
    entry.down(1); entry.down(1.1, repeat); entry.down(1.2, repeat);
    expect(entry.progress(1.2)).toBeCloseTo(0.2 / 0.35);
    expect(entry.text).toBe('AAA');
    entry.tick(1.36); expect(entry.index).toBe(1);
    entry.down(1.8, repeat); entry.up(2); expect(entry.index).toBe(1);
    expect(entry.text).toBe('AAA');
  });
  it('locks remaining letters as shown after ten idle seconds', () => {
    const entry = new InitialsEntry(0);
    entry.step(-1, 2); entry.tick(11.9); expect(entry.done).toBe(false);
    entry.tick(12); expect(entry.done).toBe(true); expect(entry.text).toBe('ZAA');
  });
});

it('HI SCORE shows the saved best, or the live score once it is higher', () => {
  expect(hiScore([], 1234)).toBe(1234);
  expect(hiScore([{ initials: 'AAA', score: 5000 }], 1234)).toBe(5000);
  expect(hiScore([{ initials: 'AAA', score: 5000 }], 9000)).toBe(9000);
});

describe('credits and continue', () => {
  it('free play needs no credit and C does nothing', () => {
    const credits = new Credits(false);
    expect(credits.spend()).toBe(true); expect(credits.down()).toBe(false);
    expect(credits.balance).toBe(0);
  });
  it('blocks at zero; held/repeated C only adds once', () => {
    const credits = new Credits(true);
    expect(credits.spend()).toBe(false);
    expect(credits.down()).toBe(true);
    expect(credits.down(true)).toBe(false); expect(credits.down(false)).toBe(false);
    expect(credits.balance).toBe(1); expect(credits.spend()).toBe(true);
    expect(credits.spend()).toBe(false);
    credits.up(); credits.down(); expect(credits.balance).toBe(1);
  });
  it('free continue banks first, then grants five balls at zero score', () => {
    const offer = new ContinueOffer(12345, false, 0), credits = new Credits(false);
    expect(offer.needsRecord).toBe(true); expect(offer.accept(credits, 1)).toBeNull();
    offer.recorded(11); expect(offer.seconds(11)).toBe(10);
    expect(offer.accept(credits, 12)).toEqual({ balls: 5, score: 0 });
    expect(offer.accept(credits, 21)).toBeNull();
  });
  it('credit continue costs a credit, preserves score, expires at ten seconds', () => {
    const offer = new ContinueOffer(12345, true, 0), credits = new Credits(true);
    expect(offer.needsRecord).toBe(false); expect(offer.accept(credits, 1)).toBeNull();
    credits.down(); expect(offer.accept(credits, 9)).toEqual({ balls: 5, score: 12345 });
    credits.up(); credits.down(); expect(offer.accept(credits, 10)).toBeNull();
    expect(credits.balance).toBe(1);
  });
});

it('orders and trims the top ten; ties at the cutoff do not qualify', () => {
  let table = highScores(null);
  for (let score = 1; score <= 12; score++) table = addHighScore(table, { initials: 'AAA', score });
  expect(table.map(v => v.score)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  expect(qualifies(table, 3)).toBe(false); expect(qualifies(table, 4)).toBe(true);
  expect(highScores([{ initials: '<b>', score: 99 }, { initials: 'AAA', score: -1 }])).toEqual([]);
});
