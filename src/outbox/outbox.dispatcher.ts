import { pool } from '../config/database.js';
import { BookingConfirmationJobData } from '../queues/bookingConfirmation.queue.js';
import { EventNotificationJobData } from '../queues/eventNotification.queue.js';

export interface OutboxQueuePublisher {
  bookingConfirmation: {
    add: (name: string, data: BookingConfirmationJobData, opts: { jobId: string }) => Promise<unknown>;
  };
  eventNotification: {
    add: (name: string, data: EventNotificationJobData, opts: { jobId: string }) => Promise<unknown>;
  };
}

interface OutboxRow {
  id: string;
  event_type: string;
  payload: unknown;
  attempts: number;
}

const MAX_DISPATCH_ATTEMPTS = 10;

export async function dispatchPendingOutboxEvents(
  queues: OutboxQueuePublisher,
  batchSize = 50
): Promise<{ dispatched: number; failed: number }> {
  const client = await pool.connect();
  let dispatched = 0;
  let failed = 0;

  try {
    await client.query('BEGIN');

    const pendingRes = await client.query<OutboxRow>(
      `SELECT id, event_type, payload, attempts
       FROM outbox_events
       WHERE status = 'PENDING' AND next_retry_at <= NOW()
       ORDER BY created_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [batchSize]
    );

    for (const row of pendingRes.rows) {
      const jobId = `outbox-${row.id}`;
      try {
        if (row.event_type === 'BOOKING_CONFIRMED') {
          await queues.bookingConfirmation.add(
            'booking-confirmation',
            row.payload as BookingConfirmationJobData,
            { jobId }
          );
        } else if (row.event_type === 'EVENT_UPDATED') {
          await queues.eventNotification.add(
            'event-notification',
            row.payload as EventNotificationJobData,
            { jobId }
          );
        } else {
          throw new Error(`Unsupported outbox event_type: ${row.event_type}`);
        }

        await client.query(
          `UPDATE outbox_events
           SET status = 'DISPATCHED',
               dispatched_at = NOW(),
               last_error = NULL
           WHERE id = $1`,
          [row.id]
        );
        dispatched += 1;
      } catch (err) {
        const nextAttempts = row.attempts + 1;
        const nextStatus = nextAttempts >= MAX_DISPATCH_ATTEMPTS ? 'FAILED' : 'PENDING';
        const errorMessage = err instanceof Error ? err.message : String(err);

        await client.query(
          `UPDATE outbox_events
           SET attempts = $1,
               status = $2,
               last_error = $3,
               next_retry_at = NOW() + interval '5 seconds'
           WHERE id = $4`,
          [nextAttempts, nextStatus, errorMessage, row.id]
        );
        failed += 1;
      }
    }

    await client.query('COMMIT');
    return { dispatched, failed };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
