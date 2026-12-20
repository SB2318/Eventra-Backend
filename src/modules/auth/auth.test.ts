import 'dotenv/config';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../app.js';
import { closeDatabasePool, pool } from '../../config/database.js';
import { parseEnv } from '../../config/env.js';
import { createErrorHandler } from '../../middleware/errorHandler.js';
import { authenticate, requireOwnership } from './auth.middleware.js';

describe('Auth & RBAC integration', () => {
  let server: http.Server;
  let baseUrl: string;
  const testSecret = 'test_jwt_secret_at_least_16_chars';
  const testEmail = `cust_${Date.now()}@example.com`;
  const testOrgEmail = `org_${Date.now()}@example.com`;
  let customerToken = '';
  let customerId = '';

  before(async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      JWT_SECRET: testSecret,
      JWT_EXPIRES_IN: '15m',
    });

    const app = createApp(env);

    // Mount a test-only ownership-protected route
    app.get(
      '/api/v1/auth/test-owned/:ownerId',
      authenticate(env),
      requireOwnership(async (req) =>
        typeof req.params.ownerId === 'string' ? req.params.ownerId : null
      ),
      (_req, res) => {
        res.status(200).json({ ok: true });
      }
    );

    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral port');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await pool.query('DELETE FROM users WHERE LOWER(email) IN (LOWER($1), LOWER($2))', [
      testEmail,
      testOrgEmail,
    ]);
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await closeDatabasePool();
  });

  it('rejects client-supplied role during registration', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Sneaky User',
        email: testEmail,
        password: 'Password123!',
        role: 'ORGANIZER',
      }),
    });
    assert.equal(res.status, 400);
  });

  it('registers a customer without returning password_hash', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice Customer',
        email: testEmail,
        password: 'Password123!',
      }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      user: { id: string; role: string; password_hash?: string };
    };
    assert.equal(body.user.role, 'CUSTOMER');
    assert.equal(body.user.password_hash, undefined);
    customerId = body.user.id;
  });

  it('registers an organizer via /register/organizer without returning password_hash', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/register/organizer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bob Organizer',
        email: testOrgEmail,
        password: 'Password123!',
      }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      user: { id: string; role: string; password_hash?: string };
    };
    assert.equal(body.user.role, 'ORGANIZER');
    assert.equal(body.user.password_hash, undefined);
  });

  it('rejects invalid login credentials with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'WrongPassword!' }),
    });
    assert.equal(res.status, 401);
  });

  it('logs in with valid credentials and returns JWT', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'Password123!' }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { accessToken: string; user: { role: string } };
    assert.ok(body.accessToken);
    assert.equal(body.user.role, 'CUSTOMER');
    customerToken = body.accessToken;
  });

  it('rejects missing token with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert.equal(res.status, 401);
  });

  it('rejects expired token with 401', async () => {
    const expiredToken = jwt.sign({ sub: customerId, role: 'CUSTOMER' }, testSecret, {
      algorithm: 'HS256',
      expiresIn: '-10s',
    });
    const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(res.status, 401);
  });

  it('enforces role-based authorization (403 on role violation)', async () => {
    const custOnOrg = await fetch(`${baseUrl}/api/v1/auth/organizer-only`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(custOnOrg.status, 403);

    const orgToken = jwt.sign({ sub: 'org-1', role: 'ORGANIZER' }, testSecret, {
      algorithm: 'HS256',
      expiresIn: '5m',
    });
    const orgOnCust = await fetch(`${baseUrl}/api/v1/auth/customer-only`, {
      headers: { Authorization: `Bearer ${orgToken}` },
    });
    assert.equal(orgOnCust.status, 403);
  });

  it('enforces resource ownership', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      JWT_SECRET: testSecret,
    });
    const ownedApp = express();
    ownedApp.get(
      '/owned/:ownerId',
      authenticate(env),
      requireOwnership(async (req) =>
        typeof req.params.ownerId === 'string' ? req.params.ownerId : null
      ),
      (_req, res) => res.status(200).json({ ok: true })
    );
    ownedApp.use(createErrorHandler(env));

    const ownedServer = http.createServer(ownedApp);
    await new Promise<void>((resolve) => ownedServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = ownedServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral port');
    }
    const ownedUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const ownRes = await fetch(`${ownedUrl}/owned/${customerId}`, {
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      assert.equal(ownRes.status, 200);

      const otherRes = await fetch(`${ownedUrl}/owned/00000000-0000-0000-0000-000000000000`, {
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      assert.equal(otherRes.status, 403);
    } finally {
      await new Promise<void>((resolve, reject) =>
        ownedServer.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });
});
