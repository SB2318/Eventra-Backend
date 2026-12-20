import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { parseEnv } from '../config/env.js';
import { createBookingSchema, paginationQuerySchema, uuidParamSchema } from '../validation/common.js';
import { createErrorHandler } from './errorHandler.js';
import { validate } from './validate.js';

describe('Request validation middleware', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://eventra_user:secret@localhost:5432/eventra_db',
    });

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.requestId = 'val-req-id';
      next();
    });

    app.get('/events', validate({ query: paginationQuerySchema }), (req, res) => {
      res.status(200).json({ query: req.query });
    });

    app.post(
      '/events/:id/bookings',
      validate({ params: uuidParamSchema, body: createBookingSchema }),
      (req, res) => {
        res.status(201).json({ params: req.params, body: req.body });
      }
    );

    app.use(createErrorHandler(env));

    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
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

  it('passes valid params and body through to handler', async () => {
    const res = await fetch(`${baseUrl}/events/550e8400-e29b-41d4-a716-446655440000/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: 3 }),
    });
    assert.equal(res.status, 201);
    const data = (await res.json()) as { body: { quantity: number } };
    assert.equal(data.body.quantity, 3);
  });

  it('returns standardized 400 VALIDATION_ERROR for invalid UUID and negative quantity', async () => {
    const res = await fetch(`${baseUrl}/events/bad-uuid/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: -2 }),
    });
    assert.equal(res.status, 400);
    const data = (await res.json()) as {
      error: { code: string; requestId: string; details: Array<{ path: string; message: string }> };
    };
    assert.equal(data.error.code, 'VALIDATION_ERROR');
    assert.equal(data.error.requestId, 'val-req-id');
    assert.equal(data.error.details.length, 2);
  });

  it('rejects excessive pagination limit with 400 VALIDATION_ERROR', async () => {
    const res = await fetch(`${baseUrl}/events?limit=500`);
    assert.equal(res.status, 400);
    const data = (await res.json()) as { error: { code: string } };
    assert.equal(data.error.code, 'VALIDATION_ERROR');
  });
});
