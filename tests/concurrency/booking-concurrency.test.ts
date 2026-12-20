import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabasePool, pool } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';

describe('Booking Concurrency Integration (Real PostgreSQL)', () => {
  const env = parseEnv(process.env);
  const app = createApp(env);
  const orgEmail = `vt_bk_org_${Date.now()}@example.com`;
  const custEmail = `vt_bk_cust_${Date.now()}@example.com`;
  let orgToken = '';
  let custToken = '';
  let eventId = '';

  beforeAll(async () => {
    await request(app)
      .post('/api/v1/auth/register/organizer')
      .send({ name: 'Org', email: orgEmail, password: 'Password123!' });
    orgToken = (
      await request(app).post('/api/v1/auth/login').send({ email: orgEmail, password: 'Password123!' })
    ).body.accessToken;

    await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Cust', email: custEmail, password: 'Password123!' });
    custToken = (
      await request(app).post('/api/v1/auth/login').send({ email: custEmail, password: 'Password123!' })
    ).body.accessToken;

    const evRes = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${orgToken}`)
      .send({
        title: 'Concurrency Event',
        description: 'Limited',
        venue: 'Room 1',
        startsAt: '2027-09-01T10:00:00Z',
        endsAt: '2027-09-01T12:00:00Z',
        totalCapacity: 5,
        status: 'PUBLISHED',
      });
    eventId = evRes.body.event.id;
  });

  afterAll(async () => {
    if (eventId) {
      await pool.query('DELETE FROM bookings WHERE event_id = $1', [eventId]);
      await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
    }
    await pool.query('DELETE FROM users WHERE LOWER(email) IN (LOWER($1), LOWER($2))', [
      orgEmail,
      custEmail,
    ]);
    await closeDatabasePool();
  });

  it('prevents overselling under 15 simultaneous requests, enforces idempotency, and handles duplicate cancellation', async () => {
    // 1. Concurrent booking attempts (capacity = 5, 15 simultaneous requests)
    const responses = await Promise.all(
      Array.from({ length: 15 }, () =>
        request(app)
          .post(`/api/v1/events/${eventId}/bookings`)
          .set('Authorization', `Bearer ${custToken}`)
          .send({ quantity: 1 })
      )
    );
    const successes = responses.filter((r) => r.status === 201);
    const soldOut = responses.filter((r) => r.status === 409);
    expect(successes.length).toBe(5);
    expect(soldOut.length).toBe(10);

    // 2. Duplicate cancellation on one confirmed booking
    const bookingId = successes[0]!.body.booking.id;
    const cancelResults = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post(`/api/v1/bookings/${bookingId}/cancel`)
          .set('Authorization', `Bearer ${custToken}`)
      )
    );
    expect(cancelResults.filter((r) => r.status === 200).length).toBe(1);
    expect(cancelResults.filter((r) => r.status === 409).length).toBe(3);

    // 3. Duplicate idempotency key on remaining 1 ticket
    const idemKey = `vt-idem-${Date.now()}`;
    const r1 = await request(app)
      .post(`/api/v1/events/${eventId}/bookings`)
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ quantity: 1 });
    const r2 = await request(app)
      .post(`/api/v1/events/${eventId}/bookings`)
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ quantity: 1 });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r1.body.booking.id).toBe(r2.body.booking.id);
  });
});
