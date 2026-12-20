import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { parseEnv } from '../config/env.js';
import { createErrorHandler } from './errorHandler.js';
import { createRateLimiter } from './rateLimit.js';

describe('Rate limiting middleware', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://eventra_user:secret@localhost:5432/eventra_db',
    });

    const app = express();
    app.use((req, _res, next) => {
      req.requestId = 'rl-req-id';
      next();
    });

    app.post(
      '/login',
      createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: `test-login-${Date.now()}` }),
      (_req, res) => res.status(200).json({ ok: true })
    );

    app.use(createErrorHandler(env));

    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind port');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  it('allows requests within limit and blocks excess requests with 429', async () => {
    const r1 = await fetch(`${baseUrl}/login`, { method: 'POST' });
    const r2 = await fetch(`${baseUrl}/login`, { method: 'POST' });
    const r3 = await fetch(`${baseUrl}/login`, { method: 'POST' });

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    assert.ok(r3.headers.get('retry-after'));
  });
});
