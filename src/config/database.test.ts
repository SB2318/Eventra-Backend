import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkDatabaseConnection, closeDatabasePool } from './database.js';

describe('PostgreSQL database connectivity', () => {
  after(async () => {
    await closeDatabasePool();
  });

  it('connects to PostgreSQL and executes a health query', async () => {
    const ok = await checkDatabaseConnection();
    assert.equal(ok, true);
  });
});
