import { describe, expect, it } from 'vitest';
import { courseBuckets, courseStats, type CourseRule } from './courses';

const today = '2026-10-15';
const c: CourseRule = { kind: 'quantity', unit: 'Lesson', minutesPerUnit: 45, totalUnits: 100, unitsBefore: 5, archived: false };

describe('courseStats', () => {
  it('no entries: unitsDone = unitsBefore, started null, rate 0, weeksToGo null, minutes 0', () => {
    expect(courseStats(c, [], today)).toEqual({
      unitsDone: 5, percent: 5, started: null, lastLogged: null, minutesSpent: 0, measuredMinutesPerUnit: null, ratePerWeek: 0, weeksToGo: null,
    });
  });

  it('sums entries, percent rounds down, minutes exclude unitsBefore', () => {
    const s = courseStats({ ...c, totalUnits: 30 }, [{ date: '2026-10-01', value: 2, minutes: 100 }, { date: '2026-10-14', value: 1, minutes: 35 }], today);
    expect(s).toMatchObject({ unitsDone: 8, percent: 26, minutesSpent: 135 });
  });

  it('0-value entries set neither started nor lastLogged', () => {
    const s = courseStats(c, [{ date: '2026-09-01', value: 0, minutes: null }, { date: '2026-10-02', value: 1, minutes: null }, { date: '2026-10-10', value: 0, minutes: null }], today);
    expect(s).toMatchObject({ started: '2026-10-02', lastLogged: '2026-10-02' });
  });

  it('rate uses the 28 days ending today; weeksToGo rounds up', () => {
    // 2026-09-17 is today−28 (outside), 2026-09-18 is today−27 (inside)
    const s = courseStats(c, [{ date: '2026-09-17', value: 10, minutes: null }, { date: '2026-09-18', value: 6, minutes: null }, { date: '2026-10-15', value: 2, minutes: null }], today);
    expect(s.ratePerWeek).toBe(2);
    expect(s.weeksToGo).toBe(39); // remaining 100 − 23 = 77; 77 / 2 → 39
  });

  it('percent rounds down, so 100% only once the course is complete', () => {
    expect(courseStats({ ...c, totalUnits: 200, unitsBefore: 199 }, [], today).percent).toBe(99);
  });

  it('over 100%: percent above 100, weeksToGo null', () => {
    const s = courseStats({ ...c, unitsBefore: 0 }, [{ date: '2026-10-10', value: 103, minutes: null }], today);
    expect(s).toMatchObject({ unitsDone: 103, percent: 103, weeksToGo: null });
  });

  it('archived (finished or stopped): weeksToGo null', () => {
    expect(courseStats({ ...c, archived: true }, [{ date: '2026-10-10', value: 4, minutes: null }], today).weeksToGo).toBeNull();
  });

  it('time is logged minutes, never the estimate: a minutes-only day counts, pace null without lessons', () => {
    const s = courseStats(c, [{ date: '2026-10-10', value: 0, minutes: 40 }, { date: '2026-10-11', value: 2, minutes: null }], today);
    expect(s).toMatchObject({ minutesSpent: 40, measuredMinutesPerUnit: null });
  });

  it('measuredMinutesPerUnit counts only days with minutes: a 0-lesson day adds time, a lessons-only day is left out', () => {
    const s = courseStats(c, [
      { date: '2026-10-10', value: 2, minutes: 100 },
      { date: '2026-10-11', value: 0, minutes: 30 },
      { date: '2026-10-12', value: 3, minutes: null },
    ], today);
    expect(s).toMatchObject({ minutesSpent: 130, measuredMinutesPerUnit: 65 });
  });

  it('a minute-unit course: a value without minutes is its time', () => {
    const s = courseStats({ ...c, unit: 'minutes', minutesPerUnit: null }, [{ date: '2026-10-10', value: 25, minutes: null }], today);
    expect(s.minutesSpent).toBe(25);
  });

  it('a minutes-only first day starts the course and is its last logged day', () => {
    const s = courseStats(c, [{ date: '2026-10-10', value: 0, minutes: 40 }, { date: '2026-10-09', value: 0, minutes: 0 }], today);
    expect(s).toMatchObject({ started: '2026-10-10', lastLogged: '2026-10-10' });
  });
});

describe('courseBuckets', () => {
  const entries = [{ date: '2026-10-01', value: 2, minutes: null }, { date: '2026-10-14', value: 1, minutes: null }];

  it('weekly units and minutes from started to today, zero-filled', () => {
    const logged = [{ date: '2026-10-01', value: 2, minutes: 90 }, { date: '2026-10-02', value: 0, minutes: 30 }, { date: '2026-10-14', value: 1, minutes: null }];
    expect(courseBuckets(c, logged, { started: '2026-10-01', lastLogged: '2026-10-14' }, null, today)).toEqual({
      bucket: 'week',
      perBucket: [
        { periodStart: '2026-09-28', units: 2, minutes: 120 },
        { periodStart: '2026-10-05', units: 0, minutes: 0 },
        { periodStart: '2026-10-12', units: 1, minutes: 0 },
      ],
    });
  });

  it('a finished course runs to the later of finished and lastLogged', () => {
    const early = courseBuckets(c, entries, { started: '2026-10-01', lastLogged: '2026-10-14' }, '2026-10-02', '2026-12-01');
    expect(early.perBucket.map((b) => b.periodStart)).toEqual(['2026-09-28', '2026-10-05', '2026-10-12']);
    const late = courseBuckets(c, entries, { started: '2026-10-01', lastLogged: '2026-10-14' }, '2026-10-20', '2026-12-01');
    expect(late.perBucket.at(-1)?.periodStart).toBe('2026-10-19');
  });

  it('over ~26 weeks switches to months', () => {
    const r = courseBuckets(c, [{ date: '2026-01-05', value: 1, minutes: null }], { started: '2026-01-05', lastLogged: '2026-01-05' }, null, today);
    expect(r.bucket).toBe('month');
    expect(r.perBucket[0]).toEqual({ periodStart: '2026-01-01', units: 1, minutes: 0 });
    expect(r.perBucket).toHaveLength(10);
  });

  it('no entries → week, []', () => {
    expect(courseBuckets(c, [], { started: null, lastLogged: null }, null, today)).toEqual({ bucket: 'week', perBucket: [] });
  });
});
