import { describe, expect, it } from 'vitest';
import { groupBySubject } from '../../../shared/subjects';
import type { DashboardData, Tracker } from '../../../shared/types';
import { hours } from '../format';
import { quantityCharts, subjectTimeChart, visibleTrackers } from './AreaCharts';

const tracker = (id: number, extra: Partial<Tracker>): Tracker => ({
  id, areaId: 1, name: `T${id}`, kind: 'quantity', unit: 'Lesson', archived: false, subject: null, minutesPerUnit: null,
  position: id, totalUnits: null, unitsBefore: 0, finished: null, ...extra,
});

const X = '2026-12-07';
const data = (trackers: Tracker[], minutes: Record<number, number>): DashboardData => ({
  today: '2026-12-13', from: X, to: '2026-12-13', bucket: 'week', trackers, areas: [], goals: [],
  trackerTotals: trackers.map((t) => ({ trackerId: t.id, periodStart: X, total: 1 })),
  trackerMinutes: Object.entries(minutes).map(([id, m]) => ({ trackerId: Number(id), periodStart: X, minutes: m })),
  checkDays: [], mood: [], pagesRead: [{ periodStart: X, pages: 0 }],
} as unknown as DashboardData);

const timeChart = (trackers: Tracker[], minutes: Record<number, number>) =>
  quantityCharts(trackers, data(trackers, minutes)).find((s) => s.unit === 'h');

describe('quantityCharts time chart', () => {
  it('a course alone gets a "Time per" chart, solid and unlabelled', () => {
    const course = tracker(1, { totalUnits: 20, minutesPerUnit: 45 });
    const spec = timeChart([course], { 1: 40 });
    expect(spec?.title).toBe('Time per week (hours)');
    expect(spec?.series).toEqual([{ key: 't1', label: 'T1', color: expect.any(String), opacity: undefined }]);
  });
  it('with an estimated tracker the title says Estimated, and only it is "(est.)"', () => {
    const course = tracker(1, { totalUnits: 20 });
    const est = tracker(2, { minutesPerUnit: 30 });
    const spec = timeChart([course, est], { 1: 40, 2: 30 });
    expect(spec?.title).toBe('Estimated total time per week (hours)');
    expect(spec?.series.map((s) => s.label)).toEqual(['T1', 'T2 (est.)']);
    expect(spec?.series[0].opacity).toBeUndefined();
    expect(spec?.series[1].opacity).toBeDefined();
  });
  it('minute trackers alone get no time chart (their unit chart already shows time)', () =>
    expect(timeChart([tracker(1, { unit: 'minutes' })], { 1: 30 })).toBeUndefined());
  it('a course in a minute unit alone gets no time chart (its unit chart already shows its time)', () =>
    expect(timeChart([tracker(1, { unit: 'minutes', totalUnits: 600 })], { 1: 30 })).toBeUndefined());
  it('a course turned back, in lessons with no estimate, keeps its logged hours on a time chart', () => {
    const turnedBack = tracker(1, { name: 'Core Theory' });
    const spec = timeChart([turnedBack], { 1: 50 });
    expect(spec?.title).toBe('Time per week (hours)');
    expect(spec?.series.map((s) => s.label)).toEqual(['Core Theory']);
    expect(spec?.rows[0].t1).toBe(hours(50));
  });
  it('an estimate on a minute unit still gets a time chart (its unit chart shows value, not time)', () =>
    expect(timeChart([tracker(1, { unit: 'minutes', minutesPerUnit: 2 })], { 1: 60 })?.title)
      .toBe('Estimated total time per week (hours)'));
  it('no time logged, no chart', () => expect(timeChart([tracker(1, { totalUnits: 20 })], { 1: 0 })).toBeUndefined());
});

describe('subjectTimeChart title', () => {
  const twoSubjects = (b: Partial<Tracker>) => {
    const ts = [tracker(1, { subject: 'C++', totalUnits: 20 }), tracker(2, { subject: 'Maths', ...b })];
    return subjectTimeChart(groupBySubject(ts), data(ts, { 1: 40, 2: 30 }))?.title;
  };
  it('real time only: "Time by subject"', () =>
    expect(twoSubjects({ unit: 'minutes' })).toBe('Time by subject per week (hours)'));
  it('an estimated tracker in the area: "Estimated time by subject"', () =>
    expect(twoSubjects({ minutesPerUnit: 30 })).toBe('Estimated time by subject per week (hours)'));
});

describe('visibleTrackers', () => {
  it('keeps a finished (archived) course whose range has minutes but 0 lessons', () => {
    const done = tracker(1, { totalUnits: 20, finished: '2026-12-10', archived: true });
    const d = { ...data([done], { 1: 40 }), trackerTotals: [{ trackerId: 1, periodStart: X, total: 0 }] } as DashboardData;
    expect(visibleTrackers([done], d)).toEqual([done]);
    expect(quantityCharts(visibleTrackers([done], d), d).find((s) => s.unit === 'h')?.rows[0].t1).toBe(hours(40));
  });
  it('still drops an archived tracker with nothing in the range', () => {
    const old = tracker(1, { archived: true });
    const d = { ...data([old], { 1: 0 }), trackerTotals: [{ trackerId: 1, periodStart: X, total: 0 }] } as DashboardData;
    expect(visibleTrackers([old], d)).toEqual([]);
  });
});
