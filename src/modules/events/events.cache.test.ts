import 'dotenv/config';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../app.js';
import { closeDatabasePool, pool } from '../../config/database.js';
import { parseEnv } from '../../config/env.js';
import { EventCache } from './events.cache.js';

describe('Events Redis cache-aside integration', () => {
  let server: http.Server;
  let baseUrl: string;
  const orgEmail = `cache_org_${Date.now()}@example.com`;
  let orgToken = '';
  let eventId = '';

  const store = new Map<string, string>();
  let listHits = 0;
  let listMisses = 0;
  let detailHits = 0;
  let detailMisses = 0;

  const mockCache: EventCache = {
    async getPublishedList(query) {
      const val = store.get(`list:${query.page}:${query.limit}:${query.search ?? ''}`);
      if (val) {
        listHits += 1;
        return JSON.parse(val);
      }
      listMisses += 1;
      return null;
    },
    async setPublishedList(query, data) {
      store.set(`list:${query.page}:${query.limit}:${query.search ?? ''}`, JSON.stringify(data));
    },
    async getEventDetail(id) {
      const val = store.get(`detail:${id}`);
      if (val) {
        detailHits += 1;
        return JSON.parse(val);
      }
      detailMisses += 1;
      return null;
    },
    async setEventDetail(event) {
      store.set(`detail:${event.id}`, JSON.stringify(event));
    },
    async invalidateEvent(id) {
      store.delete(`detail:${id}`);
      for (const key of store.keys()) {
        if (key.startsWith('list:')) store.delete(key);
      }
    },
  };

  before(async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      JWT_SECRET: 'cache_test_jwt_secret_16_chars',
    });

    const app = createApp(env, { eventCache: mockCache });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind port');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    await fetch(`${baseUrl}/api/v1/auth/register/organizer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Org', email: orgEmail, password: 'Password123!' }),
    });
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: orgEmail, password: 'Password123!' }),
    });
    orgToken = ((await loginRes.json()) as { accessToken: string }).accessToken;

    const evRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${orgToken}` },
      body: JSON.stringify({
        title: 'Cached Event',
        description: 'Desc',
        venue: 'Hall C',
        startsAt: '2027-07-01T10:00:00Z',
        endsAt: '2027-07-01T12:00:00Z',
        totalCapacity: 50,
        status: 'PUBLISHED',
      }),
    });
    eventId = ((await evRes.json()) as { event: { id: string } }).event.id;
  });

  after(async () => {
    await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
    await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [orgEmail]);
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
    await closeDatabasePool();
  });

  it('records cache miss then hit, and invalidates on event update and cancellation', async () => {
    // 1. Public list: miss -> hit
    await fetch(`${baseUrl}/api/v1/events?page=1&limit=10`);
    await fetch(`${baseUrl}/api/v1/events?page=1&limit=10`);
    assert.equal(listMisses, 1);
    assert.equal(listHits, 1);

    // 2. Event detail: miss -> hit
    await fetch(`${baseUrl}/api/v1/events/${eventId}`);
    await fetch(`${baseUrl}/api/v1/events/${eventId}`);
    assert.equal(detailMisses, 1);
    assert.equal(detailHits, 1);

    // 3. Update invalidates cache
    const patchRes = await fetch(`${baseUrl}/api/v1/events/${eventId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${orgToken}` },
      body: JSON.stringify({ title: 'Updated Cached Event' }),
    });
    assert.equal(patchRes.status, 200);

    const afterUpdate = (await (await fetch(`${baseUrl}/api/v1/events/${eventId}`)).json()) as {
      event: { title: string };
    };
    assert.equal(afterUpdate.event.title, 'Updated Cached Event');
    assert.equal(detailMisses, 2);

    // 4. Cancel invalidates cache
    const cancelRes = await fetch(`${baseUrl}/api/v1/events/${eventId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${orgToken}` },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(store.has(`detail:${eventId}`), false);
  });
});
