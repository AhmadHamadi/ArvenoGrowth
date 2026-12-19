// One data layer for the admin portal. Driver choice, in order:
//   1. DATABASE_URL / POSTGRES_URL  -> Postgres through pg (Neon in production)
//   2. On Vercel without a URL      -> refuse (503). Function disks are not durable.
//   3. Local development            -> embedded Postgres (PGlite) in .data/pglite
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = new URL('../../db/migrations/', import.meta.url);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const LOCK_ID = 720260101;

export class DatabaseNotConfigured extends Error {
  constructor() {
    super('Database not connected yet.');
    this.code = 'DB_NOT_CONFIGURED';
  }
}

export function databaseUrl(env = process.env) {
  return env.DATABASE_URL || env.POSTGRES_URL || env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || '';
}

export function driverName(env = process.env) {
  if (databaseUrl(env)) return 'postgres';
  return env.VERCEL ? 'none' : 'pglite';
}

const rowsOf = (result) => result.rows;

async function openPostgres(url) {
  const { default: pg } = await import('pg');
  const { hostname, searchParams } = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  const pool = new pg.Pool({
    connectionString: url,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    // An sslmode in the URL is honoured by pg; without one, remote hosts still get verified TLS.
    ...(local || searchParams.has('sslmode') ? {} : { ssl: { rejectUnauthorized: true } })
  });
  pool.on('error', (error) => console.error('[admin-db] idle client error:', error.message));
  return {
    query: async (sql, params = []) => rowsOf(await pool.query(sql, params)),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const out = await fn({
          query: async (sql, params = []) => rowsOf(await client.query(sql, params)),
          exec: (sql) => client.query(sql)
        });
        await client.query('commit');
        return out;
      } catch (error) {
        await client.query('rollback').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end()
  };
}

async function openPglite() {
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.ARVENO_PGLITE_DIR || `${ROOT}.data/pglite`;
  if (!dir.startsWith('memory://')) mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  return {
    query: async (sql, params = []) => rowsOf(await lite.query(sql, params)),
    tx: (fn) => lite.transaction((t) => fn({
      query: async (sql, params = []) => rowsOf(await t.query(sql, params)),
      exec: (sql) => t.exec(sql)
    })),
    close: () => lite.close()
  };
}

async function migrate(db) {
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
  return db.tx(async (t) => {
    // The lock is held until commit, so concurrent cold starts apply each file once.
    await t.query('select pg_advisory_xact_lock($1)', [LOCK_ID]);
    await t.exec('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
    const done = new Set((await t.query('select name from schema_migrations')).map((r) => r.name));
    const applied = files.filter((f) => !done.has(f));
    for (const file of applied) {
      await t.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
      await t.query('insert into schema_migrations (name) values ($1)', [file]);
    }
    return applied;
  });
}

let opening;
export function getDb() {
  opening ??= (async () => {
    const driver = driverName();
    if (driver === 'none') throw new DatabaseNotConfigured();
    const db = driver === 'postgres' ? await openPostgres(databaseUrl()) : await openPglite();
    try {
      db.applied = await migrate(db);
    } catch (error) {
      await db.close().catch(() => {});
      throw error;
    }
    return db;
  })().catch((error) => {
    opening = undefined; // let the next request retry
    throw error;
  });
  return opening;
}

export async function closeDb() {
  const current = opening;
  opening = undefined;
  if (current) await (await current).close();
}

export const query = async (sql, params) => (await getDb()).query(sql, params);
export const one = async (sql, params) => (await query(sql, params))[0] || null;
export const tx = async (fn) => (await getDb()).tx(fn);
