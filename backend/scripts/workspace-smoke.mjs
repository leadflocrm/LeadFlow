// Run from backend after installing @electric-sql/pglite as a temporary test dependency.
// No network configuration is used. The database exists only in this process.
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
try {
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (
      id UUID PRIMARY KEY, email text, raw_app_meta_data jsonb DEFAULT '{}',
      raw_user_meta_data jsonb DEFAULT '{}'
    );
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    CREATE PUBLICATION supabase_realtime;
  `);
  for (const file of ['../supabase/setup_all.sql', '../tests/workspace-smoke.sql']) {
    await db.exec(await readFile(new URL(file, import.meta.url), 'utf8'));
  }
  console.log('Workspace and campaign checks passed.');
} finally {
  await db.close();
}
