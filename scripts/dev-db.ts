// Starts a local PostgreSQL (no Docker) on port 54330 and keeps it running. Data is kept in .pgdata/.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'fs';
import path from 'path';

async function main() {
  const dir = path.resolve(__dirname, '..', '.pgdata');
  const fresh = !existsSync(path.join(dir, 'PG_VERSION'));
  const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'evaahan', password: 'evaahan', port: 54330, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  if (fresh) await pg.initialise();
  await pg.start();
  try { await pg.createDatabase('evaahan'); } catch { /* already exists */ }
  console.log('PostgreSQL ready: postgres://evaahan:evaahan@localhost:54330/evaahan  (Ctrl+C to stop)');
  const stop = async () => { await pg.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  setInterval(() => {}, 1 << 30);
}
main().catch((e) => { console.error(e); process.exit(1); });
