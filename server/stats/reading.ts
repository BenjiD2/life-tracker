import { periodBounds } from '../../shared/dates';
import type { DateStr, Period } from '../../shared/types';
import { bucketStarts } from './buckets';

/**
 * Pages read on each date: for every book, its page position minus the previous
 * position, summed across books. Logs may arrive in any order. Before a book's first log
 * the position is its starting page from `startPages` (progress from before tracking), else 0.
 * A downward correction counts as 0 pages, never negative.
 * Each book's gaps are multiplied by its entry in `scales` (missing = 1), so with
 * printed-page scales the result is in printed pages; values are left unrounded.
 */
export function pagesReadByDate(
  logs: { bookId: number; date: DateStr; pageReached: number }[],
  startPages: ReadonlyMap<number, number> = new Map(),
  scales: ReadonlyMap<number, number> = new Map(),
): Map<DateStr, number> {
  const out = new Map<DateStr, number>();
  const sorted = [...logs].sort((a, b) => a.bookId - b.bookId || a.date.localeCompare(b.date));
  let prevBook: number | null = null;
  let prevPage = 0;
  let scale = 1;
  for (const log of sorted) {
    if (log.bookId !== prevBook) {
      prevBook = log.bookId;
      prevPage = startPages.get(log.bookId) ?? 0;
      scale = scales.get(log.bookId) ?? 1;
    }
    out.set(log.date, (out.get(log.date) ?? 0) + Math.max(0, log.pageReached - prevPage) * scale);
    prevPage = log.pageReached;
  }
  return out;
}

/** Each book with a printed page count → printedPages / totalPages, the scale that turns its pages into printed pages. */
export function bookScales(books: { id: number; totalPages: number; printedPages: number | null }[]): Map<number, number> {
  return new Map(books.flatMap((b) => (b.printedPages === null ? [] : [[b.id, b.printedPages / b.totalPages] as const])));
}

/** Dates on which any pages were read (a downward correction alone is not reading). */
export function readingDates(
  logs: { bookId: number; date: DateStr; pageReached: number }[],
  startPages: ReadonlyMap<number, number> = new Map(),
  scales: ReadonlyMap<number, number> = new Map(),
): Set<DateStr> {
  const out = new Set<DateStr>();
  for (const [date, pages] of pagesReadByDate(logs, startPages, scales)) if (pages > 0) out.add(date);
  return out;
}

/**
 * Pages read per bucket overlapping [from, to], zero-filled; only days inside the range count.
 * Each bucket's total is rounded to whole pages (scaled days can be fractional), but a bucket with any
 * reading shows at least 1, so it agrees with readingDates and the chart never hides real reading.
 */
export function pagesPerBucket(
  pagesByDate: ReadonlyMap<DateStr, number>,
  from: DateStr,
  to: DateStr,
  bucket: Period,
): { periodStart: DateStr; pages: number }[] {
  const sums = new Map<DateStr, number>();
  for (const [date, pages] of pagesByDate) {
    if (date < from || date > to) continue;
    const start = periodBounds(date, bucket).start;
    sums.set(start, (sums.get(start) ?? 0) + pages);
  }
  return bucketStarts(from, to, bucket).map((periodStart) => {
    const sum = sums.get(periodStart) ?? 0;
    return { periodStart, pages: sum > 0 ? Math.max(1, Math.round(sum)) : 0 };
  });
}

/** Each logged book's page position on its latest logged date. */
export function latestPages(logs: { bookId: number; date: DateStr; pageReached: number }[]): Map<number, number> {
  const latest = new Map<number, { date: DateStr; page: number }>();
  for (const log of logs) {
    const held = latest.get(log.bookId);
    if (!held || log.date > held.date) latest.set(log.bookId, { date: log.date, page: log.pageReached });
  }
  return new Map([...latest].map(([bookId, { page }]) => [bookId, page]));
}
