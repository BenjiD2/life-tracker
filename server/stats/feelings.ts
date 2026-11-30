import { WHEEL, comparePaths, splitPath } from '../../shared/feelings';
import { periodBounds } from '../../shared/dates';
import type { DateStr, Period } from '../../shared/types';
import { bucketStarts } from './buckets';

type FeelingRow = { date: DateStr; path: string };

/** Feelings per core per bucket overlapping [from, to]; every core present (wheel order, 0-filled). Only days inside the range count. */
export function feelingsPerBucket(
  rows: FeelingRow[],
  from: DateStr,
  to: DateStr,
  bucket: Period,
): { periodStart: DateStr; counts: Record<string, number> }[] {
  const out = bucketStarts(from, to, bucket).map((periodStart) => ({
    periodStart,
    counts: Object.fromEntries(WHEEL.map((c) => [c.name, 0])) as Record<string, number>,
  }));
  const byStart = new Map(out.map((b) => [b.periodStart, b]));
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const counts = byStart.get(periodBounds(r.date, bucket).start)?.counts;
    const core = splitPath(r.path)[0];
    if (counts && Object.hasOwn(counts, core)) counts[core] += 1; // not `in`: that also matches inherited keys like `constructor`
  }
  return out;
}

/** Dates in [from, to] where any of `ratingIds` is rated 2 or lower. */
export function lowMoodDates(
  entries: { trackerId: number; date: DateStr; value: number }[],
  ratingIds: ReadonlySet<number>,
  from: DateStr,
  to: DateStr,
): Set<DateStr> {
  const out = new Set<DateStr>();
  for (const e of entries) if (ratingIds.has(e.trackerId) && e.value <= 2 && e.date >= from && e.date <= to) out.add(e.date);
  return out;
}

/** Feelings logged on low-mood days, at the depth they were logged; count desc, ties in wheel order. */
export function lowMoodFeelings(
  rows: FeelingRow[],
  lowDates: ReadonlySet<DateStr>,
  limit = 8,
): { path: string[]; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) if (lowDates.has(r.date)) counts.set(r.path, (counts.get(r.path) ?? 0) + 1);
  return [...counts]
    .map(([path, count]) => ({ path: splitPath(path), count }))
    .sort((a, b) => b.count - a.count || comparePaths(a.path, b.path))
    .slice(0, limit);
}

export function feelingDates(rows: { date: DateStr }[]): Set<DateStr> {
  return new Set(rows.map((r) => r.date));
}
