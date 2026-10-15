import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

const DEFAULT_DB_URL =
  'postgresql://placementos:placementos_dev_password@127.0.0.1:5435/placementos';

const globalForDb = globalThis as unknown as {
  __placementosPool?: Pool;
};

export function getPool(connectionString?: string): Pool {
  if (connectionString) {
    return new Pool({ connectionString });
  }
  if (!globalForDb.__placementosPool) {
    globalForDb.__placementosPool = new Pool({
      connectionString: process.env.DATABASE_URL ?? DEFAULT_DB_URL,
      max: 15,
    });
  }
  return globalForDb.__placementosPool;
}

export function createDb(connectionString?: string) {
  return drizzle(getPool(connectionString), { schema });
}

export const db = createDb();
export type Database = ReturnType<typeof createDb>;
export * from './schema.js';
