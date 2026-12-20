import { AppError } from '../../errors/AppError.js';
import { AuthenticatedUser } from '../auth/auth.middleware.js';
import {
  cancelEventWithLock,
  findEventById,
  findOrganizerEvents,
  findPublishedEvents,
  insertEvent,
  updateEventWithLock,
} from './events.repository.js';
import { CreateEventInput, ListEventsQuery, UpdateEventInput } from './events.schemas.js';
import { EventRecord, PaginatedEvents } from './events.types.js';

export function createEvent(
  organizerId: string,
  input: CreateEventInput
): Promise<EventRecord> {
  return insertEvent(organizerId, input);
}

export function listOrganizerEvents(
  organizerId: string,
  query: ListEventsQuery
): Promise<PaginatedEvents> {
  return findOrganizerEvents(organizerId, query);
}

export function listPublishedEvents(query: ListEventsQuery): Promise<PaginatedEvents> {
  return findPublishedEvents(query);
}

export async function getEventById(
  id: string,
  requester?: AuthenticatedUser
): Promise<EventRecord> {
  const event = await findEventById(id);
  if (!event) {
    throw new AppError(404, 'NOT_FOUND', 'Event not found');
  }

  if (event.status !== 'PUBLISHED') {
    const isOwner = requester?.role === 'ORGANIZER' && requester.id === event.organizerId;
    if (!isOwner) {
      throw new AppError(404, 'NOT_FOUND', 'Event not found');
    }
  }

  return event;
}

export function updateEvent(
  eventId: string,
  organizerId: string,
  input: UpdateEventInput
): Promise<EventRecord> {
  return updateEventWithLock(eventId, organizerId, input);
}

export function cancelEvent(
  eventId: string,
  organizerId: string
): Promise<{ event: EventRecord; cancelledBookingsCount: number }> {
  return cancelEventWithLock(eventId, organizerId);
}
