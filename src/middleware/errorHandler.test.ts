import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { z } from 'zod';
import { parseEnv } from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { createErrorHandler } from './errorHandler.js';

describe('Centralized error handling middleware', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const prodEnv = parseEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://eventra_user:secret@localhost:5432/eventra_db',
    });

    const app = express();
    app.use((req, _res, next) => {
      req.requestId = req.header('x-request-id') || 'test-req-id';
      next();
    });

    app.get('/app-error', (_req, _res, next) => {
      next(new AppError(403, 'FORBIDDEN', 'Access denied'));
    });

    app.get('/zod-error', (_req, _res, next) => {
      const schema = z.object({ quantity: z.number().int().positive() });
      const parsed = schema.safeParse({ quantity: -1 });
      if (!parsed.success) {
        return next(parsed.error);
      }
    });

    app.get('/pg-unique', (_req, _res, next) => {
      next({ code: '23505', constraint: 'users_email_lower_idx' });
    });

    app.get('/pg-fk', (_req, _res, next) => {
      next({ code: '23503', constraint: 'events_organizer_id_fkey' });
    });

    app.get('/pg-check', (_req, _res, next) => {
      next({ code: '23514', constraint: 'bookings_quantity_check' });
    });

    app.get('/unexpected', (_req, _res, next) => {
      next(new Error('Database connection crashed'));
    });

    app.use(createErrorHandler(prodEnv));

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

  it('handles AppError with consistent contract and requestId', async () => {
    const res = await fetch(`${baseUrl}/app-error`, { headers: { 'X-Request-Id': 'req-app' } });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: { code: string; message: string; requestId: string } };
    assert.equal(body.error.code, 'FORBIDDEN');
    assert.equal(body.error.message, 'Access denied');
    assert.equal(body.error.requestId, 'req-app');
  });

  it('handles ZodError as 400 VALIDATION_ERROR with field details', async () => {
    const res = await fetch(`${baseUrl}/zod-error`);
    assert.equal(res.status, 400);
    const body = (await res.json()) as {
      error: { code: string; details: Array<{ path: string; message: string }>; requestId: string };
    };
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(body.error.details[0]?.path, 'quantity');
    assert.equal(body.error.requestId, 'test-req-id');
  });

  it('handles PostgreSQL unique violation (23505) as 409 CONFLICT', async () => {
    const res = await fetch(`${baseUrl}/pg-unique`);
    assert.equal(res.status, 409);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'CONFLICT');
  });

  it('handles PostgreSQL foreign-key violation (23503) as 400 BAD_REQUEST', async () => {
    const res = await fetch(`${baseUrl}/pg-fk`);
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'BAD_REQUEST');
  });

  it('handles PostgreSQL check violation (23514) as 400 VALIDATION_ERROR', async () => {
    const res = await fetch(`${baseUrl}/pg-check`);
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  it('handles unexpected errors as 500 INTERNAL_ERROR without stack in production', async () => {
    const res = await fetch(`${baseUrl}/unexpected`);
    assert.equal(res.status, 500);
    const body = (await res.json()) as { error: { code: string; message: string; stack?: string } };
    assert.equal(body.error.code, 'INTERNAL_ERROR');
    assert.equal(body.error.message, 'Internal server error');
    assert.equal(body.error.stack, undefined);
  });
});
