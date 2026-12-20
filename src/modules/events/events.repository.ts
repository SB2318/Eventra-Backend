import { pool } from '../../config/database.js';
import { AppError } from '../../errors/AppError.js';
import { CreateEventInput, ListEventsQuery, UpdateEventInput } from './events.schemas.js';
import { EventRecord, EventStatus, PaginatedEvents } from './events.types.js';

interface EventRow {
  id: string;
  organizer_id: string;
  title: string;
  description: string;
  venue: string;
  starts_at: Date;
  ends_at: Date;
  total_capacity: number;
  available_tickets: number;
  status: EventStatus;
  created_at: Date;
  updated_at: Date;
}

function mapEventRow(row: EventRow): EventRecord {
  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    description: row.description,
    venue: row.venue,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    totalCapacity: row.total_capacity,
    availableTickets: row.available_tickets,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function insertEvent(
  organizerId: string,
  input: CreateEventInput
): Promise<EventRecord> {
  const result = await pool.query<EventRow>(
    `INSERT INTO events (
       organizer_id, title, description, venue,
       starts_at, ends_at, total_capacity, available_tickets, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8)
     RETURNING id, organizer_id, title, description, venue,
               starts_at, ends_at, total_capacity, available_tickets,
               status, created_at, updated_at`,
    [
      organizerId,
      input.title,
      input.description,
      input.venue,
      input.startsAt,
      input.endsAt,
      input.totalCapacity,
      input.status,
    ]
  );

  return mapEventRow(result.rows[0]!);
}

export async function findEventById(id: string): Promise<EventRecord | null> {
  const result = await pool.query<EventRow>(
    `SELECT id, organizer_id, title, description, venue,
            starts_at, ends_at, total_capacity, available_tickets,
            status, created_at, updated_at
     FROM events
     WHERE id = $1`,
    [id]
  );

  const row = result.rows[0];
  return row ? mapEventRow(row) : null;
}

async function queryEventsWithFilters(
  baseConditions: string[],
  baseParams: unknown[],
  query: ListEventsQuery,
  orderBy: string
): Promise<PaginatedEvents> {
  const conditions = [...baseConditions];
  const params = [...baseParams];

  if (query.search) {
    params.push(`%${query.search}%`);
    const idx = params.length;
    conditions.push(`(title ILIKE $${idx} OR description ILIKE $${idx} OR venue ILIKE $${idx})`);
  }

  if (query.fromDate) {
    params.push(query.fromDate);
    conditions.push(`starts_at >= $${params.length}`);
  }

  if (query.toDate) {
    params.push(query.toDate);
    conditions.push(`starts_at <= $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (query.page - 1) * query.limit;

  const countResult = await pool.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total FROM events ${whereClause}`,
    params
  );
  const total = Number(countResult.rows[0]?.total ?? 0);

  const dataParams = [...params, query.limit, offset];
  const dataResult = await pool.query<EventRow>(
    `SELECT id, organizer_id, title, description, venue,
            starts_at, ends_at, total_capacity, available_tickets,
            status, created_at, updated_at
     FROM events
     ${whereClause}
     ORDER BY ${orderBy}
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams
  );

  return {
    items: dataResult.rows.map(mapEventRow),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit) || 0,
    },
  };
}

export function findOrganizerEvents(
  organizerId: string,
  query: ListEventsQuery
): Promise<PaginatedEvents> {
  return queryEventsWithFilters(
    ['organizer_id = $1'],
    [organizerId],
    query,
    'created_at DESC'
  );
}

export function findPublishedEvents(query: ListEventsQuery): Promise<PaginatedEvents> {
  return queryEventsWithFilters(
    ["status = 'PUBLISHED'"],
    [],
    query,
    'starts_at ASC'
  );
}

export async function updateEventWithLock(
  eventId: string,
  organizerId: string,
  input: UpdateEventInput
): Promise<EventRecord> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query<EventRow>(
      `SELECT id, organizer_id, title, description, venue,
              starts_at, ends_at, total_capacity, available_tickets,
              status, created_at, updated_at
       FROM events
       WHERE id = $1
       FOR UPDATE`,
      [eventId]
    );

    const existing = existingRes.rows[0];
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Event not found');
    }
    if (existing.organizer_id !== organizerId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not own this event');
    }
    if (existing.status === 'CANCELLED') {
      throw new AppError(409, 'CONFLICT', 'Cancelled events cannot be modified');
    }

    const nextStartsAt = input.startsAt ?? existing.starts_at;
    const nextEndsAt = input.endsAt ?? existing.ends_at;
    if (nextEndsAt <= nextStartsAt) {
      throw new AppError(400, 'VALIDATION_ERROR', 'endsAt must be after startsAt');
    }

    const confirmedBooked = existing.total_capacity - existing.available_tickets;
    const nextTotalCapacity = input.totalCapacity ?? existing.total_capacity;
    if (nextTotalCapacity < confirmedBooked) {
      throw new AppError(
        409,
        'CONFLICT',
        `Cannot reduce capacity below confirmed bookings (${confirmedBooked})`
      );
    }
    const nextAvailableTickets = nextTotalCapacity - confirmedBooked;

    const updatedRes = await client.query<EventRow>(
      `UPDATE events
       SET title = $1,
           description = $2,
           venue = $3,
           starts_at = $4,
           ends_at = $5,
           total_capacity = $6,
           available_tickets = $7,
           status = $8,
           updated_at = NOW()
       WHERE id = $9
       RETURNING id, organizer_id, title, description, venue,
                 starts_at, ends_at, total_capacity, available_tickets,
                 status, created_at, updated_at`,
      [
        input.title ?? existing.title,
        input.description ?? existing.description,
        input.venue ?? existing.venue,
        nextStartsAt,
        nextEndsAt,
        nextTotalCapacity,
        nextAvailableTickets,
        input.status ?? existing.status,
        eventId,
      ]
    );

    const updatedEvent = mapEventRow(updatedRes.rows[0]!);

    await client.query(
      `INSERT INTO outbox_events (event_type, payload)
       VALUES ('EVENT_UPDATED', $1)`,
      [JSON.stringify({ eventId: updatedEvent.id, type: 'EVENT_UPDATED' })]
    );

    await client.query('COMMIT');
    return updatedEvent;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelEventWithLock(
  eventId: string,
  organizerId: string
): Promise<{ event: EventRecord; cancelledBookingsCount: number }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query<EventRow>(
      `SELECT id, organizer_id, title, description, venue,
              starts_at, ends_at, total_capacity, available_tickets,
              status, created_at, updated_at
       FROM events
       WHERE id = $1
       FOR UPDATE`,
      [eventId]
    );

    const existing = existingRes.rows[0];
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Event not found');
    }
    if (existing.organizer_id !== organizerId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not own this event');
    }
    if (existing.status === 'CANCELLED') {
      throw new AppError(409, 'CONFLICT', 'Event is already cancelled');
    }

    const updatedEventRes = await client.query<EventRow>(
      `UPDATE events
       SET status = 'CANCELLED',
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, organizer_id, title, description, venue,
                 starts_at, ends_at, total_capacity, available_tickets,
                 status, created_at, updated_at`,
      [eventId]
    );

    const cancelledBookingsRes = await client.query(
      `UPDATE bookings
       SET status = 'CANCELLED'
       WHERE event_id = $1 AND status = 'CONFIRMED'`,
      [eventId]
    );

    await client.query('COMMIT');
    return {
      event: mapEventRow(updatedEventRes.rows[0]!),
      cancelledBookingsCount: cancelledBookingsRes.rowCount ?? 0,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
