import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import * as schema from './schema';

export type Db = BetterSQLite3Database<typeof schema>;

const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url));

/** Opens (or creates) the SQLite file at `path` — ':memory:' allowed — and brings it up to the latest migration. */
export function createDb(path: string): Db {
  const sqlite = new Database(path);
  // Migrations run with foreign keys off: a column change rebuilds the table (create new, copy, drop old),
  // and the drop would fail on rows that reference it. The migrator wraps everything in one transaction,
  // where a migration's own `PRAGMA foreign_keys=OFF` is ignored, so it's switched here instead.
  sqlite.pragma('foreign_keys = OFF');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  const broken = sqlite.pragma('foreign_key_check') as unknown[];
  if (broken.length > 0) throw new Error(`Migration left ${broken.length} broken foreign keys: ${JSON.stringify(broken)}`);
  sqlite.pragma('foreign_keys = ON');
  return db;
}
