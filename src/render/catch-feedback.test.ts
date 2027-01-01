import { expect, it } from 'vitest';
import { catchSummary, type CatchCue } from './catch-feedback';

const at = (x: number, refunded: boolean): CatchCue => ({ type: 'catch', x, catcherX: x + .25, points: 1000, refunded });
it('anchors a catch to the actual crossing and shows points and the stock award separately', () => {
  expect(catchSummary([at(2.4, true)])).toEqual({ x: 2.4, scoreText: 'CATCH +1,000', stockText: '+1 BALL' });
  expect(catchSummary([at(8.2, false)])).toEqual({ x: 8.2, scoreText: 'CATCH +1,000', stockText: null });
});
it('combines simultaneous catches without falsely promising a refund on every child', () => {
  expect(catchSummary([at(7, true), at(8, false)])).toEqual({ x: 7.5, scoreText: 'CATCH +2,000', stockText: '+1 BALL' });
  expect(catchSummary([at(7, true), at(8, true)])).toEqual({ x: 7.5, scoreText: 'CATCH +2,000', stockText: '+2 BALLS' });
  expect(catchSummary([])).toBeNull();
});
