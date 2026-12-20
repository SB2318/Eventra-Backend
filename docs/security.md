# Security Hardening & Review

## Implemented Controls
1. **Rate Limiting (`src/middleware/rateLimit.ts`):**
   - Redis-backed fixed-window rate limiter with graceful in-memory fallback.
   - Login (`POST /api/v1/auth/login`): `10` requests / 15 minutes per IP.
   - Registration (`POST /api/v1/auth/register`, `/register/organizer`): `10` requests / hour per IP.
   - Booking creation (`POST /api/v1/events/:id/bookings`): `20` requests / minute per authenticated user.
2. **HTTP Security Headers & CORS (`src/app.ts`):**
   - `helmet()` enabled for standard security headers.
   - Explicit `cors({ origin: env.CORS_ORIGINS, credentials: true })` policy.
3. **Mass Assignment & Input Validation:**
   - All Zod schemas use `.strict()`, rejecting unexpected fields (e.g., `role`, `organizerId`, `availableTickets`, `status`).
4. **Safe Error Responses & Logging:**
   - `createErrorHandler` never exposes stack traces in `production` (`NODE_ENV === 'production'`).
   - Request logging records only `[requestId] METHOD URL STATUS DURATIONms`—never `Authorization` headers, passwords, or tokens.
5. **Secrets Management:**
   - `.env` is excluded by `.gitignore`; `.env.example` contains placeholders only.
   - `parseEnv` validates `DATABASE_URL` and `JWT_SECRET` at startup without logging secret values.

## Security Review Summary
- **SQL Injection:** All PostgreSQL queries use parameterized `$1, $2, ...` placeholders.
- **Broken Access Control:** `authenticate` + `requireRole` + `requireOwnership` enforce role and resource ownership (`403 FORBIDDEN`).
- **JWT Handling:** `HS256` algorithm explicitly enforced in `jwt.verify`; expiration validated.
- **Password Storage:** `bcrypt` with `12` salt rounds; `password_hash` is never returned in API responses.
- **Repeated Booking Abuse:** Mitigated by per-user booking throttling, `Idempotency-Key` deduplication, and atomic PostgreSQL `UPDATE ... WHERE available_tickets >= $1`.

## Known Limitations
- Fixed-window rate limiting allows brief bursts at window boundaries; a sliding-window Lua script in Redis can be adopted if stricter smoothing is required.
- Short-lived JWTs (`15m`) are stateless and cannot be individually revoked before expiration without adding a Redis token blocklist.
