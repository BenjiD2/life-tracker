import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { dateQuery, entryInput, entryKey } from '../../shared/schemas';
import { isCourse, isMinuteUnit } from '../../shared/subjects';
import type { Kind } from '../../shared/types';
import type { Db } from '../db/client';
import { entries, trackers } from '../db/schema';
import { fail, validate } from './http';

/** Why `value` is invalid for a tracker of this kind (spec §7), or null if it's fine. */
function valueError(kind: Kind, value: number): string | null {
  switch (kind) {
    case 'check':
      return value === 1 ? null : 'A check entry must have value 1 (uncheck by deleting it)';
    case 'rating':
      return Number.isInteger(value) && value >= 1 && value <= 5 ? null : 'Rating must be a whole number 1–5';
    case 'quantity':
      return value >= 0 ? null : 'Amount must be 0 or more';
  }
}

export function entryRoutes(db: Db) {
  return new Hono()
    .get('/entries', validate('query', dateQuery), (c) =>
      c.json(db.select().from(entries).where(eq(entries.date, c.req.valid('query').date)).all()),
    )
    .put('/entries', validate('json', entryInput), (c) => {
      const input = c.req.valid('json');
      const tracker = db.select().from(trackers).where(eq(trackers.id, input.trackerId)).get();
      if (!tracker) return fail(c, 404, 'Tracker not found');
      const error = valueError(tracker.kind, input.value);
      if (error) return fail(c, 400, error);
      const course = isCourse(tracker);
      // The key at all, null included: a null would clear minutes left from when the tracker was a course.
      if (input.minutes !== undefined && !course) return fail(c, 400, 'Minutes only apply to courses');
      // A course in a minute unit: its value is its minutes, always (overriding any `minutes` sent), so an edited
      // day (copied by Make course…) never keeps stale minutes. A plain tracker in a minute unit clears minutes
      // left from when it was a course: its value is its time, and a stale count would make a 0 day look active.
      const minuteUnit = isMinuteUnit(tracker.unit);
      const minutes = minuteUnit ? (course ? input.value : null) : input.minutes;
      const values = {
        trackerId: input.trackerId, date: input.date, value: input.value, note: input.note ?? null, minutes: minutes ?? null,
      };
      // Saving lessons alone must not wipe the day's minutes: only a request that names `minutes` changes them.
      const set = { value: values.value, note: values.note, ...(minutes !== undefined && { minutes: values.minutes }) };
      const row = db
        .insert(entries)
        .values(values)
        .onConflictDoUpdate({ target: [entries.trackerId, entries.date], set })
        .returning()
        .get();
      return c.json(row);
    })
    .delete('/entries', validate('query', entryKey), (c) => {
      const { trackerId, date } = c.req.valid('query');
      db.delete(entries).where(and(eq(entries.trackerId, trackerId), eq(entries.date, date))).run();
      return c.body(null, 204);
    });
}
