import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { config } from '../config.js';
import * as schema from './schema.js';

let instance = null;

// Singleton: every module shares one connection pool instead of opening its own.
export function getDb() {
  if (!instance) {
    const pool = new pg.Pool({ connectionString: config.databaseUrl });
    instance = drizzle({ client: pool, schema });
  }
  return instance;
}
