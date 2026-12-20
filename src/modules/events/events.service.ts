import { AppError } from '../../errors/AppError.js';
import { AuthenticatedUser } from '../auth/auth.middleware.js';
import { EventCache } from './events.cache.js';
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

export async function listPublishedEvents(
  query: ListEventsQuery,
  cache?: EventCache
): Promise<PaginatedEvents> {
  if (cache) {
    const cached = await cache.getPublishedList(query);
    if (cached) {
      return cached;
    }
  }

  const result = await findPublishedEvents(query);
  if (cache) {
    await cache.setPublishedList(query, result);
  }
  return result;
}

export async function getEventById(
  id: string,
  requester?: AuthenticatedUser,
  cache?: EventCache
): Promise<EventRecord> {
  if (cache) {
    const cached = await cache.getEventDetail(id);
    if (cached) {
      return cached;
    }
  }

  const event = await findEventById(id);
  if (!event) {
    throw new AppError(404, 'NOT_FOUND', 'Event not found');
  }

  if (event.status !== 'PUBLISHED') {
    const isOwner = requester?.role === 'ORGANIZER' && requester.id === event.organizerId;
    if (!isOwner) {
      throw new AppError(404, 'NOT_FOUND', 'Event not found');
    }
  } else if (cache) {
    await cache.setEventDetail(event);
  }

  return event;
}

export async function updateEvent(
  eventId: string,
  organizerId: string,
  input: UpdateEventInput,
  cache?: EventCache
): Promise<EventRecord> {
  const updated = await updateEventWithLock(eventId, organizerId, input);
  if (cache) {
    await cache.invalidateEvent(eventId);
  }
  return updated;
}

export async function cancelEvent(
  eventId: string,
  organizerId: string,
  cache?: EventCache
): Promise<{ event: EventRecord; cancelledBookingsCount: number }> {
  const result = await cancelEventWithLock(eventId, organizerId);
  if (cache) {
    await cache.invalidateEvent(eventId);
  }
  return result;
}
