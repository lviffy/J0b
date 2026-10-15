import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import { createDb, getPool } from './client.js';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');

async function main() {
  const pool = getPool();
  const db = createDb();

  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS vector;`);
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
  await migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle') });
  console.log('Migrations applied cleanly.');
  await pool.end();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
