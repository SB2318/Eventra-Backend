import { pool } from '../../config/database.js';
import { AppError } from '../../errors/AppError.js';

/**
 * ISOLATED BENCHMARK / TEST FIXTURE ONLY — DO NOT USE IN PRODUCTION ROUTES.
 *
 */
export async function naiveReadCheckWriteBooking(
  customerId: string,
  eventId: string,
  quantity: number
): Promise<{ id: string }> {
  const eventRes = await pool.query<{ status: string; available_tickets: number }>(
    `SELECT status, available_tickets FROM events WHERE id = $1`,
    [eventId]
  );

  const event = eventRes.rows[0];
  if (!event) {
    throw new AppError(404, 'NOT_FOUND', 'Event not found');
  }
  if (event.status !== 'PUBLISHED') {
    throw new AppError(409, 'CONFLICT', 'Event is not open for booking');
  }
  if (event.available_tickets < quantity) {
    throw new AppError(409, 'CONFLICT', 'Insufficient tickets available');
  }

  await pool.query(
    `UPDATE events
     SET available_tickets = $1,
         updated_at = NOW()
     WHERE id = $2`,
    [event.available_tickets - quantity, eventId]
  );

  const bookingRes = await pool.query<{ id: string }>(
    `INSERT INTO bookings (event_id, customer_id, quantity, status)
     VALUES ($1, $2, $3, 'CONFIRMED')
     RETURNING id`,
    [eventId, customerId, quantity]
  );

  return bookingRes.rows[0]!;
}
