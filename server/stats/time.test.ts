import { describe, expect, it } from 'vitest';
import { minutesPerBucket } from './time';

const q = (id: number, unit: string, minutesPerUnit: number | null, totalUnits: number | null = null) =>
  ({ id, kind: 'quantity' as const, unit, minutesPerUnit, totalUnits });
const A = q(1, 'minutes', null);
const B = q(2, 'lessons', 40);
const C = q(3, 'lessons', null);
const D = q(4, 'minutes', 40);
const E = q(5, 'Lesson', 45, 20); // a course: only logged minutes count
const F = q(6, 'Lesson', null); // a course turned back: its logged minutes still count
const G = { id: 7, kind: 'check' as const, unit: null, minutesPerUnit: null, totalUnits: null };

const e = (trackerId: number, date: string, value: number, minutes: number | null = null) => ({ trackerId, date, value, minutes });
const entries = [
  e(1, '2026-09-27', 999), // before `from`, though its week overlaps the range
  e(1, '2026-10-01', 30),
  e(1, '2026-10-02', 20),
  e(2, '2026-10-06', 2),
  e(3, '2026-10-06', 5),
  e(4, '2026-10-13', 1),
  e(5, '2026-09-27', 0, 500), // before `from`
  e(5, '2026-10-06', 0, 40), // no lesson finished, still time
  e(5, '2026-10-07', 2), // lessons without minutes: no time
  e(5, '2026-10-13', 1, 30),
  e(5, '2026-10-16', 1, 99), // after `to`
  e(6, '2026-10-13', 1, 50),
  e(7, '2026-10-13', 1),
];

describe('minutesPerBucket', () => {
  const rows = minutesPerBucket([A, B, C, D, E, F, G], entries, '2026-10-01', '2026-10-15', 'week');
  const of = (id: number) => rows.filter((r) => r.trackerId === id).map((r) => [r.periodStart, r.minutes]);

  it('minute units count as-is; only days inside the range count', () =>
    expect(of(1)).toEqual([['2026-09-28', 50], ['2026-10-05', 0], ['2026-10-12', 0]]));
  it('minutes per unit converts, and overrides a minute unit', () => {
    expect(of(2)).toEqual([['2026-09-28', 0], ['2026-10-05', 80], ['2026-10-12', 0]]);
    expect(of(4)).toEqual([['2026-09-28', 0], ['2026-10-05', 0], ['2026-10-12', 40]]);
  });
  it('a course sums logged minutes, including a day with no lesson finished', () =>
    expect(of(5)).toEqual([['2026-09-28', 0], ['2026-10-05', 40], ['2026-10-12', 30]]));
  it('a plain tracker with logged minutes counts them', () =>
    expect(of(6)).toEqual([['2026-09-28', 0], ['2026-10-05', 0], ['2026-10-12', 50]]));
  it('a tracker with no factor and no logged minutes is left out, as is a check tracker', () => {
    expect(of(3)).toEqual([]);
    expect(of(7)).toEqual([]);
  });
  it('rows follow tracker order, then bucket', () =>
    expect(rows.map((r) => r.trackerId)).toEqual([1, 1, 1, 2, 2, 2, 4, 4, 4, 5, 5, 5, 6, 6, 6]));
});
