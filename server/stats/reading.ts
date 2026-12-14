import { periodBounds } from '../../shared/dates';
import type { Book, DateStr, Period, ReadingLogRow } from '../../shared/types';
import { bucketStarts } from './buckets';

/** The reading-log fields the page maths needs. */
export type LogRow = Pick<ReadingLogRow, 'bookId' | 'date' | 'pageReached'>;
/** The book fields the page maths needs: where tracking began and how its pages map to printed pages. */
export type BookPaging = Pick<Book, 'id' | 'startPage' | 'totalPages' | 'printedPages'>;

/**
 * Pages read on each date: for every book, its page position minus the previous
 * position, summed across books. Logs may arrive in any order. Before a book's first log
 * the position is its `startPage` (progress from before tracking); a book not in `books` starts at 0.
 * A downward correction counts as 0 pages, never negative.
 * A book with `printedPages` has its gaps scaled by printedPages / totalPages, so the result is
 * in printed pages; values are left unrounded.
 */
export function pagesReadByDate(logs: readonly LogRow[], books: readonly BookPaging[]): Map<DateStr, number> {
  const byId = new Map(books.map((b) => [b.id, b]));
  const out = new Map<DateStr, number>();
  const sorted = [...logs].sort((a, b) => a.bookId - b.bookId || a.date.localeCompare(b.date));
  let prevBook: number | null = null;
  let prevPage = 0;
  let scale = 1;
  for (const log of sorted) {
    if (log.bookId !== prevBook) {
      prevBook = log.bookId;
      const book = byId.get(log.bookId);
      prevPage = book?.startPage ?? 0;
      scale = book?.printedPages != null ? book.printedPages / book.totalPages : 1;
    }
    out.set(log.date, (out.get(log.date) ?? 0) + Math.max(0, log.pageReached - prevPage) * scale);
    prevPage = log.pageReached;
  }
  return out;
}

/** Dates with any pages read, from pagesReadByDate's output (a downward correction alone is not reading). */
export function datesWithPages(pagesByDate: ReadonlyMap<DateStr, number>): Set<DateStr> {
  const out = new Set<DateStr>();
  for (const [date, pages] of pagesByDate) if (pages > 0) out.add(date);
  return out;
}

/** Dates on which any pages were read. */
export function readingDates(logs: readonly LogRow[], books: readonly BookPaging[]): Set<DateStr> {
  return datesWithPages(pagesReadByDate(logs, books));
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
export function latestPages(logs: readonly LogRow[]): Map<number, number> {
  const latest = new Map<number, { date: DateStr; page: number }>();
  for (const log of logs) {
    const held = latest.get(log.bookId);
    if (!held || log.date > held.date) latest.set(log.bookId, { date: log.date, page: log.pageReached });
  }
  return new Map([...latest].map(([bookId, { page }]) => [bookId, page]));
}
