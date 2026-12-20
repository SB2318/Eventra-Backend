import { Job, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pool } from '../config/database.js';
import { sendWithDeliveryTracking } from '../notifications/delivery.repository.js';
import { renderBookingConfirmationEmail } from '../notifications/email.templates.js';
import { EmailSender } from '../notifications/resend.client.js';
import {
  BOOKING_CONFIRMATION_QUEUE_NAME,
  BookingConfirmationJobData,
} from '../queues/bookingConfirmation.queue.js';

export async function processBookingConfirmationJob(
  data: BookingConfirmationJobData,
  emailSender: EmailSender
): Promise<void> {
  const res = await pool.query<{
    customer_name: string;
    customer_email: string;
    event_title: string;
    starts_at: Date;
  }>(
    `SELECT u.name AS customer_name,
            u.email AS customer_email,
            e.title AS event_title,
            e.starts_at
     FROM bookings b
     JOIN users u ON u.id = b.customer_id
     JOIN events e ON e.id = b.event_id
     WHERE b.id = $1`,
    [data.bookingId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error(`Booking ${data.bookingId} not found for confirmation email`);
  }

  const email = renderBookingConfirmationEmail({
    customerName: row.customer_name,
    eventTitle: row.event_title,
    eventDate: row.starts_at,
    bookingId: data.bookingId,
    quantity: data.quantity,
  });

  await sendWithDeliveryTracking({
    deliveryKey: `booking-confirm:${data.bookingId}`,
    recipientEmail: row.customer_email,
    templateName: 'booking-confirmation',
    subject: email.subject,
    text: email.text,
    html: email.html,
    emailSender,
  });
}

export function createBookingConfirmationWorker(
  connection: Redis,
  emailSender: EmailSender
): Worker<BookingConfirmationJobData> {
  return new Worker<BookingConfirmationJobData>(
    BOOKING_CONFIRMATION_QUEUE_NAME,
    async (job: Job<BookingConfirmationJobData>) => {
      await processBookingConfirmationJob(job.data, emailSender);
    },
    { connection, concurrency: 5 }
  );
}
