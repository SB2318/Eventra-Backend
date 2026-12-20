import { pool } from '../config/database.js';
import { EmailSender } from './resend.client.js';

/**
 * Sends an email outside any database transaction and records delivery state in PostgreSQL.
 * If already ACCEPTED for `deliveryKey`, skips duplicate sending.
 */
export async function sendWithDeliveryTracking(params: {
  deliveryKey: string;
  recipientEmail: string;
  templateName: string;
  subject: string;
  text: string;
  html: string;
  emailSender: EmailSender;
}): Promise<'ACCEPTED' | 'SKIPPED_DUPLICATE'> {
  const existing = await pool.query<{ status: string }>(
    `SELECT status FROM notification_deliveries WHERE delivery_key = $1`,
    [params.deliveryKey]
  );

  if (existing.rows[0]?.status === 'ACCEPTED') {
    return 'SKIPPED_DUPLICATE';
  }

  await pool.query(
    `INSERT INTO notification_deliveries (delivery_key, recipient_email, template_name, status, attempts)
     VALUES ($1, $2, $3, 'PENDING', 1)
     ON CONFLICT (delivery_key) DO UPDATE
     SET attempts = notification_deliveries.attempts + 1,
         updated_at = NOW()`,
    [params.deliveryKey, params.recipientEmail, params.templateName]
  );

  try {
    const { providerMessageId } = await params.emailSender.send({
      to: params.recipientEmail,
      subject: params.subject,
      text: params.text,
      html: params.html,
      idempotencyKey: params.deliveryKey,
    });

    await pool.query(
      `UPDATE notification_deliveries
       SET status = 'ACCEPTED',
           provider_message_id = $1,
           last_error = NULL,
           updated_at = NOW()
       WHERE delivery_key = $2`,
      [providerMessageId, params.deliveryKey]
    );

    return 'ACCEPTED';
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await pool.query(
      `UPDATE notification_deliveries
       SET status = 'FAILED',
           last_error = $1,
           updated_at = NOW()
       WHERE delivery_key = $2`,
      [message, params.deliveryKey]
    );
    throw err;
  }
}
