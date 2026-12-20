import 'dotenv/config';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../app.js';
import { closeDatabasePool, pool } from '../../config/database.js';
import { parseEnv } from '../../config/env.js';

describe('Bookings module integration', () => {
  let server: http.Server;
  let baseUrl: string;
  const orgEmail = `bk_org_${Date.now()}@example.com`;
  const cust1Email = `bk_cust1_${Date.now()}@example.com`;
  const cust2Email = `bk_cust2_${Date.now()}@example.com`;
  let orgToken = '';
  let cust1Token = '';
  let cust2Token = '';
  let publishedEventId = '';
  let draftEventId = '';
  let bookingId = '';

  before(async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      JWT_SECRET: 'bookings_test_jwt_secret_16_chars',
    });

    const app = createApp(env);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral port');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Organizer
    await fetch(`${baseUrl}/api/v1/auth/register/organizer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Org', email: orgEmail, password: 'Password123!' }),
    });
    orgToken = (
      (await (
        await fetch(`${baseUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: orgEmail, password: 'Password123!' }),
        })
      ).json()) as { accessToken: string }
    ).accessToken;

    // Customer 1 & 2
    for (const [email, assign] of [
      [cust1Email, (t: string) => (cust1Token = t)],
      [cust2Email, (t: string) => (cust2Token = t)],
    ] as const) {
      await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Cust', email, password: 'Password123!' }),
      });
      const loginData = (await (
        await fetch(`${baseUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: 'Password123!' }),
        })
      ).json()) as { accessToken: string };
      assign(loginData.accessToken);
    }

    // Create published & draft events
    const pubRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${orgToken}` },
      body: JSON.stringify({
        title: 'Booking Test Concert',
        description: 'Live music',
        venue: 'Arena',
        startsAt: '2027-04-01T18:00:00Z',
        endsAt: '2027-04-01T21:00:00Z',
        totalCapacity: 10,
        status: 'PUBLISHED',
      }),
    });
    publishedEventId = ((await pubRes.json()) as { event: { id: string } }).event.id;

    const draftRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${orgToken}` },
      body: JSON.stringify({
        title: 'Draft Event',
        description: 'Not published',
        venue: 'Arena',
        startsAt: '2027-04-02T18:00:00Z',
        endsAt: '2027-04-02T21:00:00Z',
        totalCapacity: 10,
        status: 'DRAFT',
      }),
    });
    draftEventId = ((await draftRes.json()) as { event: { id: string } }).event.id;
  });

  after(async () => {
    await pool.query(
      'DELETE FROM bookings WHERE event_id IN ($1, $2)',
      [publishedEventId, draftEventId]
    );
    await pool.query('DELETE FROM events WHERE id IN ($1, $2)', [publishedEventId, draftEventId]);
    await pool.query(
      'DELETE FROM users WHERE LOWER(email) IN (LOWER($1), LOWER($2), LOWER($3))',
      [orgEmail, cust1Email, cust2Email]
    );
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await closeDatabasePool();
  });

  it('rejects organizer attempting to book tickets (403)', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${orgToken}` },
      body: JSON.stringify({ quantity: 2 }),
    });
    assert.equal(res.status, 403);
  });

  it('rejects invalid event ID and non-positive quantity (400)', async () => {
    const badUuid = await fetch(`${baseUrl}/api/v1/events/not-a-uuid/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({ quantity: 1 }),
    });
    assert.equal(badUuid.status, 400);

    const badQty = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({ quantity: 0 }),
    });
    assert.equal(badQty.status, 400);
  });

  it('rejects booking on a DRAFT event (409)', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events/${draftEventId}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({ quantity: 1 }),
    });
    assert.equal(res.status, 409);
  });

  it('creates booking transactionally and decrements available_tickets', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({ quantity: 3 }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      booking: { id: string; quantity: number; status: string };
    };
    assert.equal(body.booking.quantity, 3);
    assert.equal(body.booking.status, 'CONFIRMED');
    bookingId = body.booking.id;

    const eventRes = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`);
    const eventBody = (await eventRes.json()) as { event: { availableTickets: number } };
    assert.equal(eventBody.event.availableTickets, 7);
  });

  it('retrieves customer bookings and enforces booking ownership', async () => {
    const listRes = await fetch(`${baseUrl}/api/v1/bookings`, {
      headers: { Authorization: `Bearer ${cust1Token}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as { items: Array<{ id: string }> };
    assert.equal(listBody.items.some((b) => b.id === bookingId), true);

    const ownRes = await fetch(`${baseUrl}/api/v1/bookings/${bookingId}`, {
      headers: { Authorization: `Bearer ${cust1Token}` },
    });
    assert.equal(ownRes.status, 200);

    const otherRes = await fetch(`${baseUrl}/api/v1/bookings/${bookingId}`, {
      headers: { Authorization: `Bearer ${cust2Token}` },
    });
    assert.equal(otherRes.status, 403);
  });

  it('prevents overselling under high concurrency with atomic conditional UPDATE', async () => {
    const flashRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${orgToken}` },
      body: JSON.stringify({
        title: 'Flash Sale Event',
        description: 'Limited seats',
        venue: 'Small Room',
        startsAt: '2027-05-01T18:00:00Z',
        endsAt: '2027-05-01T20:00:00Z',
        totalCapacity: 5,
        status: 'PUBLISHED',
      }),
    });
    const flashEventId = ((await flashRes.json()) as { event: { id: string } }).event.id;

    try {
      const requests = Array.from({ length: 20 }, () =>
        fetch(`${baseUrl}/api/v1/events/${flashEventId}/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust1Token}` },
          body: JSON.stringify({ quantity: 1 }),
        })
      );

      const responses = await Promise.all(requests);
      const statuses = responses.map((r) => r.status);
      const successes = statuses.filter((s) => s === 201).length;
      const conflicts = statuses.filter((s) => s === 409).length;

      assert.equal(successes, 5);
      assert.equal(conflicts, 15);

      const evRes = await fetch(`${baseUrl}/api/v1/events/${flashEventId}`);
      const evBody = (await evRes.json()) as { event: { availableTickets: number; totalCapacity: number } };
      assert.equal(evBody.event.availableTickets, 0);

      const sumRes = await pool.query<{ total_qty: string; count: string }>(
        `SELECT COALESCE(SUM(quantity), 0)::text AS total_qty, COUNT(*)::text AS count
         FROM bookings
         WHERE event_id = $1 AND status = 'CONFIRMED'`,
        [flashEventId]
      );
      assert.equal(Number(sumRes.rows[0]?.count), 5);
      assert.equal(Number(sumRes.rows[0]?.total_qty), evBody.event.totalCapacity - evBody.event.availableTickets);
    } finally {
      await pool.query('DELETE FROM bookings WHERE event_id = $1', [flashEventId]);
      await pool.query('DELETE FROM events WHERE id = $1', [flashEventId]);
    }
  });

  it('enforces persistent idempotency for retries, payload mismatches, and concurrent duplicates', async () => {
    const key = `idem-${Date.now()}`;

    // 1. Concurrent identical requests with the same Idempotency-Key
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/v1/events/${publishedEventId}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cust1Token}`,
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ quantity: 2 }),
      }),
      fetch(`${baseUrl}/api/v1/events/${publishedEventId}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cust1Token}`,
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ quantity: 2 }),
      }),
    ]);

    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    const b1 = ((await r1.json()) as { booking: { id: string } }).booking;
    const b2 = ((await r2.json()) as { booking: { id: string } }).booking;
    assert.equal(b1.id, b2.id);

    // 2. Sequential retry with same key & payload returns same booking without extra deduction
    const r3 = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1Token}`,
        'Idempotency-Key': key,
      },
      body: JSON.stringify({ quantity: 2 }),
    });
    assert.equal(r3.status, 201);
    const b3 = ((await r3.json()) as { booking: { id: string } }).booking;
    assert.equal(b3.id, b1.id);

    // 3. Reusing the same key with a different payload returns 409 CONFLICT
    const mismatch = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1Token}`,
        'Idempotency-Key': key,
      },
      body: JSON.stringify({ quantity: 4 }),
    });
    assert.equal(mismatch.status, 409);
  });

  it('cancels a booking once under concurrency and reconciles inventory', async () => {
    // Another customer cannot cancel cust1's booking
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/bookings/${bookingId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust2Token}` },
    });
    assert.equal(forbiddenRes.status, 403);

    const beforeEv = (await (await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`)).json()) as {
      event: { availableTickets: number };
    };

    // Fire 5 concurrent cancellation requests for the same booking (quantity 3)
    const cancelResponses = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/v1/bookings/${bookingId}/cancel`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${cust1Token}` },
        })
      )
    );
    const statuses = cancelResponses.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 200).length, 1);
    assert.equal(statuses.filter((s) => s === 409).length, 4);

    // Inventory should be restored exactly once (+3)
    const afterEv = (await (await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`)).json()) as {
      event: { availableTickets: number };
    };
    assert.equal(afterEv.event.availableTickets, beforeEv.event.availableTickets + 3);
  });
});
