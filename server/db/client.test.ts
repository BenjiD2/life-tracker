import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createDb } from './client';
import { areas, entries, trackers } from './schema';
import { seedIfEmpty } from './seed';

describe('createDb + seedIfEmpty', () => {
  it('seeds the five areas and six trackers exactly once', () => {
    const db = createDb(':memory:');
    seedIfEmpty(db);
    expect(db.select().from(areas).all().map((a) => a.name).sort())
      .toEqual(['Fitness', 'Habits', 'Learning', 'Mood', 'Reading']);
    expect(db.select().from(trackers).all().map((t) => [t.name, t.kind, t.unit]).sort()).toEqual([
      ['CS study', 'quantity', 'minutes'], ['Chinese study', 'quantity', 'minutes'],
      ['Lifting', 'quantity', 'minutes'], ['Mood', 'rating', null],
      ['Pickleball', 'quantity', 'minutes'], ['Tennis', 'quantity', 'minutes'],
    ]);
    seedIfEmpty(db); // idempotent
    expect(db.select().from(areas).all()).toHaveLength(5);
  });

  it('enforces one entry per tracker per day', () => {
    const db = createDb(':memory:');
    seedIfEmpty(db);
    const t = db.select().from(trackers).all()[0];
    db.insert(entries).values({ trackerId: t.id, date: '2026-10-31', value: 30 }).run();
    expect(() => db.insert(entries).values({ trackerId: t.id, date: '2026-10-31', value: 40 }).run()).toThrow();
  });

  it('enforces foreign keys', () => {
    const db = createDb(':memory:');
    expect(() => db.insert(trackers).values({ areaId: 999, name: 'x', kind: 'check' }).run()).toThrow();
  });

  it('seeds trackers with distinct positions in seed order', () => {
    const db = createDb(':memory:');
    seedIfEmpty(db);
    const names = db.select().from(trackers).all().sort((a, b) => a.position - b.position).map((t) => t.name);
    expect(names).toEqual(['Tennis', 'Pickleball', 'Lifting', 'Mood', 'Chinese study', 'CS study']);
    expect(new Set(db.select().from(trackers).all().map((t) => t.position)).size).toBe(6);
  });
});

describe('position migration', () => {
  it('gives existing trackers position = id, so nothing moves on first load', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tracker-migration-'));
    try {
      // The migrations as they were before the position column: the first three.
      const old = join(dir, 'migrations');
      cpSync(fileURLToPath(new URL('./migrations', import.meta.url)), old, { recursive: true });
      const journalPath = join(old, 'meta', '_journal.json');
      const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
      journal.entries = journal.entries.slice(0, 3);
      writeFileSync(journalPath, JSON.stringify(journal));

      const file = join(dir, 'old.db');
      const sqlite = new Database(file);
      migrate(drizzle(sqlite), { migrationsFolder: old });
      sqlite.exec(`INSERT INTO areas (id, name, color) VALUES (1, 'A', '#000000');
        INSERT INTO trackers (id, area_id, name, kind) VALUES (3, 1, 'x', 'check'), (7, 1, 'y', 'check'), (12, 1, 'z', 'check');`);
      sqlite.close();

      const rows = createDb(file).select().from(trackers).all();
      expect(rows.map((t) => [t.id, t.position])).toEqual([[3, 3], [7, 7], [12, 12]]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('entries.minutes migration', () => {
  it("copies each course's estimate into its past days once; plain trackers and courses with no time rule get none", () => {
    const dir = mkdtempSync(join(tmpdir(), 'tracker-migration-'));
    try {
      // The migrations as they were before entries.minutes: 0000–0007.
      const old = join(dir, 'migrations');
      cpSync(fileURLToPath(new URL('./migrations', import.meta.url)), old, { recursive: true });
      const journalPath = join(old, 'meta', '_journal.json');
      const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
      journal.entries = journal.entries.slice(0, 8);
      writeFileSync(journalPath, JSON.stringify(journal));

      const file = join(dir, 'old.db');
      const sqlite = new Database(file);
      migrate(drizzle(sqlite), { migrationsFolder: old });
      sqlite.exec(`INSERT INTO areas (id, name, color) VALUES (1, 'A', '#000000');
        INSERT INTO trackers (id, area_id, name, kind, unit, minutes_per_unit, total_units) VALUES
          (1, 1, 'estimated course', 'quantity', 'Lesson', 45, 20),
          (2, 1, 'minute course', 'quantity', ' Mins ', NULL, 600),
          (3, 1, 'course, no time rule', 'quantity', 'Lesson', NULL, 20),
          (4, 1, 'estimated plain', 'quantity', 'Lesson', 45, NULL);
        INSERT INTO entries (tracker_id, date, value) VALUES
          (1, '2026-10-01', 2), (1, '2026-10-02', 0), (2, '2026-10-01', 25), (3, '2026-10-01', 2), (4, '2026-10-01', 2);`);
      sqlite.close();

      const rows = createDb(file).select().from(entries).all();
      expect(rows.map((e) => [e.trackerId, e.date, e.minutes])).toEqual([
        [1, '2026-10-01', 90], [1, '2026-10-02', 0], [2, '2026-10-01', 25], [3, '2026-10-01', null], [4, '2026-10-01', null],
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
