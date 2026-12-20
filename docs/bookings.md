# Bookings Module

## Endpoints
- `POST /api/v1/events/:id/bookings` (`CUSTOMER` only) — Creates a `CONFIRMED` booking and decrements `events.available_tickets` inside a PostgreSQL transaction (`SELECT ... FOR UPDATE`).
- `GET /api/v1/bookings` (`CUSTOMER` only) — Lists the authenticated customer's bookings with pagination (`page`, `limit <= 100`).
- `GET /api/v1/bookings/:id` (`CUSTOMER` only) — Retrieves a single booking; returns `403 FORBIDDEN` if the booking belongs to another customer.

## Concurrency & Baseline Benchmark Fixture
- **Production path (`createBookingWithLock`):** Uses `BEGIN`, `SELECT ... FOR UPDATE` on the target `events` row, checks `status = 'PUBLISHED'` and `available_tickets >= quantity`, updates `available_tickets`, inserts the booking, and `COMMIT`s.
- **Isolated benchmark fixture (`src/modules/bookings/bookings.baseline.benchmark.ts`):** Implements `naiveReadCheckWriteBooking` without `FOR UPDATE` locking. It is **not** mounted on any HTTP route and exists solely to measure lost-update/overselling behavior under concurrent load in benchmarks.
