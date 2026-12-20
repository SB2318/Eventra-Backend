# Bookings Module

## Endpoints
- `POST /api/v1/events/:id/bookings` (`CUSTOMER` only) — Creates a `CONFIRMED` booking and decrements `events.available_tickets` atomically.
- `GET /api/v1/bookings` (`CUSTOMER` only) — Lists the authenticated customer's bookings with pagination (`page`, `limit <= 100`).
- `GET /api/v1/bookings/:id` (`CUSTOMER` only) — Retrieves a single booking; returns `403 FORBIDDEN` if the booking belongs to another customer.

## PostgreSQL Row-Level Locking & Transaction Behaviour
The production booking path (`createBookingWithLock` in `src/modules/bookings/bookings.repository.ts`) uses **one checked-out `pg` client** per transaction:
1. `BEGIN` starts the transaction.
2. An atomic conditional `UPDATE`:
   ```sql
   UPDATE events
   SET available_tickets = available_tickets - $1, updated_at = NOW()
   WHERE id = $2 AND status = 'PUBLISHED' AND available_tickets >= $1
   RETURNING id
   ```
   PostgreSQL acquires a row-level `FOR UPDATE` lock on the target `events` row during `UPDATE`. Concurrent transactions targeting the same event serialize on that row lock and re-evaluate `available_tickets >= $1` against the latest committed value.
3. If `rowCount === 0`, the transaction rolls back (`ROLLBACK`) and returns `404 NOT_FOUND` (missing event), `409 CONFLICT` (not `PUBLISHED`), or `409 CONFLICT` (`Event is sold out or has insufficient tickets`).
4. If the update succeeds, `INSERT INTO bookings` creates the `CONFIRMED` record and `COMMIT` persists both changes atomically.
5. `client.release()` runs in `finally` on every success and failure path.

## Isolated Baseline Benchmark Fixture
`src/modules/bookings/bookings.baseline.benchmark.ts` contains `naiveReadCheckWriteBooking` (without row locking) for benchmarking only and is **never** exposed in production routes.

## Persistent Idempotency (`Idempotency-Key`)
`POST /api/v1/events/:id/bookings` accepts an `Idempotency-Key` header, persisted in `idempotency_keys` (`migrations/1700000000005_create_idempotency_keys.js`):
- **Scoping:** Unique constraint on `(user_id, endpoint, idempotency_key)` prevents cross-user or cross-endpoint collisions.
- **Transactional Consistency:** The idempotency record (`IN_PROGRESS` → `COMPLETED`), inventory decrement, and booking insertion all execute inside the same PostgreSQL transaction.
- **Concurrent & Retry Handling:**
  - `INSERT ... ON CONFLICT DO NOTHING` claims the key; if another transaction already holds it, `SELECT ... FOR UPDATE` waits for the first transaction to commit or roll back.
  - Identical retries (`request_hash` matches and `status = 'COMPLETED'`) replay the stored `201` booking response without creating a duplicate booking.
  - Reusing a key with a different payload (`request_hash` mismatch) returns `409 CONFLICT`.
- **Expiration Policy & Limitations:** Keys default to `expires_at = NOW() + interval '24 hours'`. Expired rows should be purged periodically by a background cleanup job; until then, keys remain enforced by the unique constraint.

## Booking Cancellation (`POST /api/v1/bookings/:id/cancel`)
- **Eligibility Rules:**
  - Only the `CUSTOMER` who owns the booking may cancel it (`403 FORBIDDEN` otherwise).
  - Only `CONFIRMED` bookings can be cancelled; cancelling an already `CANCELLED` booking returns `409 CONFLICT`.
- **Transaction & Locking Strategy:**
  - `cancelBookingWithLock` runs in a single PostgreSQL transaction using one checked-out client (`client.release()` in `finally`).
  - `SELECT ... FROM bookings WHERE id = $1 FOR UPDATE` serializes concurrent cancellation requests on the same booking row.
  - A conditional `UPDATE bookings SET status = 'CANCELLED' WHERE id = $1 AND status = 'CONFIRMED'` guarantees the booking transitions at most once, and `UPDATE events SET available_tickets = available_tickets + $1` restores tickets exactly once.
