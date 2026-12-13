import { addDays, periodBounds } from '../../shared/dates';
import { minutesFactor } from '../../shared/subjects';
import type { CourseStats, DateStr, Period, Tracker } from '../../shared/types';
import { bucketFor, bucketStarts } from './buckets';

/** The tracker fields a course's numbers depend on. A course is a quantity tracker with a total. */
export type CourseRule = Pick<Tracker, 'kind' | 'unit' | 'minutesPerUnit' | 'unitsBefore' | 'archived'> & { totalUnits: number };
type DayValue = { date: DateStr; value: number };

/** Window for the recent rate: the 28 days ending today, reported per week. */
const RATE_DAYS = 28;

/** Progress of one course over its full history. `entries` are this course's only. */
export function courseStats(course: CourseRule, entries: DayValue[], today: DateStr): CourseStats {
  const logged = entries.reduce((sum, e) => sum + e.value, 0);
  const unitsDone = course.unitsBefore + logged;
  const days = entries.filter((e) => e.value > 0).map((e) => e.date).sort();
  const factor = minutesFactor(course);

  const since = addDays(today, -(RATE_DAYS - 1));
  const recent = entries.filter((e) => e.date >= since && e.date <= today).reduce((sum, e) => sum + e.value, 0);
  const ratePerWeek = recent / (RATE_DAYS / 7);
  const remaining = course.totalUnits - unitsDone;

  return {
    unitsDone,
    percent: Math.floor((unitsDone / course.totalUnits) * 100), // down, so 100% means complete
    started: days[0] ?? null,
    lastLogged: days.at(-1) ?? null,
    minutesSpent: factor === null ? null : logged * factor, // unitsBefore has no known time
    ratePerWeek,
    weeksToGo: !course.archived && ratePerWeek > 0 && remaining > 0 ? Math.ceil(remaining / ratePerWeek) : null,
  };
}

/**
 * Units per week (month beyond ~26 weeks), zero-filled, from the first logged day to today, or for a finished
 * course to the later of `finished` and its last logged day, so the bars always add up to everything logged.
 */
export function courseBuckets(
  entries: DayValue[],
  { started, lastLogged }: Pick<CourseStats, 'started' | 'lastLogged'>,
  finished: DateStr | null,
  today: DateStr,
): { bucket: Period; perBucket: { periodStart: DateStr; units: number }[] } {
  if (started === null) return { bucket: 'week', perBucket: [] };
  const end = finished === null ? today : lastLogged !== null && lastLogged > finished ? lastLogged : finished;
  const bucket = bucketFor(started, end);
  const sums = new Map<DateStr, number>();
  for (const e of entries) {
    const start = periodBounds(e.date, bucket).start;
    sums.set(start, (sums.get(start) ?? 0) + e.value);
  }
  return { bucket, perBucket: bucketStarts(started, end, bucket).map((periodStart) => ({ periodStart, units: sums.get(periodStart) ?? 0 })) };
}
