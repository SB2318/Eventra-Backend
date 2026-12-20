import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabasePool, pool } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';

describe('API Integration: Events', () => {
  const env = parseEnv(process.env);
  const app = createApp(env);
  const org1Email = `vt_ev_org1_${Date.now()}@example.com`;
  const org2Email = `vt_ev_org2_${Date.now()}@example.com`;
  let org1Token = '';
  let org2Token = '';
  let eventId = '';

  beforeAll(async () => {
    for (const [email, assign] of [
      [org1Email, (t: string) => (org1Token = t)],
      [org2Email, (t: string) => (org2Token = t)],
    ] as const) {
      await request(app)
        .post('/api/v1/auth/register/organizer')
        .send({ name: 'Org', email, password: 'Password123!' });
      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'Password123!' });
      assign(login.body.accessToken);
    }
  });

  afterAll(async () => {
    if (eventId) {
      await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
    }
    await pool.query('DELETE FROM users WHERE LOWER(email) IN (LOWER($1), LOWER($2))', [
      org1Email,
      org2Email,
    ]);
    await closeDatabasePool();
  });

  it('creates, updates, and enforces organizer ownership on events', async () => {
    const createRes = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${org1Token}`)
      .send({
        title: 'Vitest Conf',
        description: 'Testing conf',
        venue: 'Hall 1',
        startsAt: '2027-08-01T10:00:00Z',
        endsAt: '2027-08-01T14:00:00Z',
        totalCapacity: 50,
        status: 'PUBLISHED',
      });
    expect(createRes.status).toBe(201);
    eventId = createRes.body.event.id;

    const otherUpdate = await request(app)
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${org2Token}`)
      .send({ title: 'Hijacked' });
    expect(otherUpdate.status).toBe(403);

    const ownUpdate = await request(app)
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${org1Token}`)
      .send({ title: 'Vitest Conf Updated' });
    expect(ownUpdate.status).toBe(200);
    expect(ownUpdate.body.event.title).toBe('Vitest Conf Updated');
  });
});
