import { Pool } from 'pg';
import { parseEnv } from './env.js';

const env = parseEnv(process.env);

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 10_000,
  query_timeout: 10_000,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

// Verify that the PostgreSQL pool can acquire a connection and execute a query.

export async function checkDatabaseConnection(): Promise<boolean> {
  const result = await pool.query('SELECT 1 AS ok');
  return result.rows[0]?.ok === 1;
}

// Gracefully drains and closes all connections in the PostgreSQL pool.
export async function closeDatabasePool(): Promise<void> {
  await pool.end();
}
