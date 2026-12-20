# Transactional Outbox Pattern

## The Dual-Write Problem
When an API handler commits a PostgreSQL transaction (e.g., creating a booking) and then separately calls Redis/BullMQ (`queue.add(...)`), two failure modes occur:
1. **Database commits, queue fails:** If Redis is temporarily unreachable or the process crashes after `COMMIT`, the booking exists but no notification job is ever enqueued.
2. **Queue succeeds, database rolls back:** If the job is enqueued before `COMMIT` and the transaction rolls back, a worker processes a notification for a booking that does not exist.

## How the Transactional Outbox Solves It
1. **Atomic intent persistence:** `bookings.repository.ts` (`BOOKING_CONFIRMED`) and `events.repository.ts` (`EVENT_UPDATED`) insert into `outbox_events` inside the **same PostgreSQL transaction** as the domain write. Either both commit or both roll back.
2. **Idempotent dispatcher (`src/outbox/outbox.dispatcher.ts`):**
   - Polls `PENDING` rows with `FOR UPDATE SKIP LOCKED` so multiple dispatcher instances do not process the same row simultaneously.
   - Publishes to BullMQ with `jobId: outbox-${row.id}`, preventing duplicate jobs if a row is retried.
   - Marks `status = 'DISPATCHED'` **only after** `queue.add(...)` succeeds.
   - On Redis outage, increments `attempts`, records `last_error`, sets `next_retry_at`, and leaves `status = 'PENDING'` for retry.
3. **Duplicate-delivery tolerance:** Downstream workers must be idempotent (e.g., deduplicating by `bookingId` / `eventId` + `outboxId`) because at-least-once delivery means a crash between `queue.add` and `COMMIT` could re-publish the same `jobId`.
