# Eventra Database Schema

This document describes the initial PostgreSQL schema managed via `node-pg-migrate` (`migrations/`).

## Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ events : "organizes (organizer_id)"
    users ||--o{ bookings : "places (customer_id)"
    events ||--o{ bookings : "receives (event_id)"

    users {
        uuid id PK
        varchar name
        varchar email
        text password_hash
        varchar role
        timestamptz created_at
        timestamptz updated_at
    }

    events {
        uuid id PK
        uuid organizer_id FK
        varchar title
        text description
        varchar venue
        timestamptz starts_at
        timestamptz ends_at
        integer total_capacity
        integer available_tickets
        varchar status
        timestamptz created_at
        timestamptz updated_at
    }

    bookings {
        uuid id PK
        uuid event_id FK
        uuid customer_id FK
        integer quantity
        varchar status
        timestamptz created_at
    }
```

## Tables & Constraints

### 1. `users`
- **Primary Key:** `id` (`uuid`, default `gen_random_uuid()` via `pgcrypto`).
- **Columns:** `name`, `email`, `password_hash`, `role`, `created_at` (`timestamptz`), `updated_at` (`timestamptz`).
- **Constraints:**
  - `users_role_check`: `role IN ('ORGANIZER', 'CUSTOMER')`.
  - `users_email_lower_idx`: `UNIQUE` index on `LOWER(email)` for case-insensitive email uniqueness.

### 2. `events`
- **Primary Key:** `id` (`uuid`, default `gen_random_uuid()`).
- **Foreign Keys:** `organizer_id` references `users(id)` (`ON DELETE RESTRICT`).
- **Columns:** `title`, `description`, `venue`, `starts_at` (`timestamptz`), `ends_at` (`timestamptz`), `total_capacity`, `available_tickets`, `status` (default `'DRAFT'`), `created_at`, `updated_at`.
- **Constraints:**
  - `events_status_check`: `status IN ('DRAFT', 'PUBLISHED', 'CANCELLED')`.
  - `events_total_capacity_check`: `total_capacity > 0`.
  - `events_available_tickets_check`: `available_tickets >= 0 AND available_tickets <= total_capacity`.
  - `events_time_range_check`: `ends_at > starts_at`.
- **Indexes:** `events_organizer_id_index` on `organizer_id`.

### 3. `bookings`
- **Primary Key:** `id` (`uuid`, default `gen_random_uuid()`).
- **Foreign Keys:**
  - `event_id` references `events(id)` (`ON DELETE RESTRICT`).
  - `customer_id` references `users(id)` (`ON DELETE RESTRICT`).
- **Columns:** `quantity`, `status` (default `'CONFIRMED'`), `created_at` (`timestamptz`).
- **Constraints:**
  - `bookings_quantity_check`: `quantity > 0`.
  - `bookings_status_check`: `status IN ('CONFIRMED', 'CANCELLED')`.
- **Indexes:** `bookings_event_id_index` on `event_id`, `bookings_customer_id_index` on `customer_id`.

## Running Migrations

```powershell
npm run migrate:up
npm run migrate:down
```

---

## Query Indexes & Performance Analysis

Managed in `migrations/1700000000001_create_users.js`, `migrations/1700000000002_create_events.js`, and `migrations/1700000000004_add_query_indexes.js`. Redundant single-column indexes on `bookings(customer_id)` and `bookings(event_id)` were replaced by composite indexes.

### 1. Case-Insensitive User Email Lookup (`users_email_lower_idx`)
- **Definition:** `CREATE UNIQUE INDEX users_email_lower_idx ON users (LOWER(email));`
- **Target Query:** `SELECT id, role, password_hash FROM users WHERE LOWER(email) = LOWER($1)`
- **Column Order:** Single expression `LOWER(email)`.
- **Expected Benefit:** Enforces case-insensitive uniqueness and enables direct `Index Scan` during login/registration.
- **Write Overhead:** Minimal; one B-tree update per `INSERT` or `email` `UPDATE`.

### 2. Organizer Event Listing (`events_organizer_id_index`)
- **Definition:** `CREATE INDEX events_organizer_id_index ON events (organizer_id);`
- **Target Query:** `SELECT id, title, status, starts_at FROM events WHERE organizer_id = $1`
- **Column Order:** Single column `organizer_id`.
- **Expected Benefit:** Avoids sequential scans when an organizer lists their events.
- **Write Overhead:** Low; updated only when events are created or `organizer_id` changes.

### 3. Published Event Browsing Ordered by Start Time (`events_status_starts_at_idx`)
- **Definition:** `CREATE INDEX events_status_starts_at_idx ON events (status, starts_at);`
- **Target Query:** `SELECT id, title, venue, starts_at, available_tickets FROM events WHERE status = 'PUBLISHED' ORDER BY starts_at ASC LIMIT 20`
- **Column Order:** `(status, starts_at)` — equality predicate (`status = 'PUBLISHED'`) first, followed by sort/range column (`starts_at`).
- **Expected Benefit:** Allows an `Index Scan` to filter published events and return them already ordered by `starts_at` without an extra sort step.
- **Write Overhead:** Low-to-moderate; updated on event `INSERT` and when `status` or `starts_at` changes.

### 4. Customer Booking History (`bookings_customer_id_created_at_idx`)
- **Definition:** `CREATE INDEX bookings_customer_id_created_at_idx ON bookings (customer_id, created_at DESC);` (replaces `bookings_customer_id_index`).
- **Target Query:** `SELECT id, event_id, quantity, status, created_at FROM bookings WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 20`
- **Column Order:** `(customer_id, created_at DESC)` — equality filter on `customer_id` first, then `created_at DESC` for recent-first ordering.
- **Expected Benefit:** Serves both `WHERE customer_id = $1` and `ORDER BY created_at DESC` from one index without keeping a redundant single-column `customer_id` index.
- **Write Overhead:** One B-tree entry per booking `INSERT`.

### 5 & 6. Event-Specific Booking Retrieval & Notification Recipient Lookup (`bookings_event_id_status_idx`)
- **Definition:** `CREATE INDEX bookings_event_id_status_idx ON bookings (event_id, status);` (replaces `bookings_event_id_index`).
- **Target Queries:**
  - `SELECT id, customer_id, quantity, status FROM bookings WHERE event_id = $1`
  - `SELECT u.email, b.id AS booking_id FROM bookings b JOIN users u ON u.id = b.customer_id WHERE b.event_id = $1 AND b.status = 'CONFIRMED'`
- **Column Order:** `(event_id, status)` — `event_id` first so the index serves both event-only lookups and `(event_id, status)` notification queries.
- **Expected Benefit:** Supports both access patterns with a single index, avoiding redundant indexes.
- **Write Overhead:** Updated on booking `INSERT` and `status` `UPDATE` (e.g., cancellation).

### `EXPLAIN (ANALYZE, BUFFERS)` Findings (Local `eventra_db`, Empty Tables)
Executed against the local PostgreSQL 19 instance after running `1700000000004_add_query_indexes`:
- **Query 1 (`users_email_lower_idx`):** `Index Scan using users_email_lower_idx on users` (`Execution Time: 0.401 ms`, `Buffers: shared hit=1`).
- **Query 2 (`events_organizer_id_index`):** `Index Scan using events_organizer_id_index on events` (`Execution Time: 0.020 ms`, `Buffers: shared hit=1`).
- **Query 3 (`events_status_starts_at_idx`):** `Limit -> Index Scan using events_status_starts_at_idx on events` (`Execution Time: 0.222 ms`, `Buffers: shared hit=2`).
- **Query 4 (`bookings_customer_id_created_at_idx`):** `Bitmap Index Scan on bookings_customer_id_created_at_idx` + `Bitmap Heap Scan` + `Sort` (`Execution Time: 0.184 ms`, `Buffers: shared hit=5`).
- **Query 5 (`bookings_event_id_status_idx`):** `Bitmap Index Scan on bookings_event_id_status_idx` + `Bitmap Heap Scan` (`Execution Time: 0.043 ms`, `Buffers: shared hit=2`).
- **Query 6 (`bookings_event_id_status_idx`):** `Nested Loop -> Index Scan using bookings_event_id_status_idx on bookings b` (`Execution Time: 0.030 ms`, `Buffers: shared hit=2`).

*Note: These plans were observed on empty tables; actual latency and scan choices (e.g., `Index Scan` vs. `Bitmap Index Scan`) should be re-verified under realistic row counts during performance testing.*

---

## Event Browsing Query Plans & Pagination Analysis

### `EXPLAIN ANALYZE` Results (Local `eventra_db`, Empty Tables)
- **Published event listing:** `Limit -> Index Scan using events_status_starts_at_idx on events` (`Execution Time: 3.817 ms`).
- **Date-range filtering:** `Limit -> Index Scan using events_status_starts_at_idx on events` with `Index Cond: ((status = 'PUBLISHED') AND (starts_at >= ...) AND (starts_at <= ...))` (`Execution Time: 0.368 ms`).
- **Search (`ILIKE`):** `Limit -> Index Scan using events_status_starts_at_idx on events` with `Filter: ((title ~~* '%Summit%') OR (description ~~* '%Summit%') OR (venue ~~* '%Summit%'))` (`Execution Time: 0.045 ms`). Note: leading-wildcard `ILIKE` filters rows after the index scan; if search volume grows, a `pg_trgm` GIN index or full-text `tsvector` index should be considered.
- **Organizer-specific listing:** `Limit -> Sort (created_at DESC) -> Index Scan using events_organizer_id_index` (`Execution Time: 0.721 ms`).

### Offset Pagination Limitations vs. Cursor Pagination
Eventra currently uses `LIMIT / OFFSET` pagination (`page`, `limit <= 100`), which is simple and supports arbitrary page jumps. However:
1. **Linear scan cost:** `OFFSET N` still requires PostgreSQL to scan and discard `N` rows, degrading performance on deep pages.
2. **Page drift:** Concurrent inserts or cancellations between page requests can cause duplicate or skipped items.

**When to switch to cursor (keyset) pagination:** For infinite-scroll public event feeds or high-volume listings, keyset pagination using `(starts_at, id) > ($lastStartsAt, $lastId)` with `events_status_starts_at_idx` provides constant-time ($O(\log N)$) seeks and eliminates page drift.
