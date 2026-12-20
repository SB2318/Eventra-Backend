import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { closeDatabasePool, pool } from '../config/database.js';
import { dispatchPendingOutboxEvents, OutboxQueuePublisher } from './outbox.dispatcher.js';

describe('Transactional outbox dispatcher', () => {
  const insertedIds: string[] = [];

  after(async () => {
    if (insertedIds.length > 0) {
      await pool.query('DELETE FROM outbox_events WHERE id = ANY($1::uuid[])', [insertedIds]);
    }
    await closeDatabasePool();
  });

  it('dispatches pending events idempotently and marks them DISPATCHED', async () => {
    const res = await pool.query<{ id: string }>(
      `INSERT INTO outbox_events (event_type, payload)
       VALUES ('BOOKING_CONFIRMED', $1)
       RETURNING id`,
      [JSON.stringify({ bookingId: 'b-1', customerId: 'c-1', eventId: 'e-1', quantity: 2 })]
    );
    const outboxId = res.rows[0]!.id;
    insertedIds.push(outboxId);

    const publishedJobs: Array<{ jobId: string }> = [];
    const mockQueues: OutboxQueuePublisher = {
      bookingConfirmation: {
        add: async (_name, _data, opts) => {
          publishedJobs.push(opts);
        },
      },
      eventNotification: {
        add: async () => {},
      },
    };

    const result = await dispatchPendingOutboxEvents(mockQueues, 100);
    assert.ok(result.dispatched >= 1);
    assert.equal(publishedJobs.some((j) => j.jobId === `outbox-${outboxId}`), true);

    const rowRes = await pool.query<{ status: string; dispatched_at: Date | null }>(
      'SELECT status, dispatched_at FROM outbox_events WHERE id = $1',
      [outboxId]
    );
    assert.equal(rowRes.rows[0]?.status, 'DISPATCHED');
    assert.ok(rowRes.rows[0]?.dispatched_at);
  });

  it('keeps event PENDING with retry metadata when Redis/queue publication fails', async () => {
    const res = await pool.query<{ id: string }>(
      `INSERT INTO outbox_events (event_type, payload)
       VALUES ('EVENT_UPDATED', $1)
       RETURNING id`,
      [JSON.stringify({ eventId: 'e-2', type: 'EVENT_UPDATED' })]
    );
    const outboxId = res.rows[0]!.id;
    insertedIds.push(outboxId);

    const failingQueues: OutboxQueuePublisher = {
      bookingConfirmation: {
        add: async () => {
          throw new Error('Redis connection refused');
        },
      },
      eventNotification: {
        add: async () => {
          throw new Error('Redis connection refused');
        },
      },
    };

    const result = await dispatchPendingOutboxEvents(failingQueues, 10);
    assert.ok(result.failed >= 1);

    const rowRes = await pool.query<{
      status: string;
      attempts: number;
      last_error: string | null;
      dispatched_at: Date | null;
    }>('SELECT status, attempts, last_error, dispatched_at FROM outbox_events WHERE id = $1', [
      outboxId,
    ]);
    assert.equal(rowRes.rows[0]?.status, 'PENDING');
    assert.equal(rowRes.rows[0]?.attempts, 1);
    assert.match(rowRes.rows[0]?.last_error ?? '', /Redis connection refused/);
    assert.equal(rowRes.rows[0]?.dispatched_at, null);
  });
});
