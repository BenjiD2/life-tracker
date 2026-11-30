import { describe, expect, it } from 'vitest';
import { feelingDates, feelingsPerBucket, lowMoodDates, lowMoodFeelings } from './feelings';

describe('feelings stats', () => {
  it('feelingsPerBucket counts by core per week, zero-filled, only inside the range', () => {
    const rows = [
      { date: '2026-09-30', path: 'Fearful' }, // before from, though its week overlaps
      { date: '2026-10-01', path: 'Fearful/Anxious' },
      { date: '2026-10-02', path: 'Fearful/Anxious/Worried' },
      { date: '2026-10-06', path: 'Happy' },
    ];
    const r = feelingsPerBucket(rows, '2026-10-01', '2026-10-07', 'week');
    expect(r.map((b) => b.periodStart)).toEqual(['2026-09-28', '2026-10-05']);
    expect(r[0].counts).toMatchObject({ Fearful: 2, Happy: 0 });
    expect(Object.keys(r[0].counts)).toEqual(['Happy', 'Sad', 'Disgusted', 'Angry', 'Fearful', 'Bad', 'Surprised']);
    expect(r[1].counts.Happy).toBe(1);
  });

  it('feelingsPerBucket ignores cores that are not on the wheel, including Object.prototype names', () => {
    const rows = [{ date: '2026-10-01', path: 'constructor' }, { date: '2026-10-01', path: 'Gone/Old' }];
    const [b] = feelingsPerBucket(rows, '2026-10-01', '2026-10-01', 'week');
    expect(Object.keys(b.counts)).toEqual(['Happy', 'Sad', 'Disgusted', 'Angry', 'Fearful', 'Bad', 'Surprised']);
  });

  it('lowMoodDates: any rating tracker at 1 or 2, inside the range', () => {
    const e = [
      { trackerId: 1, date: '2026-10-01', value: 2 }, { trackerId: 1, date: '2026-10-02', value: 3 },
      { trackerId: 9, date: '2026-10-03', value: 1 }, { trackerId: 1, date: '2026-09-01', value: 1 },
    ];
    expect([...lowMoodDates(e, new Set([1]), '2026-10-01', '2026-10-31')]).toEqual(['2026-10-01']);
  });

  it('lowMoodFeelings keeps logged depth, counts desc, ties in wheel order, top 8', () => {
    const low = new Set(['2026-10-01', '2026-10-02']);
    const rows = [
      { date: '2026-10-01', path: 'Fearful/Anxious' }, { date: '2026-10-02', path: 'Fearful/Anxious' },
      { date: '2026-10-01', path: 'Fearful/Anxious/Worried' }, { date: '2026-10-01', path: 'Sad' },
      { date: '2026-10-05', path: 'Happy' }, // not a low day
    ];
    expect(lowMoodFeelings(rows, low)).toEqual([
      { path: ['Fearful', 'Anxious'], count: 2 }, { path: ['Sad'], count: 1 }, { path: ['Fearful', 'Anxious', 'Worried'], count: 1 },
    ]);
    const many = ['Happy/Playful', 'Happy/Content', 'Happy/Interested', 'Happy/Proud', 'Happy/Accepted', 'Happy/Powerful',
      'Happy/Peaceful', 'Happy/Trusting', 'Happy/Optimistic', 'Sad/Lonely'].map((path) => ({ date: '2026-10-01', path }));
    const top = lowMoodFeelings(many, new Set(['2026-10-01']));
    expect(top).toHaveLength(8);
    expect(top[0].path).toEqual(['Happy', 'Playful']);
    expect(lowMoodFeelings(many, new Set(['2026-10-01']), 3)).toHaveLength(3);
  });

  it('feelingDates collects distinct dates', () => {
    expect([...feelingDates([{ date: '2026-10-01' }, { date: '2026-10-01' }, { date: '2026-10-02' }])]).toEqual(['2026-10-01', '2026-10-02']);
  });
});
