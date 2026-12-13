import { asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type { CourseDetail, CourseSummary, DateStr, Tracker } from '../../shared/types';
import type { Db } from '../db/client';
import { entries, trackers } from '../db/schema';
import { courseBuckets, courseStats } from '../stats/courses';
import { fail, paramId } from './http';

type Course = Tracker & { totalUnits: number };
const isCourse = (t: Tracker): t is Course => t.kind === 'quantity' && t.totalUnits !== null;

/** Courses: quantity trackers with a total. Their entries are ordinary entries; this only reads them. */
export function courseRoutes(db: Db, today: () => DateStr) {
  const entriesOf = (id: number) =>
    db.select({ date: entries.date, value: entries.value, minutes: entries.minutes }).from(entries).where(eq(entries.trackerId, id)).all();

  return new Hono()
    .get('/courses', (c) => {
      const courses = db.select().from(trackers).orderBy(asc(trackers.position), asc(trackers.id)).all().filter(isCourse);
      const byTracker = new Map<number, { date: DateStr; value: number; minutes: number | null }[]>();
      for (const e of db.select().from(entries).all()) {
        const list = byTracker.get(e.trackerId) ?? [];
        list.push(e);
        byTracker.set(e.trackerId, list);
      }
      const out: CourseSummary[] = courses.map((t) => ({ ...t, ...courseStats(t, byTracker.get(t.id) ?? [], today()) }));
      return c.json(out);
    })
    .get('/courses/:id', (c) => {
      const id = paramId(c);
      const t = id === null ? undefined : db.select().from(trackers).where(eq(trackers.id, id)).get();
      if (!t || !isCourse(t)) return fail(c, 404, 'Course not found');
      const own = entriesOf(t.id);
      const stats = courseStats(t, own, today());
      const out: CourseDetail = { ...t, ...stats, ...courseBuckets(t, own, stats, t.finished, today()) };
      return c.json(out);
    });
}
