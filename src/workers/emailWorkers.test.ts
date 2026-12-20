import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { closeDatabasePool, pool } from '../config/database.js';
import { EmailSendRequest, EmailSender } from '../notifications/resend.client.js';
import { processBookingConfirmationJob } from './bookingConfirmation.worker.js';
import { processEventNotificationJob } from './eventNotification.worker.js';

describe('Email notification workers', () => {
  let orgId = '';
  let custConfirmedId = '';
  let custCancelledId = '';
  let eventId = '';
  let confirmedBookingId = '';

  before(async () => {
    const orgRes = await pool.query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Org', $1, 'hash', 'ORGANIZER') RETURNING id`,
      [`em_org_${Date.now()}@example.com`]
    );
    orgId = orgRes.rows[0]!.id;

    const c1Res = await pool.query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Alice Confirmed', $1, 'hash', 'CUSTOMER') RETURNING id`,
      [`em_c1_${Date.now()}@example.com`]
    );
    custConfirmedId = c1Res.rows[0]!.id;

    const c2Res = await pool.query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Bob Cancelled', $1, 'hash', 'CUSTOMER') RETURNING id`,
      [`em_c2_${Date.now()}@example.com`]
    );
    custCancelledId = c2Res.rows[0]!.id;

    const evRes = await pool.query<{ id: string }>(
      `INSERT INTO events (organizer_id, title, description, venue, starts_at, ends_at, total_capacity, available_tickets, status)
       VALUES ($1, 'Email Test Conf', 'Desc', 'Hall B', '2027-06-01T10:00:00Z', '2027-06-01T12:00:00Z', 100, 95, 'PUBLISHED')
       RETURNING id`,
      [orgId]
    );
    eventId = evRes.rows[0]!.id;

    const b1Res = await pool.query<{ id: string }>(
      `INSERT INTO bookings (event_id, customer_id, quantity, status)
       VALUES ($1, $2, 2, 'CONFIRMED') RETURNING id`,
      [eventId, custConfirmedId]
    );
    confirmedBookingId = b1Res.rows[0]!.id;

    await pool.query(
      `INSERT INTO bookings (event_id, customer_id, quantity, status)
       VALUES ($1, $2, 3, 'CANCELLED')`,
      [eventId, custCancelledId]
    );
  });

  after(async () => {
    await pool.query('DELETE FROM notification_deliveries WHERE delivery_key LIKE $1 OR delivery_key LIKE $2', [
      `booking-confirm:${confirmedBookingId}%`,
      `event-update:job-1:%`,
    ]);
    await pool.query('DELETE FROM bookings WHERE event_id = $1', [eventId]);
    await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [
      [orgId, custConfirmedId, custCancelledId],
    ]);
    await closeDatabasePool();
  });

  it('sends booking confirmation and records ACCEPTED delivery state without duplicate sends', async () => {
    const sent: EmailSendRequest[] = [];
    const mockSender: EmailSender = {
      send: async (req) => {
        sent.push(req);
        return { providerMessageId: 're_msg_123' };
      },
    };

    await processBookingConfirmationJob(
      { bookingId: confirmedBookingId, customerId: custConfirmedId, eventId, quantity: 2 },
      mockSender
    );
    assert.equal(sent.length, 1);
    assert.match(sent[0]!.text, /Alice Confirmed/);
    assert.match(sent[0]!.text, /Email Test Conf/);
    assert.match(sent[0]!.text, new RegExp(confirmedBookingId));

    // Retry should skip duplicate send because status is already ACCEPTED
    await processBookingConfirmationJob(
      { bookingId: confirmedBookingId, customerId: custConfirmedId, eventId, quantity: 2 },
      mockSender
    );
    assert.equal(sent.length, 1);
  });

  it('sends event update only to CONFIRMED bookings and excludes CANCELLED', async () => {
    const sentTo: string[] = [];
    const mockSender: EmailSender = {
      send: async (req) => {
        sentTo.push(req.to);
        return { providerMessageId: 're_msg_456' };
      },
    };

    const result = await processEventNotificationJob(
      'job-1',
      { eventId, type: 'EVENT_UPDATED' },
      mockSender
    );
    assert.equal(result.sentCount, 1);
    assert.equal(sentTo.length, 1);
    assert.match(sentTo[0]!, /em_c1_/);
  });
});
