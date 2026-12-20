import { Redis } from 'ioredis';
import { ListEventsQuery } from './events.schemas.js';
import { EventRecord, PaginatedEvents } from './events.types.js';

export const PUBLISHED_LIST_TTL_SECONDS = 30;
export const EVENT_DETAIL_TTL_SECONDS = 60;
const LIST_KEYS_SET = 'events:list:keys';

export interface EventCache {
  getPublishedList(query: ListEventsQuery): Promise<PaginatedEvents | null>;
  setPublishedList(query: ListEventsQuery, data: PaginatedEvents): Promise<void>;
  getEventDetail(eventId: string): Promise<EventRecord | null>;
  setEventDetail(event: EventRecord): Promise<void>;
  invalidateEvent(eventId: string): Promise<void>;
}

function listCacheKey(query: ListEventsQuery): string {
  return `events:list:${JSON.stringify({
    page: query.page,
    limit: query.limit,
    search: query.search ?? null,
    fromDate: query.fromDate?.toISOString() ?? null,
    toDate: query.toDate?.toISOString() ?? null,
  })}`;
}

function detailCacheKey(eventId: string): string {
  return `events:detail:${eventId}`;
}

export function createRedisEventCache(redis: Redis | null): EventCache {
  return {
    async getPublishedList(query) {
      if (!redis) return null;
      try {
        const raw = await redis.get(listCacheKey(query));
        return raw ? (JSON.parse(raw) as PaginatedEvents) : null;
      } catch {
        return null;
      }
    },

    async setPublishedList(query, data) {
      if (!redis) return;
      try {
        const key = listCacheKey(query);
        await redis.set(key, JSON.stringify(data), 'EX', PUBLISHED_LIST_TTL_SECONDS);
        await redis.sadd(LIST_KEYS_SET, key);
      } catch {
        // Graceful degradation when Redis is unavailable
      }
    },

    async getEventDetail(eventId) {
      if (!redis) return null;
      try {
        const raw = await redis.get(detailCacheKey(eventId));
        return raw ? (JSON.parse(raw) as EventRecord) : null;
      } catch {
        return null;
      }
    },

    async setEventDetail(event) {
      if (!redis || event.status !== 'PUBLISHED') return;
      try {
        await redis.set(
          detailCacheKey(event.id),
          JSON.stringify(event),
          'EX',
          EVENT_DETAIL_TTL_SECONDS
        );
      } catch {
        // Graceful degradation
      }
    },

    async invalidateEvent(eventId) {
      if (!redis) return;
      try {
        await redis.del(detailCacheKey(eventId));
        const listKeys = await redis.smembers(LIST_KEYS_SET);
        if (listKeys.length > 0) {
          await redis.del(...listKeys);
          await redis.del(LIST_KEYS_SET);
        }
      } catch {
        // Graceful degradation
      }
    },
  };
}
