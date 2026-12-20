import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabasePool, pool } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';

describe('Authentication & Authorization (Supertest)', () => {
  const env = parseEnv(process.env);
  const app = createApp(env);
  const custEmail = `vt_cust_${Date.now()}@example.com`;
  const orgEmail = `vt_org_${Date.now()}@example.com`;
  let custToken = '';
  let orgToken = '';

  afterAll(async () => {
    await pool.query('DELETE FROM users WHERE LOWER(email) IN (LOWER($1), LOWER($2))', [
      custEmail,
      orgEmail,
    ]);
    await closeDatabasePool();
  });

  it('registers a customer and rejects client-supplied role', async () => {
    const bad = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Bad', email: custEmail, password: 'Password123!', role: 'ORGANIZER' });
    expect(bad.status).toBe(400);

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Customer', email: custEmail, password: 'Password123!' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('CUSTOMER');
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it('logs in with valid credentials and rejects invalid credentials', async () => {
    const bad = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: custEmail, password: 'WrongPassword!' });
    expect(bad.status).toBe(401);

    const ok = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: custEmail, password: 'Password123!' });
    expect(ok.status).toBe(200);
    expect(ok.body.accessToken).toBeTruthy();
    custToken = ok.body.accessToken;
  });

  it('enforces role-based access control for organizer vs customer', async () => {
    await request(app)
      .post('/api/v1/auth/register/organizer')
      .send({ name: 'Organizer', email: orgEmail, password: 'Password123!' });
    const orgLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: orgEmail, password: 'Password123!' });
    orgToken = orgLogin.body.accessToken;

    const custOnOrg = await request(app)
      .get('/api/v1/auth/organizer-only')
      .set('Authorization', `Bearer ${custToken}`);
    expect(custOnOrg.status).toBe(403);

    const orgOnCust = await request(app)
      .get('/api/v1/auth/customer-only')
      .set('Authorization', `Bearer ${orgToken}`);
    expect(orgOnCust.status).toBe(403);
  });
});
