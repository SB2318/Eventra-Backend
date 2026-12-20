import { afterAll, describe, expect, it } from 'vitest';
import { checkDatabaseConnection, closeDatabasePool, pool } from '../../src/config/database.js';

describe('Database Integration: PostgreSQL', () => {
  afterAll(async () => {
    await closeDatabasePool();
  });

  it('connects to PostgreSQL and verifies schema tables exist', async () => {
    expect(await checkDatabaseConnection()).toBe(true);
    const tablesRes = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN ('users', 'events', 'bookings', 'idempotency_keys', 'outbox_events', 'notification_deliveries')`
    );
    expect(tablesRes.rowCount).toBe(6);
  });
});
