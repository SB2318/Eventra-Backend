# Production Observability

## Structured Logging (Pino)
- Configured in `src/config/logger.ts` with `LOG_LEVEL` and automatic redaction of `authorization`, `cookie`, `password`, `passwordHash`, `token`, and `accessToken`.
- Every HTTP request logs `requestId`, `method`, `url`, `statusCode`, and `durationMs`.
- Application errors (`5xx` via `logger.error`, `4xx` via `logger.warn`) include `requestId` and `code`.

## Health Check Semantics
- `GET /health/live`: Liveness probe. Returns `200 { "status": "ok" }` if the Node.js process is responsive.
- `GET /health/ready`: Readiness probe. Checks PostgreSQL (`SELECT 1`) and Redis (`PING` when configured). Returns `200 { "status": "ready" }` when healthy, or `503 { "status": "unavailable" }` when any dependency is down—without exposing internal hostnames, ports, or error messages publicly.

## Metrics (`src/observability/metrics.ts`)
- `bookingSuccessTotal` / `bookingFailureTotal`: Incremented on booking outcomes.
- `getDatabasePoolStats(pool)`: Reports `totalCount`, `idleCount`, and `waitingCount`.
- `getQueueMetrics(queues)`: Reports `waiting` and `failed` job counts per BullMQ queue.
