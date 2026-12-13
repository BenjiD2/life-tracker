import { periodBounds } from '../../shared/dates';
import { countsTowardTime, entryMinutes, type CourseTimeRule } from '../../shared/subjects';
import type { DateStr, Period } from '../../shared/types';
import { bucketStarts } from './buckets';

/**
 * Time in minutes per bucket of [from, to], summed from each entry's `entryMinutes` (a course's time doesn't follow
 * its lesson count, so bucket totals × factor won't do). Zero-filled rows for every tracker that counts toward time,
 * in `trackers` order, then bucket. `entries` may span all history: it decides whether a tracker has logged minutes.
 */
export function minutesPerBucket(
  trackers: ({ id: number } & CourseTimeRule)[],
  entries: { trackerId: number; date: DateStr; value: number; minutes: number | null }[],
  from: DateStr,
  to: DateStr,
  bucket: Period,
): { trackerId: number; periodStart: DateStr; minutes: number }[] {
  const byId = new Map(trackers.map((t) => [t.id, t]));
  const withMinutes = new Set<number>();
  const sums = new Map<string, number>(); // `${trackerId}|${periodStart}`
  for (const e of entries) {
    const t = byId.get(e.trackerId);
    if (!t) continue;
    if (e.minutes !== null) withMinutes.add(e.trackerId);
    if (e.date < from || e.date > to) continue;
    const key = `${e.trackerId}|${periodBounds(e.date, bucket).start}`;
    sums.set(key, (sums.get(key) ?? 0) + entryMinutes(t, e));
  }
  const starts = bucketStarts(from, to, bucket);
  return trackers
    .filter((t) => countsTowardTime(t, withMinutes.has(t.id)))
    .flatMap((t) => starts.map((periodStart) => ({ trackerId: t.id, periodStart, minutes: sums.get(`${t.id}|${periodStart}`) ?? 0 })));
}
