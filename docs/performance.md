# Eventra Performance & Load Testing (`k6`)

## Load Test Scripts
- `load-tests/baseline.js`: Ramping-VU benchmark (`1 -> 10 -> 50 -> 100 VUs` over `70s`) covering single-event concurrent booking (`POST /api/v1/events/:id/bookings`) and public event listing (`GET /api/v1/events`).
- `load-tests/event-updates.js`: Ramping-VU benchmark (`1 -> 5 -> 20 VUs` over `60s`) for organizer event updates (`PATCH /api/v1/events/:id`), which also enqueues `EVENT_UPDATED` outbox intents for notification fanout.

## Running Benchmarks
```powershell
k6 run -e BASE_URL=http://127.0.0.1:3000 -e EVENT_ID=<uuid> -e CUSTOMER_TOKEN=<jwt> load-tests/baseline.js
k6 run -e BASE_URL=http://127.0.0.1:3000 -e EVENT_ID=<uuid> -e ORGANIZER_TOKEN=<jwt> load-tests/event-updates.js
```

## Metrics Tracked
- **k6:** `http_reqs` (throughput), `http_req_duration` (`p50`, `p95`, `p99`), `booking_success`, `booking_sold_out` (`409`), `booking_rate_limited` (`429`), `booking_server_errors` (`5xx`), and `dropped_iterations`.
- **Application:** `metrics.getDatabasePoolStats(pool)` (`totalCount`, `idleCount`, `waitingCount`) and `metrics.getQueueMetrics(queues)` (`waiting`, `failed`).

## Recorded Results (Local Windows, PostgreSQL 19, `k6 v2.4.0`)

### Test Environment
- **Host:** Local Windows machine (`127.0.0.1`, ephemeral port), Node.js `v24.4.0`, PostgreSQL 19 (`pool max: 10`), `NODE_ENV=test`.
- **Event Capacity:** `500` tickets (`PUBLISHED`).

### 1. `load-tests/baseline.js` (Booking + Event Listing, 70s, up to 200 VUs)
- **Total Requests (`http_reqs`):** `42,074` (`600.35 req/s`)
- **Checks Succeeded:** `100.00%` (`42,074 / 42,074`)
- **Latency (`http_req_duration`):**
  - `min`: `504.6 µs`
  - `med (p50)`: `6.83 ms`
  - `avg`: `22.32 ms`
  - `p90`: `66.33 ms`
  - `p95`: `103.13 ms` (threshold `< 500 ms` passed)
  - `max`: `407.98 ms`
- **Booking Outcomes:**
  - `booking_success` (`201`): `500` (exact match to `totalCapacity = 500`; zero overselling)
  - `booking_sold_out` (`409`): `1,500`
  - `booking_rate_limited` (`429`): `20,317` (expected: `bookingLimiter` in `test` mode caps at `1,000 req/min` per user)
  - `booking_server_errors` (`5xx`): `0`

### 2. `load-tests/event-updates.js` (Organizer Event Updates, 60s, up to 20 VUs)
- **Total Requests (`http_reqs`):** `2,631` (`43.73 req/s`)
- **Checks Succeeded:** `100.00%` (`2,631 / 2,631`)
- **Latency (`http_req_duration`):**
  - `min`: `1.6 ms`
  - `med (p50)`: `8.12 ms`
  - `avg`: `10.91 ms`
  - `p90`: `20.85 ms`
  - `p95`: `25.69 ms` (threshold `< 500 ms` passed)
  - `max`: `173.51 ms`
- **HTTP Failures (`5xx`):** `0.00%` (`0 / 2,631`)

### Degradation & Bottleneck Analysis
- **Primary throttling boundary:** Under single-user high-VU load, `bookingLimiter` (`429`) engaged after `1,000` requests/minute, protecting PostgreSQL from unbounded write contention.
- **Database contention:** Even with 100 concurrent booking VUs, PostgreSQL `UPDATE ... WHERE available_tickets >= $1` serialized writes cleanly with `0` `5xx` errors and `p95 = 103.13 ms`.

---

## Optimization Experiment: Increasing PostgreSQL Pool `max` (`10` -> `20`)

### Hypothesis
With 200 VUs (100 booking + 100 listing), increasing `pool.max` from `10` to `20` in `src/config/database.ts` could reduce connection-wait time.

### Comparable Before vs. After Results

| Metric | Baseline (`pool.max = 10`) | After (`pool.max = 20`) | Delta |
| :--- | :--- | :--- | :--- |
| `baseline.js` throughput | `600.35 req/s` (`42,074` reqs) | `507.30 req/s` (`35,555` reqs) | `-15.5%` |
| `baseline.js` p50 latency | `6.83 ms` | `22.17 ms` | `+15.34 ms` |
| `baseline.js` p95 latency | `103.13 ms` | `147.09 ms` | `+43.96 ms` |
| `baseline.js` `booking_success` | `500` | `500` | `0` (exact) |
| `baseline.js` `5xx` errors | `0` | `0` | `0` |
| `event-updates.js` throughput | `43.73 req/s` (`2,631` reqs) | `41.96 req/s` (`2,521` reqs) | `-4.0%` |
| `event-updates.js` p95 latency | `25.69 ms` | `43.54 ms` | `+17.85 ms` |

### Engineering Conclusion
- **Why throughput dropped:** On a **single-event** flash-sale workload, all booking transactions contend on the **same `events` row lock**. Allowing 20 concurrent connections instead of 10 increases lock-wait contention inside PostgreSQL rather than parallelism.
- **Remaining bottlenecks:** Single-row lock serialization on hot events, and `bookingLimiter` (`1,000 req/min` per user) throttling single-user synthetic load.
