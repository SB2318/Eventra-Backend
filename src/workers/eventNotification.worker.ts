import { Job, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pool } from '../config/database.js';
import { sendWithDeliveryTracking } from '../notifications/delivery.repository.js';
import { renderEventUpdateEmail } from '../notifications/email.templates.js';
import { EmailSender } from '../notifications/resend.client.js';
import {
  EVENT_NOTIFICATION_QUEUE_NAME,
  EventNotificationJobData,
} from '../queues/eventNotification.queue.js';

const RECIPIENT_BATCH_SIZE = 50;

export async function processEventNotificationJob(
  jobId: string,
  data: EventNotificationJobData,
  emailSender: EmailSender
): Promise<{ sentCount: number }> {
  const eventRes = await pool.query<{
    title: string;
    venue: string;
    starts_at: Date;
    ends_at: Date;
  }>(
    `SELECT title, venue, starts_at, ends_at FROM events WHERE id = $1`,
    [data.eventId]
  );

  const event = eventRes.rows[0];
  if (!event) {
    throw new Error(`Event ${data.eventId} not found for notification`);
  }

  let offset = 0;
  let sentCount = 0;

  while (true) {
    const recipientsRes = await pool.query<{
      customer_id: string;
      name: string;
      email: string;
    }>(
      `SELECT DISTINCT u.id AS customer_id, u.name, u.email
       FROM bookings b
       JOIN users u ON u.id = b.customer_id
       WHERE b.event_id = $1 AND b.status = 'CONFIRMED'
       ORDER BY u.id
       LIMIT $2 OFFSET $3`,
      [data.eventId, RECIPIENT_BATCH_SIZE, offset]
    );

    if (recipientsRes.rows.length === 0) {
      break;
    }

    for (const recipient of recipientsRes.rows) {
      const email = renderEventUpdateEmail({
        customerName: recipient.name,
        eventTitle: event.title,
        venue: event.venue,
        startsAt: event.starts_at,
        endsAt: event.ends_at,
      });

      await sendWithDeliveryTracking({
        deliveryKey: `event-update:${jobId}:${recipient.customer_id}`,
        recipientEmail: recipient.email,
        templateName: 'event-update',
        subject: email.subject,
        text: email.text,
        html: email.html,
        emailSender,
      });
      sentCount += 1;
    }

    offset += recipientsRes.rows.length;
  }

  return { sentCount };
}

export function createEventNotificationWorker(
  connection: Redis,
  emailSender: EmailSender
): Worker<EventNotificationJobData> {
  return new Worker<EventNotificationJobData>(
    EVENT_NOTIFICATION_QUEUE_NAME,
    async (job: Job<EventNotificationJobData>) => {
      await processEventNotificationJob(job.id ?? 'unknown', job.data, emailSender);
    },
    { connection, concurrency: 2 }
  );
}
