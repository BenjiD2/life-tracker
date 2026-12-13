import { and, asc, eq, gt, isNull, max, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { areaInput, areaPatch, trackerInput, trackerOrder, trackerPatch } from '../../shared/schemas';
import type { TrackerPatch } from '../../shared/schemas';
import { minutesFactor } from '../../shared/subjects';
import type { DateStr, Tracker } from '../../shared/types';
import type { Db } from '../db/client';
import { areas, entries, goals, trackers } from '../db/schema';
import { fail, paramId, validate } from './http';

const NOT_QUANTITY = 'Minutes per unit only applies to quantity trackers';
const NOT_COURSE_KIND = 'Course fields only apply to quantity trackers';

/** Why a tracker's course numbers don't fit together, or null. A course is a quantity tracker with a total. */
function unitsError(totalUnits: number | null, unitsBefore: number): string | null {
  if (totalUnits === null) return unitsBefore > 0 ? 'unitsBefore needs a totalUnits' : null;
  return unitsBefore > totalUnits ? `unitsBefore can't be more than totalUnits (${totalUnits})` : null;
}

type Refusal = { status: 400 | 409; error: string };

/**
 * Checks a PATCH's course fields and returns the patch to store. Keeps the invariant that a finished course is
 * always archived, in both directions: finishing archives, reopening (finished: null) or unarchiving clears both.
 * `lastLogged` is the tracker's latest active day (value > 0 or minutes > 0; null with none), the earliest it can be finished.
 */
function coursePatch(tracker: Tracker, patch: TrackerPatch, today: DateStr, lastLogged: () => DateStr | null): Refusal | { set: TrackerPatch } {
  const set = { ...patch };
  if (patch.archived !== undefined && patch.finished !== undefined && patch.archived !== (patch.finished !== null))
    return { status: 400, error: 'archived and finished disagree' };
  if ((patch.totalUnits != null || (patch.unitsBefore ?? 0) > 0) && tracker.kind !== 'quantity')
    return { status: 400, error: NOT_COURSE_KIND };
  if (patch.totalUnits === null) {
    if (tracker.finished !== null && patch.finished !== null)
      return { status: 409, error: `${tracker.name} is finished; reopen it before clearing its total` };
  }
  const totalUnits = set.totalUnits !== undefined ? set.totalUnits : tracker.totalUnits;
  // A plain tracker keeps its stored unitsBefore (dormant), so restoring the total restores the course;
  // only a request that sets unitsBefore itself needs a total.
  const error = unitsError(totalUnits, set.unitsBefore ?? (totalUnits === null ? 0 : tracker.unitsBefore));
  if (error) return { status: 400, error };

  if (patch.finished) {
    if (totalUnits === null) return { status: 400, error: 'Only a course can be marked done' };
    if (patch.finished > today) return { status: 400, error: "finished can't be in the future" };
    const last = lastLogged();
    if (last !== null && patch.finished < last) return { status: 400, error: `finished can't be before the last logged day (${last})` };
    set.archived = true;
  } else if (patch.finished === null) {
    set.archived = false;
  } else if (patch.archived === false && tracker.finished !== null) {
    set.finished = null; // Unarchive reopens a finished course
  }
  return { set };
}

export function catalogRoutes(db: Db, today: () => DateStr) {
  const findArea = (id: number | null) => (id === null ? undefined : db.select().from(areas).where(eq(areas.id, id)).get());
  const trackersInOrder = () => db.select().from(trackers).orderBy(asc(trackers.position), asc(trackers.id)).all();

  return new Hono()
    .get('/areas', (c) => c.json(db.select().from(areas).all()))
    .post('/areas', validate('json', areaInput), (c) => {
      const row = db.insert(areas).values(c.req.valid('json')).returning().get();
      return c.json(row, 201);
    })
    .patch('/areas/:id', validate('json', areaPatch), (c) => {
      const area = findArea(paramId(c));
      if (!area) return fail(c, 404, 'Area not found');
      const patch = c.req.valid('json');
      if (Object.keys(patch).length === 0) return c.json(area);
      return c.json(db.update(areas).set(patch).where(eq(areas.id, area.id)).returning().get());
    })
    .delete('/areas/:id', (c) => {
      const area = findArea(paramId(c));
      if (!area) return fail(c, 404, 'Area not found');
      const own = db.select().from(trackers).where(eq(trackers.areaId, area.id)).all();
      if (own.length > 0) {
        // Trackers are never deleted (their history counts), so the way out is moving them.
        const names = own.map((t) => (t.archived ? `${t.name} (archived)` : t.name)).join(', ');
        return fail(c, 409, `"${area.name}" still has trackers: ${names}. Move them to another area first.`);
      }
      if (db.select({ id: goals.id }).from(goals).where(eq(goals.areaId, area.id)).limit(1).get())
        return fail(c, 409, `"${area.name}" still has goals; delete them first`);
      db.delete(areas).where(eq(areas.id, area.id)).run();
      return c.body(null, 204);
    })

    .get('/trackers', (c) => c.json(trackersInOrder()))
    .post('/trackers', validate('json', trackerInput), (c) => {
      const input = c.req.valid('json');
      if (!findArea(input.areaId)) return fail(c, 404, 'Area not found');
      if (input.minutesPerUnit != null && input.kind !== 'quantity') return fail(c, 400, NOT_QUANTITY);
      if ((input.totalUnits != null || (input.unitsBefore ?? 0) > 0) && input.kind !== 'quantity') return fail(c, 400, NOT_COURSE_KIND);
      const unitsProblem = unitsError(input.totalUnits ?? null, input.unitsBefore ?? 0);
      if (unitsProblem) return fail(c, 400, unitsProblem);
      const last = db.select({ position: max(trackers.position) }).from(trackers).get()?.position;
      const row = db
        .insert(trackers)
        .values({
          ...input, unit: input.unit ?? null, subject: input.subject ?? null, minutesPerUnit: input.minutesPerUnit ?? null,
          totalUnits: input.totalUnits ?? null, unitsBefore: input.unitsBefore ?? 0,
          position: last == null ? 0 : last + 1,
        })
        .returning()
        .get();
      return c.json(row, 201);
    })
    .put('/trackers/order', validate('json', trackerOrder), (c) => {
      const { ids } = c.req.valid('json');
      const existing = new Set(db.select({ id: trackers.id }).from(trackers).all().map((t) => t.id));
      if (ids.length !== existing.size || new Set(ids).size !== ids.length || !ids.every((id) => existing.has(id)))
        return fail(c, 400, 'Order must list every tracker exactly once');
      db.transaction((tx) => {
        ids.forEach((id, position) => tx.update(trackers).set({ position }).where(eq(trackers.id, id)).run());
      });
      return c.json(trackersInOrder());
    })
    .patch('/trackers/:id', validate('json', trackerPatch), (c) => {
      const id = paramId(c);
      const tracker = id === null ? undefined : db.select().from(trackers).where(eq(trackers.id, id)).get();
      if (!tracker) return fail(c, 404, 'Tracker not found');
      // The latest active day: the SQL form of `isActiveEntry` (shared/subjects.ts); keep the two in step.
      const checked = coursePatch(tracker, c.req.valid('json'), today(), () =>
        db.select({ last: max(entries.date) }).from(entries)
          .where(and(eq(entries.trackerId, tracker.id), or(gt(entries.value, 0), gt(entries.minutes, 0)))).get()?.last ?? null);
      if ('error' in checked) return fail(c, checked.status, checked.error);
      const patch = checked.set;
      if (patch.minutesPerUnit != null && tracker.kind !== 'quantity') return fail(c, 400, NOT_QUANTITY);
      if (patch.areaId !== undefined && patch.areaId !== tracker.areaId) {
        if (!findArea(patch.areaId)) return fail(c, 404, 'Area not found');
        // A goal scoped to this tracker belongs to its current area; moving it would split the two.
        const scoped = db.select().from(goals).where(eq(goals.scopeTrackerId, tracker.id)).all();
        if (scoped.length > 0)
          return fail(c, 409, `Goals scoped to ${tracker.name} would end up in a different area: ${scoped.map((g) => `"${g.title}"`).join(', ')}. Delete those goals first.`);
      }
      if (Object.keys(patch).length === 0) return c.json(tracker);
      return c.json(db.transaction((tx) => {
        const updated = tx.update(trackers).set(patch).where(eq(trackers.id, tracker.id)).returning().get();
        // Make course…: carry its estimated history into minutes once, so past days keep their hours.
        // Days that already have minutes (a course turned back, then converted again) keep them.
        const factor = minutesFactor(updated);
        if (tracker.totalUnits === null && updated.totalUnits !== null && factor !== null)
          tx.update(entries).set({ minutes: sql`${entries.value} * ${factor}` })
            .where(and(eq(entries.trackerId, tracker.id), isNull(entries.minutes))).run();
        return updated;
      }));
    });
}
