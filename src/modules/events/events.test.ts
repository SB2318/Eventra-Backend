import 'dotenv/config';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../app.js';
import { closeDatabasePool, pool } from '../../config/database.js';
import { parseEnv } from '../../config/env.js';

describe('Events module integration', () => {
  let server: http.Server;
  let baseUrl: string;
  const orgEmail = `ev_org_${Date.now()}@example.com`;
  const custEmail = `ev_cust_${Date.now()}@example.com`;
  let orgToken = '';
  let custToken = '';
  let publishedEventId = '';
  let draftEventId = '';

  before(async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      JWT_SECRET: 'events_test_jwt_secret_16_chars',
    });

    const app = createApp(env);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral port');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Register & login organizer
    await fetch(`${baseUrl}/api/v1/auth/register/organizer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Org', email: orgEmail, password: 'Password123!' }),
    });
    const orgLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: orgEmail, password: 'Password123!' }),
    });
    orgToken = ((await orgLogin.json()) as { accessToken: string }).accessToken;

    // Register & login customer
    await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Cust', email: custEmail, password: 'Password123!' }),
    });
    const custLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: custEmail, password: 'Password123!' }),
    });
    custToken = ((await custLogin.json()) as { accessToken: string }).accessToken;
  });

  after(async () => {
    await pool.query(
      'DELETE FROM events WHERE organizer_id IN (SELECT id FROM users WHERE LOWER(email) IN (LOWER($1), LOWER($2)))',
      [orgEmail, custEmail]
    );
    await pool.query('DELETE FROM users WHERE LOWER(email) IN (LOWER($1), LOWER($2))', [
      orgEmail,
      custEmail,
    ]);
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await closeDatabasePool();
  });

  it('rejects customer attempting to create an event (403)', async () => {
    const res = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${custToken}`,
      },
      body: JSON.stringify({
        title: 'Unauthorized Event',
        description: 'Should fail',
        venue: 'Hall A',
        startsAt: '2027-01-10T10:00:00Z',
        endsAt: '2027-01-10T12:00:00Z',
        totalCapacity: 50,
      }),
    });
    assert.equal(res.status, 403);
  });

  it('allows organizer to create PUBLISHED and DRAFT events with initialized capacity', async () => {
    const pubRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({
        title: 'Eventra Summit 2027',
        description: 'Annual tech conference',
        venue: 'Main Auditorium',
        startsAt: '2027-02-15T09:00:00Z',
        endsAt: '2027-02-15T17:00:00Z',
        totalCapacity: 200,
        status: 'PUBLISHED',
      }),
    });
    assert.equal(pubRes.status, 201);
    const pubBody = (await pubRes.json()) as {
      event: { id: string; totalCapacity: number; availableTickets: number; status: string };
    };
    assert.equal(pubBody.event.totalCapacity, 200);
    assert.equal(pubBody.event.availableTickets, 200);
    assert.equal(pubBody.event.status, 'PUBLISHED');
    publishedEventId = pubBody.event.id;

    const draftRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({
        title: 'Secret Draft Workshop',
        description: 'Internal',
        venue: 'Room 101',
        startsAt: '2027-03-01T10:00:00Z',
        endsAt: '2027-03-01T12:00:00Z',
        totalCapacity: 30,
      }),
    });
    assert.equal(draftRes.status, 201);
    draftEventId = ((await draftRes.json()) as { event: { id: string } }).event.id;
  });

  it('lists organizer-specific events including drafts and blocks customers', async () => {
    const custMine = await fetch(`${baseUrl}/api/v1/events/mine`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(custMine.status, 403);

    const orgMine = await fetch(`${baseUrl}/api/v1/events/mine?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${orgToken}` },
    });
    assert.equal(orgMine.status, 200);
    const body = (await orgMine.json()) as {
      items: Array<{ id: string }>;
      pagination: { total: number };
    };
    assert.equal(body.pagination.total, 2);
    assert.equal(body.items.length, 2);

    const page2Res = await fetch(`${baseUrl}/api/v1/events/mine?page=2&limit=1`, {
      headers: { Authorization: `Bearer ${orgToken}` },
    });
    assert.equal(page2Res.status, 200);
    const page2Body = (await page2Res.json()) as {
      items: Array<{ id: string }>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    };
    assert.equal(page2Body.items.length, 1);
    assert.equal(page2Body.pagination.page, 2);
    assert.equal(page2Body.pagination.totalPages, 2);

    const emptyPageRes = await fetch(`${baseUrl}/api/v1/events/mine?page=99&limit=10`, {
      headers: { Authorization: `Bearer ${orgToken}` },
    });
    assert.equal(emptyPageRes.status, 200);
    const emptyPageBody = (await emptyPageRes.json()) as { items: Array<{ id: string }> };
    assert.equal(emptyPageBody.items.length, 0);
  });

  it('supports public published listing with search, date filtering, and pagination', async () => {
    const searchRes = await fetch(
      `${baseUrl}/api/v1/events?search=Summit&fromDate=2027-02-01T00:00:00Z&toDate=2027-02-28T23:59:59Z&page=1&limit=5`
    );
    assert.equal(searchRes.status, 200);
    const body = (await searchRes.json()) as {
      items: Array<{ id: string; title: string }>;
      pagination: { page: number; limit: number; total: number };
    };
    assert.equal(body.items.some((e) => e.id === publishedEventId), true);
    assert.equal(body.items.some((e) => e.id === draftEventId), false);
    assert.equal(body.pagination.page, 1);
    assert.equal(body.pagination.limit, 5);
  });

  it('retrieves published event details publicly and hides drafts from non-owners', async () => {
    const pubRes = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`);
    assert.equal(pubRes.status, 200);

    const draftPublicRes = await fetch(`${baseUrl}/api/v1/events/${draftEventId}`);
    assert.equal(draftPublicRes.status, 404);

    const draftOwnerRes = await fetch(`${baseUrl}/api/v1/events/${draftEventId}`, {
      headers: { Authorization: `Bearer ${orgToken}` },
    });
    assert.equal(draftOwnerRes.status, 200);
  });

  it('prevents another organizer from updating or cancelling an event (403)', async () => {
    const otherOrgEmail = `ev_org2_${Date.now()}@example.com`;
    await fetch(`${baseUrl}/api/v1/auth/register/organizer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Org 2', email: otherOrgEmail, password: 'Password123!' }),
    });
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: otherOrgEmail, password: 'Password123!' }),
    });
    const otherOrgToken = ((await loginRes.json()) as { accessToken: string }).accessToken;

    try {
      const patchRes = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${otherOrgToken}`,
        },
        body: JSON.stringify({ title: 'Hijacked' }),
      });
      assert.equal(patchRes.status, 403);

      const cancelRes = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${otherOrgToken}` },
      });
      assert.equal(cancelRes.status, 403);
    } finally {
      await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [otherOrgEmail]);
    }
  });

  it('rejects invalid date ranges and capacity reductions below confirmed bookings', async () => {
    const badDateRes = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({ endsAt: '2027-02-15T08:00:00Z' }),
    });
    assert.equal(badDateRes.status, 400);

    // Simulate 50 confirmed tickets booked on publishedEventId
    await pool.query(
      'UPDATE events SET available_tickets = total_capacity - 50 WHERE id = $1',
      [publishedEventId]
    );

    const tooLowCap = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({ totalCapacity: 40 }),
    });
    assert.equal(tooLowCap.status, 409);

    const validCap = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({ totalCapacity: 100 }),
    });
    assert.equal(validCap.status, 200);
    const updated = (await validCap.json()) as {
      event: { totalCapacity: number; availableTickets: number };
    };
    assert.equal(updated.event.totalCapacity, 100);
    assert.equal(updated.event.availableTickets, 50);
  });

  it('cancels an event transactionally and blocks further modifications', async () => {
    const cancelRes = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${orgToken}` },
    });
    assert.equal(cancelRes.status, 200);
    const cancelBody = (await cancelRes.json()) as { event: { status: string } };
    assert.equal(cancelBody.event.status, 'CANCELLED');

    const updateAfterCancel = await fetch(`${baseUrl}/api/v1/events/${publishedEventId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({ title: 'Should Fail' }),
    });
    assert.equal(updateAfterCancel.status, 409);
  });
});
