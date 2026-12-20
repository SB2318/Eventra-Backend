# Event Discovery Caching (Redis Cache-Aside)

## Strategy
Eventra uses **cache-aside** in `src/modules/events/events.cache.ts` for public event discovery only:
- **Public event listing (`GET /api/v1/events`):** Cached under `events:list:<normalizedQuery>` with **30s TTL**.
- **Published event detail (`GET /api/v1/events/:id`):** Cached under `events:detail:<eventId>` with **60s TTL**.
- **Never cached:** `DRAFT` events, organizer-only listings, customer-specific bookings, and booking-approval inventory checks (PostgreSQL remains the sole source of truth for `available_tickets`).

## Invalidation
- `PATCH /api/v1/events/:id` and `POST /api/v1/events/:id/cancel` call `cache.invalidateEvent(eventId)` after the PostgreSQL transaction commits, deleting `events:detail:<eventId>` and tracked `events:list:*` keys.

## Graceful Degradation & Stale-Data Limitations
- All Redis operations are wrapped in `try/catch`; if Redis is unavailable, requests fall back transparently to PostgreSQL.
- **Stale-data window:** Because bookings decrement `available_tickets` without invalidating discovery caches on every ticket sale, cached `availableTickets` in public listings/details can be up to 30–60s stale. Actual booking approval always executes an atomic `UPDATE ... WHERE available_tickets >= $1` in PostgreSQL.
