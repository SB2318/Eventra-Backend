import { createHash } from 'node:crypto';
import { pool } from '../../config/database.js';
import { AppError } from '../../errors/AppError.js';
import { ListBookingsQuery } from './bookings.schemas.js';
import { BookingRecord, BookingStatus, PaginatedBookings } from './bookings.types.js';

interface BookingRow {
  id: string;
  event_id: string;
  customer_id: string;
  quantity: number;
  status: BookingStatus;
  created_at: Date;
}

function mapBookingRow(row: BookingRow): BookingRecord {
  return {
    id: row.id,
    eventId: row.event_id,
    customerId: row.customer_id,
    quantity: row.quantity,
    status: row.status,
    createdAt: row.created_at,
  };
}

export interface IdempotentBookingResult {
  booking: BookingRecord;
  replayed: boolean;
}

function hashBookingRequest(eventId: string, quantity: number): string {
  return createHash('sha256')
    .update(JSON.stringify({ eventId, quantity }))
    .digest('hex');
}

export async function createBookingWithLock(
  customerId: string,
  eventId: string,
  quantity: number,
  idempotencyKey?: string
): Promise<IdempotentBookingResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let idempotencyRecordId: string | undefined;
    const endpoint = 'POST /api/v1/events/:id/bookings';
    const requestHash = idempotencyKey ? hashBookingRequest(eventId, quantity) : undefined;

    if (idempotencyKey && requestHash) {
      const insertKeyRes = await client.query<{ id: string }>(
        `INSERT INTO idempotency_keys (user_id, endpoint, idempotency_key, request_hash, status)
         VALUES ($1, $2, $3, $4, 'IN_PROGRESS')
         ON CONFLICT (user_id, endpoint, idempotency_key) DO NOTHING
         RETURNING id`,
        [customerId, endpoint, idempotencyKey, requestHash]
      );

      if (insertKeyRes.rowCount === 0) {
        const existingRes = await client.query<{
          request_hash: string;
          status: 'IN_PROGRESS' | 'COMPLETED';
          response_body: { booking: BookingRecord } | null;
        }>(
          `SELECT request_hash, status, response_body
           FROM idempotency_keys
           WHERE user_id = $1 AND endpoint = $2 AND idempotency_key = $3
           FOR UPDATE`,
          [customerId, endpoint, idempotencyKey]
        );

        const existing = existingRes.rows[0];
        if (!existing) {
          throw new AppError(409, 'CONFLICT', 'Idempotency key conflict');
        }
        if (existing.request_hash !== requestHash) {
          throw new AppError(409, 'CONFLICT', 'Idempotency-Key reused with different request payload');
        }
        if (existing.status === 'COMPLETED' && existing.response_body) {
          await client.query('ROLLBACK');
          return { booking: existing.response_body.booking, replayed: true };
        }
        throw new AppError(409, 'CONFLICT', 'Request with this Idempotency-Key is already in progress');
      }

      idempotencyRecordId = insertKeyRes.rows[0]!.id;
    }

    // Atomic conditional UPDATE acquires a row-level lock on the event row
    // and only decrements if the event is PUBLISHED and has enough tickets.
    const updateRes = await client.query<{ id: string }>(
      `UPDATE events
       SET available_tickets = available_tickets - $1,
           updated_at = NOW()
       WHERE id = $2
         AND status = 'PUBLISHED'
         AND available_tickets >= $1
       RETURNING id`,
      [quantity, eventId]
    );

    if (updateRes.rowCount === 0) {
      const eventCheck = await client.query<{ status: string }>(
        `SELECT status FROM events WHERE id = $1`,
        [eventId]
      );
      if (eventCheck.rowCount === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Event not found');
      }
      if (eventCheck.rows[0]?.status !== 'PUBLISHED') {
        throw new AppError(409, 'CONFLICT', 'Event is not open for booking');
      }
      throw new AppError(409, 'CONFLICT', 'Event is sold out or has insufficient tickets');
    }

    const bookingRes = await client.query<BookingRow>(
      `INSERT INTO bookings (event_id, customer_id, quantity, status)
       VALUES ($1, $2, $3, 'CONFIRMED')
       RETURNING id, event_id, customer_id, quantity, status, created_at`,
      [eventId, customerId, quantity]
    );

    const booking = mapBookingRow(bookingRes.rows[0]!);

    await client.query(
      `INSERT INTO outbox_events (event_type, payload)
       VALUES ('BOOKING_CONFIRMED', $1)`,
      [
        JSON.stringify({
          bookingId: booking.id,
          customerId: booking.customerId,
          eventId: booking.eventId,
          quantity: booking.quantity,
        }),
      ]
    );

    if (idempotencyRecordId) {
      await client.query(
        `UPDATE idempotency_keys
         SET status = 'COMPLETED',
             response_status = 201,
             response_body = $1
         WHERE id = $2`,
        [JSON.stringify({ booking }), idempotencyRecordId]
      );
    }

    await client.query('COMMIT');
    return { booking, replayed: false };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function findCustomerBookings(
  customerId: string,
  query: ListBookingsQuery
): Promise<PaginatedBookings> {
  const offset = (query.page - 1) * query.limit;

  const countRes = await pool.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total FROM bookings WHERE customer_id = $1`,
    [customerId]
  );
  const total = Number(countRes.rows[0]?.total ?? 0);

  const dataRes = await pool.query<BookingRow>(
    `SELECT id, event_id, customer_id, quantity, status, created_at
     FROM bookings
     WHERE customer_id = $1
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [customerId, query.limit, offset]
  );

  return {
    items: dataRes.rows.map(mapBookingRow),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit) || 0,
    },
  };
}

export async function findBookingById(bookingId: string): Promise<BookingRecord | null> {
  const result = await pool.query<BookingRow>(
    `SELECT id, event_id, customer_id, quantity, status, created_at
     FROM bookings
     WHERE id = $1`,
    [bookingId]
  );
  const row = result.rows[0];
  return row ? mapBookingRow(row) : null;
}

export async function cancelBookingWithLock(
  bookingId: string,
  customerId: string
): Promise<BookingRecord> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const bookingRes = await client.query<BookingRow>(
      `SELECT id, event_id, customer_id, quantity, status, created_at
       FROM bookings
       WHERE id = $1
       FOR UPDATE`,
      [bookingId]
    );

    const existing = bookingRes.rows[0];
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found');
    }
    if (existing.customer_id !== customerId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not own this booking');
    }
    if (existing.status !== 'CONFIRMED') {
      throw new AppError(409, 'CONFLICT', 'Booking is already cancelled');
    }

    const updatedRes = await client.query<BookingRow>(
      `UPDATE bookings
       SET status = 'CANCELLED'
       WHERE id = $1 AND status = 'CONFIRMED'
       RETURNING id, event_id, customer_id, quantity, status, created_at`,
      [bookingId]
    );

    if (updatedRes.rowCount === 0) {
      throw new AppError(409, 'CONFLICT', 'Booking is already cancelled');
    }

    await client.query(
      `UPDATE events
       SET available_tickets = available_tickets + $1,
           updated_at = NOW()
       WHERE id = $2`,
      [existing.quantity, existing.event_id]
    );

    await client.query('COMMIT');
    return mapBookingRow(updatedRes.rows[0]!);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
