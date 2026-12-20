import 'dotenv/config';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app.js';
import { parseEnv } from './config/env.js';

describe('Express app initialization', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const env = parseEnv({
      DATABASE_URL: 'postgresql://eventra_user:secret@localhost:5432/eventra_db',
      CORS_ORIGINS: 'http://localhost:3000',
    });
    const app = createApp(env);
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral port');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('serves /api/v1 root info and sets X-Request-Id', async () => {
    const res = await fetch(`${baseUrl}/api/v1`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('x-request-id'));
    const body = (await res.json()) as { name: string; version: string; status: string };
    assert.equal(body.name, 'Eventra');
    assert.equal(body.version, 'v1');
    assert.equal(body.status, 'ok');
  });

  it('preserves incoming X-Request-Id and returns 404 for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`, {
      headers: { 'X-Request-Id': 'req-123' },
    });
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('x-request-id'), 'req-123');
    const body = (await res.json()) as {
      error: { code: string; message: string; requestId: string };
    };
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.equal(body.error.requestId, 'req-123');
  });
});
