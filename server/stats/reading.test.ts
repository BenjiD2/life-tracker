import { describe, expect, it } from 'vitest';
import { type BookPaging, latestPages, pagesPerBucket, pagesReadByDate, readingDates } from './reading';

const book = (o: Partial<BookPaging> & { id: number }): BookPaging => ({ startPage: 0, totalPages: 1000, printedPages: null, ...o });

describe('pagesReadByDate', () => {
  it('diffs page positions per book and sums across books per date', () => {
    const r = pagesReadByDate([
      { bookId: 1, date: '2026-10-03', pageReached: 50 },
      { bookId: 1, date: '2026-10-01', pageReached: 20 }, // first log: 20 − 0
      { bookId: 2, date: '2026-10-03', pageReached: 10 },
      { bookId: 1, date: '2026-10-07', pageReached: 45 }, // correction downward → 0, not −5
    ], []);
    expect(r.get('2026-10-01')).toBe(20);
    expect(r.get('2026-10-03')).toBe(40); // 30 (book 1, gap since 10-01) + 10 (book 2)
    expect(r.get('2026-10-07')).toBe(0);
  });

  it("measures a book's first log from its starting page, not 0", () => {
    const r = pagesReadByDate(
      [{ bookId: 1, date: '2026-10-01', pageReached: 210 }, { bookId: 2, date: '2026-10-01', pageReached: 15 }],
      [book({ id: 1, startPage: 200 })], // book 2 is not in the list → starts at 0
    );
    expect(r.get('2026-10-01')).toBe(25);
  });

  it('is empty for no logs', () => {
    expect(pagesReadByDate([], [book({ id: 1 })]).size).toBe(0);
  });

  it('scales a book with printedPages by printedPages / totalPages; one without stays 1:1', () => {
    const r = pagesReadByDate(
      [
        { bookId: 1, date: '2026-10-01', pageReached: 90 },
        { bookId: 1, date: '2026-10-02', pageReached: 150 },
        { bookId: 2, date: '2026-10-02', pageReached: 10 },
      ],
      [book({ id: 1, totalPages: 900, printedPages: 300 }), book({ id: 2, totalPages: 200 })],
    );
    expect(r.get('2026-10-01')).toBeCloseTo(30);
    expect(r.get('2026-10-02')).toBeCloseTo(30); // 60/3 + 10 unscaled
  });

  it('scales the gap from the starting page, not the position', () => {
    const r = pagesReadByDate(
      [{ bookId: 1, date: '2026-10-01', pageReached: 330 }],
      [book({ id: 1, startPage: 300, totalPages: 600, printedPages: 300 })],
    );
    expect(r.get('2026-10-01')).toBeCloseTo(15);
  });
});

describe('readingDates', () => {
  it('a day with a tiny scaled gap is still a reading day', () => {
    const logs = [{ bookId: 1, date: '2026-10-01', pageReached: 1 }];
    expect(readingDates(logs, [book({ id: 1, totalPages: 1000, printedPages: 400 })]).has('2026-10-01')).toBe(true);
  });
});

describe('pagesPerBucket', () => {
  it('sums pages per bucket, zero-filled, and drops dates outside the range', () => {
    const pages = new Map([['2026-09-30', 7], ['2026-10-01', 10], ['2026-10-02', 5], ['2026-10-15', 99]]);
    expect(pagesPerBucket(pages, '2026-10-01', '2026-10-07', 'week')).toEqual([
      { periodStart: '2026-09-28', pages: 15 },
      { periodStart: '2026-10-05', pages: 0 },
    ]);
  });

  it('rounds each bucket to whole pages', () => {
    const pages = new Map([['2026-10-01', 10.3], ['2026-10-02', 0.4], ['2026-10-06', 0.4]]);
    expect(pagesPerBucket(pages, '2026-10-01', '2026-10-07', 'week')).toEqual([
      { periodStart: '2026-09-28', pages: 11 }, // 10.7 → 11
      { periodStart: '2026-10-05', pages: 1 }, // 0.4 → 1: some reading never shows as none
    ]);
  });

  it('keeps an empty bucket at 0', () => {
    const pages = new Map([['2026-10-01', 0]]);
    expect(pagesPerBucket(pages, '2026-10-01', '2026-10-04', 'week')).toEqual([{ periodStart: '2026-09-28', pages: 0 }]);
  });
});

describe('latestPages', () => {
  it('each book maps to the page of its latest date, whatever the log order', () => {
    const latest = latestPages([
      { bookId: 1, date: '2026-10-03', pageReached: 80 },
      { bookId: 1, date: '2026-10-01', pageReached: 90 },
      { bookId: 2, date: '2026-10-02', pageReached: 5 },
    ]);
    expect([...latest]).toEqual([[1, 80], [2, 5]]);
  });
});
