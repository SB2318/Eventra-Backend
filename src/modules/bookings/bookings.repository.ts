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

export async function createBookingWithLock(
  customerId: string,
  eventId: string,
  quantity: number
): Promise<BookingRecord> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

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

    await client.query('COMMIT');
    return mapBookingRow(bookingRes.rows[0]!);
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
