import { describe, expect, it } from 'vitest';
import { focusOf, sectorPath, wheelLayout } from './wheelLayout';

describe('wheelLayout', () => {
  it('full wheel: 7 + 41 + 82 wedges over three rings, closing the circle', () => {
    const w = wheelLayout([]);
    expect(w.filter((x) => x.depth === 0)).toHaveLength(7);
    expect(w.filter((x) => x.depth === 1)).toHaveLength(41);
    expect(w.filter((x) => x.depth === 2)).toHaveLength(82);
    const outer = w.filter((x) => x.depth === 2);
    expect(outer[0].a0).toBe(0);
    expect(outer.at(-1)!.a1).toBeCloseTo(2 * Math.PI);
    outer.forEach((x) => expect(x.a1 - x.a0).toBeCloseTo((2 * Math.PI) / 82)); // weighted by specific words → even outer ring
  });
  it('zoomed on a core: its middles at depth 0 and specifics at depth 1, full circle', () => {
    const w = wheelLayout(['Fearful']);
    expect(w.filter((x) => x.depth === 0).map((x) => x.path.at(-1))).toEqual(['Scared', 'Anxious', 'Insecure', 'Weak', 'Rejected', 'Threatened']);
    expect(w.every((x) => x.path[0] === 'Fearful')).toBe(true);
    expect(w.filter((x) => x.depth === 0).at(-1)!.a1).toBeCloseTo(2 * Math.PI);
  });
  it('focusOf: a specific word focuses its parent', () => {
    expect(focusOf(['Fearful', 'Anxious', 'Worried'])).toEqual(['Fearful', 'Anxious']);
    expect(focusOf(['Fearful'])).toEqual(['Fearful']);
    expect(focusOf([])).toEqual([]);
  });
  it('sectorPath never degenerates on a full circle', () => {
    expect(sectorPath(0, 2 * Math.PI, 78, 290, 300)).not.toContain('NaN');
  });
});
