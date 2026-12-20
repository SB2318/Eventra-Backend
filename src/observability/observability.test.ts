import 'dotenv/config';
import http from 'node:http';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { pool } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import { metrics } from './metrics.js';

async function withServer(
  checkDb: () => Promise<boolean>,
  checkRedis: () => Promise<boolean>,
  fn: (baseUrl: string) => Promise<void>
) {
  const env = parseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.DATABASE_URL,
  });
  const app = createApp(env, { checkDb, checkRedis });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind port');
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

describe('Observability & Health Checks', () => {
  it('returns 200 on /health/live and /health/ready when dependencies are healthy', async () => {
    await withServer(
      async () => true,
      async () => true,
      async (baseUrl) => {
        const live = await fetch(`${baseUrl}/health/live`);
        assert.equal(live.status, 200);
        assert.deepEqual(await live.json(), { status: 'ok' });

        const ready = await fetch(`${baseUrl}/health/ready`);
        assert.equal(ready.status, 200);
        assert.deepEqual(await ready.json(), { status: 'ready' });
      }
    );
  });

  it('returns 503 on /health/ready without exposing details when PostgreSQL is unhealthy', async () => {
    await withServer(
      async () => false,
      async () => true,
      async (baseUrl) => {
        const ready = await fetch(`${baseUrl}/health/ready`);
        assert.equal(ready.status, 503);
        assert.deepEqual(await ready.json(), { status: 'unavailable' });
      }
    );
  });

  it('returns 503 on /health/ready without exposing details when Redis is unhealthy', async () => {
    await withServer(
      async () => true,
      async () => {
        throw new Error('ECONNREFUSED 127.0.0.1:6379');
      },
      async (baseUrl) => {
        const ready = await fetch(`${baseUrl}/health/ready`);
        assert.equal(ready.status, 503);
        assert.deepEqual(await ready.json(), { status: 'unavailable' });
      }
    );
  });

  it('records pool stats and queue metrics', async () => {
    const poolStats = metrics.getDatabasePoolStats(pool);
    assert.equal(typeof poolStats.totalCount, 'number');
    assert.equal(typeof poolStats.idleCount, 'number');
    assert.equal(typeof poolStats.waitingCount, 'number');

    const queueStats = await metrics.getQueueMetrics({
      'booking-confirmation': {
        getJobCounts: async () => ({ waiting: 3, failed: 1 }),
      },
    });
    assert.deepEqual(queueStats['booking-confirmation'], { waiting: 3, failed: 1 });
  });
});
