import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const { Pool, types } = pg;

// COUNT(*) vb. bigint değerler JS sayısı olarak gelsin (değerler küçük).
types.setTypeParser(20, (v) => Number(v));

const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

export const DEFAULT_DATABASE_URL = 'postgres://localhost/kadrom';

export function createPool(connectionString = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL) {
  return new Pool({ connectionString, max: 10 });
}

/** migrations/ altındaki .sql dosyalarını sırayla, her biri bir kez olacak şekilde uygular. */
export async function migrate(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  const { rows } = await pool.query('SELECT name FROM schema_migrations');
  const done = new Set(rows.map((r) => r.name));
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8');
    await tx(pool, async (c) => {
      await c.query(sql);
      await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
  }
}

/** fn(client) tek işlemde çalışır; hata olursa tümü geri alınır. */
export async function tx(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
