import { pool } from '../../config/database.js';
import { CreateEventInput, ListEventsQuery } from './events.schemas.js';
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
