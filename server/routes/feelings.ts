import { and, asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { formatPath, isOnWheel, joinPath, splitPath } from '../../shared/feelings';
import { dateQuery, feelingInput } from '../../shared/schemas';
import type { FeelingLog } from '../../shared/types';
import type { Db } from '../db/client';
import { feelings } from '../db/schema';
import { fail, paramId, validate } from './http';

const toLog = (row: typeof feelings.$inferSelect): FeelingLog => ({ id: row.id, date: row.date, path: splitPath(row.path) });

export function feelingRoutes(db: Db) {
  return new Hono()
    .get('/feelings', validate('query', dateQuery), (c) => {
      const { date } = c.req.valid('query');
      return c.json(db.select().from(feelings).where(eq(feelings.date, date)).orderBy(asc(feelings.id)).all().map(toLog));
    })
    .post('/feelings', validate('json', feelingInput), (c) => {
      const { date, path } = c.req.valid('json');
      if (!isOnWheel(path)) return fail(c, 400, `Not a feeling on the wheel: ${formatPath(path)}`);
      const joined = joinPath(path);
      const existing = db.select().from(feelings).where(and(eq(feelings.date, date), eq(feelings.path, joined))).get();
      if (existing) return c.json(toLog(existing), 200);
      const row = db.insert(feelings).values({ date, path: joined }).returning().get();
      return c.json(toLog(row), 201);
    })
    .delete('/feelings/:id', (c) => {
      const id = paramId(c);
      if (id === null) return fail(c, 404, 'Feeling not found');
      const gone = db.delete(feelings).where(eq(feelings.id, id)).returning({ id: feelings.id }).get();
      return gone ? c.body(null, 204) : fail(c, 404, 'Feeling not found');
    });
}
