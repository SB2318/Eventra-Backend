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
