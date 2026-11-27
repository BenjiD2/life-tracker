import { describe, expect, it } from 'vitest';
import { withRunningTotal } from './running-total';

describe('withRunningTotal', () => {
  it('sums every key per row, cumulatively, keeping the row', () => {
    expect(withRunningTotal([{ x: 'a', t1: 2, t2: 3 }, { x: 'b', t1: 0, t2: 1 }, { x: 'c', t1: 4, t2: 0 }], ['t1', 't2']))
      .toEqual([
        { x: 'a', t1: 2, t2: 3, runningTotal: 5 },
        { x: 'b', t1: 0, t2: 1, runningTotal: 6 },
        { x: 'c', t1: 4, t2: 0, runningTotal: 10 },
      ]);
  });

  it('treats missing keys as 0 and ignores keys not listed', () => {
    expect(withRunningTotal<Record<string, string | number>>([{ x: 'a', t1: 1, other: 99 }, { x: 'b' }], ['t1', 't2'])
      .map((r) => r.runningTotal)).toEqual([1, 1]);
  });

  it('rounds away float noise from fractional hours', () => {
    expect(withRunningTotal([{ x: 'a', h: 0.1 }, { x: 'b', h: 0.2 }], ['h'])[1].runningTotal).toBe(0.3);
  });

  it('empty in, empty out', () => {
    expect(withRunningTotal([], ['t1'])).toEqual([]);
  });
});
