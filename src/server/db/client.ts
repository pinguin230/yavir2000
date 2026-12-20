import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import * as schema from './schema.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DrizzleDb = PgDatabase<any, typeof schema>;

export interface AppDatabase {
  db: DrizzleDb;
  dialect: 'pg' | 'pglite';
  close: () => Promise<void>;
}

const INIT_SQL = `
CREATE TABLE IF NOT EXISTS authorized_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_points (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  region TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  assigned_to_email TEXT,
  assigned_to_name TEXT,
  created_by_email TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE service_points ADD COLUMN IF NOT EXISTS assigned_to_email TEXT;
ALTER TABLE service_points ADD COLUMN IF NOT EXISTS assigned_to_name TEXT;

CREATE INDEX IF NOT EXISTS idx_service_points_region ON service_points (region);
CREATE INDEX IF NOT EXISTS idx_service_points_assigned ON service_points (assigned_to_email);

CREATE TABLE IF NOT EXISTS service_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  point_id UUID NOT NULL REFERENCES service_points(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  service_month TEXT NOT NULL,
  scheduled_date TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'completed')),
  performed_by_email TEXT,
  performed_by_name TEXT,
  completed_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_by_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_events_point_id ON service_events (point_id);
CREATE INDEX IF NOT EXISTS idx_service_events_month ON service_events (service_month);

CREATE TABLE IF NOT EXISTS point_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  point_id UUID NOT NULL REFERENCES service_points(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  author_email TEXT NOT NULL,
  author_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_point_comments_point_id ON point_comments (point_id);

DO $$
BEGIN
  IF to_regclass('event_statuses') IS NULL THEN
    CREATE TABLE event_statuses (id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    INSERT INTO event_statuses (name) VALUES ('Чекає запчастини'), ('Перенесено');
  END IF;
END $$;

ALTER TABLE service_events ADD COLUMN IF NOT EXISTS custom_status_id INTEGER
  REFERENCES event_statuses(id) ON DELETE SET NULL;

-- Several assignees per point. The old single columns are copied once and left untouched.
DO $$
BEGIN
  IF to_regclass('point_assignees') IS NULL THEN
    CREATE TABLE point_assignees (
      point_id UUID NOT NULL REFERENCES service_points(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (point_id, email)
    );
    INSERT INTO point_assignees (point_id, email, name)
      SELECT id, lower(assigned_to_email), COALESCE(NULLIF(assigned_to_name, ''), assigned_to_email)
      FROM service_points WHERE COALESCE(assigned_to_email, '') <> '';
  END IF;
END $$;

-- Lviv districts: the six official ones plus any the admin adds.
DO $$
BEGIN
  IF to_regclass('districts') IS NULL THEN
    CREATE TABLE districts (id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    INSERT INTO districts (name) VALUES
      ('Галицький'), ('Залізничний'), ('Личаківський'), ('Сихівський'), ('Франківський'), ('Шевченківський');
  END IF;
END $$;

-- The seven oblast districts; official ones cannot be removed, so this is safe to repeat.
INSERT INTO districts (name) VALUES
  ('Дрогобицький'), ('Золочівський'), ('Львівський'), ('Самбірський'), ('Стрийський'), ('Шептицький'), ('Яворівський')
  ON CONFLICT (name) DO NOTHING;

-- NULL means "the district the coordinates fall into".
ALTER TABLE service_points ADD COLUMN IF NOT EXISTS district_id INTEGER
  REFERENCES districts(id) ON DELETE SET NULL;
`;

export async function runMigrations(execRaw: (query: string) => Promise<unknown>): Promise<void> {
  await execRaw(INIT_SQL);
}

export async function createDatabase(connectionString?: string): Promise<AppDatabase> {
  const url = connectionString ?? process.env.DATABASE_URL ?? 'pglite://./data/postgres';

  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    const pool = new pg.Pool({ connectionString: url });
    const db = drizzlePg(pool, { schema }) as unknown as DrizzleDb;
    await runMigrations(async (q) => {
      await pool.query(q);
    });
    // quick connectivity probe
    await db.execute(sql`SELECT 1`);
    return {
      db,
      dialect: 'pg',
      close: async () => {
        await pool.end();
      },
    };
  }

  // Embedded PostgreSQL (memory:// for tests, or pglite://<dir> for persistent local DB)
  let pgliteClient: PGlite;
  if (url === 'memory://') {
    pgliteClient = new PGlite();
  } else {
    const rawDir = url.startsWith('pglite://') ? url.slice('pglite://'.length) : url;
    const resolvedDir = path.resolve(process.cwd(), rawDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    pgliteClient = new PGlite(resolvedDir);
  }

  await pgliteClient.waitReady;
  await runMigrations(async (q) => {
    await pgliteClient.exec(q);
  });

  const db = drizzlePglite(pgliteClient, { schema }) as unknown as DrizzleDb;
  return {
    db,
    dialect: 'pglite',
    close: async () => {
      await pgliteClient.close();
    },
  };
}
