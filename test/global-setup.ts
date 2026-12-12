// Runs one throwaway PostgreSQL for the whole test run.
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync } from 'fs';
import os from 'os';
import path from 'path';

export default async function setup() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'evaahan-pg-'));
  const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'test', password: 'test', port: 54329, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('evaahan_test');
  (globalThis as any).__PG__ = pg;
  process.env.TEST_DATABASE_URL = 'postgres://test:test@localhost:54329/evaahan_test';
}
