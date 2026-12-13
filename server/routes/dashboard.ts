import { Hono } from 'hono';
import { isBooksArea } from '../../shared/books-area';
import { isMoodArea } from '../../shared/mood-area';
import { rangeQuery } from '../../shared/schemas';
import type { DashboardData, DateStr } from '../../shared/types';
import type { Db } from '../db/client';
import { areas, books, entries, feelings, readingLog, trackers } from '../db/schema';
import { bucketFor } from '../stats/buckets';
import { checkDaysInRange, ratingSeries, totalsPerBucket } from '../stats/dashboard';
import { feelingDates, feelingsPerBucket, lowMoodDates, lowMoodFeelings } from '../stats/feelings';
import { bookScales, pagesPerBucket, pagesReadByDate, readingDates } from '../stats/reading';
import { activeDates, datesInRange } from '../stats/streaks';
import { minutesPerBucket } from '../stats/time';
import { goalsWithProgress } from './goal-progress';
import { validate } from './http';

export function dashboardRoutes(db: Db, today: () => DateStr) {
  return new Hono().get('/dashboard', validate('query', rangeQuery), (c) => {
    const now = today();
    const { from, to } = c.req.valid('query');
    const bucket = bucketFor(from, to);

    const allTrackers = db.select().from(trackers).all();
    const allEntries = db.select().from(entries).all();
    // Deltas need each book's full history, so diff everything, then keep the range.
    const logs = db.select().from(readingLog).all();
    const allBooks = db.select().from(books).all();
    const startPages = new Map(allBooks.map((b) => [b.id, b.startPage]));
    const scales = bookScales(allBooks); // ebook pages → printed pages
    const readDays = readingDates(logs, startPages, scales);

    const feelingRows = db.select().from(feelings).all();
    const feelDays = feelingDates(feelingRows);
    const allAreas = db.select().from(areas).all();
    const moodAreaIds = new Set(allAreas.filter(isMoodArea).map((a) => a.id));
    // Rating trackers in the Mood area, archived included: their history still counts.
    const ratingIds = new Set(allTrackers.filter((t) => t.kind === 'rating' && moodAreaIds.has(t.areaId)).map((t) => t.id));
    const lowDates = lowMoodDates(allEntries, ratingIds, from, to);

    const areaRows = allAreas.map((area) => {
      const ids = new Set(allTrackers.filter((t) => t.areaId === area.id).map((t) => t.id));
      const also = [...(isBooksArea(area) ? readDays : []), ...(isMoodArea(area) ? feelDays : [])];
      const active = activeDates(allEntries, ids, also);
      return { area, activeDates: datesInRange(active, from, to) };
    });

    const trackerTotals = totalsPerBucket(allTrackers, allEntries, from, to, bucket);
    const out: DashboardData = {
      today: now, from, to, bucket, trackers: allTrackers, areas: areaRows, goals: goalsWithProgress(db, now), trackerTotals,
      // Until entries carry minutes (Task 2), every entry's time comes from its tracker's rule.
      trackerMinutes: minutesPerBucket(allTrackers, allEntries.map((e) => ({ ...e, minutes: null })), from, to, bucket),
      checkDays: checkDaysInRange(allTrackers, allEntries, from, to),
      mood: ratingSeries(allTrackers, allEntries, from, to),
      pagesRead: pagesPerBucket(pagesReadByDate(logs, startPages, scales), from, to, bucket),
      feelingsPerBucket: feelingsPerBucket(feelingRows, from, to, bucket),
      lowMood: { days: lowDates.size, feelings: lowMoodFeelings(feelingRows, lowDates) },
    };
    return c.json(out);
  });
}
