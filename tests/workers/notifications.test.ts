import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDatabasePool, pool } from '../../src/config/database.js';
import { dispatchPendingOutboxEvents, OutboxQueuePublisher } from '../../src/outbox/outbox.dispatcher.js';
import { processBookingConfirmationJob } from '../../src/workers/bookingConfirmation.worker.js';

describe('Background Workers & Outbox Notifications', () => {
  let orgId = '';
  let custId = '';
  let eventId = '';
  let bookingId = '';

  beforeAll(async () => {
    orgId = (
      await pool.query<{ id: string }>(
        `INSERT INTO users (name, email, password_hash, role) VALUES ('Org', $1, 'h', 'ORGANIZER') RETURNING id`,
        [`vt_wk_org_${Date.now()}@example.com`]
      )
    ).rows[0]!.id;
    custId = (
      await pool.query<{ id: string }>(
        `INSERT INTO users (name, email, password_hash, role) VALUES ('Cust', $1, 'h', 'CUSTOMER') RETURNING id`,
        [`vt_wk_cust_${Date.now()}@example.com`]
      )
    ).rows[0]!.id;
    eventId = (
      await pool.query<{ id: string }>(
        `INSERT INTO events (organizer_id, title, description, venue, starts_at, ends_at, total_capacity, available_tickets, status)
         VALUES ($1, 'Worker Event', 'Desc', 'Hall', '2027-10-01T10:00:00Z', '2027-10-01T12:00:00Z', 10, 9, 'PUBLISHED') RETURNING id`,
        [orgId]
      )
    ).rows[0]!.id;
    bookingId = (
      await pool.query<{ id: string }>(
        `INSERT INTO bookings (event_id, customer_id, quantity, status) VALUES ($1, $2, 1, 'CONFIRMED') RETURNING id`,
        [eventId, custId]
      )
    ).rows[0]!.id;
  });

  afterAll(async () => {
    await pool.query('DELETE FROM notification_deliveries WHERE delivery_key = $1', [
      `booking-confirm:${bookingId}`,
    ]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[orgId, custId]]);
    await closeDatabasePool();
  });

  it('records FAILED on provider outage, then ACCEPTED on retry', async () => {
    await expect(
      processBookingConfirmationJob(
        { bookingId, customerId: custId, eventId, quantity: 1 },
        {
          send: async () => {
            throw new Error('Resend 503');
          },
        }
      )
    ).rejects.toThrow('Resend 503');

    const failedRow = await pool.query<{ status: string; attempts: number }>(
      'SELECT status, attempts FROM notification_deliveries WHERE delivery_key = $1',
      [`booking-confirm:${bookingId}`]
    );
    expect(failedRow.rows[0]?.status).toBe('FAILED');
    expect(failedRow.rows[0]?.attempts).toBe(1);

    await processBookingConfirmationJob(
      { bookingId, customerId: custId, eventId, quantity: 1 },
      { send: async () => ({ providerMessageId: 're_retry_ok' }) }
    );

    const acceptedRow = await pool.query<{ status: string; attempts: number }>(
      'SELECT status, attempts FROM notification_deliveries WHERE delivery_key = $1',
      [`booking-confirm:${bookingId}`]
    );
    expect(acceptedRow.rows[0]?.status).toBe('ACCEPTED');
    expect(acceptedRow.rows[0]?.attempts).toBe(2);
  });

  it('dispatches outbox notification job', async () => {
    const outboxId = (
      await pool.query<{ id: string }>(
        `INSERT INTO outbox_events (event_type, payload) VALUES ('BOOKING_CONFIRMED', $1) RETURNING id`,
        [JSON.stringify({ bookingId, customerId: custId, eventId, quantity: 1 })]
      )
    ).rows[0]!.id;

    try {
      const mockQueues: OutboxQueuePublisher = {
        bookingConfirmation: { add: async () => {} },
        eventNotification: { add: async () => {} },
      };
      const res = await dispatchPendingOutboxEvents(mockQueues, 100);
      expect(res.dispatched).toBeGreaterThanOrEqual(1);
    } finally {
      await pool.query('DELETE FROM outbox_events WHERE id = $1', [outboxId]);
    }
  });
});
