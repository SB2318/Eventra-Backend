# Eventra — Production-Oriented Event Booking Backend

**Building a reliable event booking system with concurrency-safe reservations, transactional workflows, background processing, and measurable performance.**

![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-000000?style=flat-square&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=flat-square&logo=redis&logoColor=white)
![BullMQ](https://img.shields.io/badge/BullMQ-FF6B35?style=flat-square)
[![CI](https://github.com/SB2318/Eventra-Backend/actions/workflows/ci.yml/badge.svg)](https://github.com/SB2318/Eventra-Backend/actions/workflows/ci.yml)
![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)

---

## 1. Project Overview

Eventra is a modular-monolith backend for event discovery and ticket booking, engineered to prevent overselling under concurrent load, guarantee reliable asynchronous notifications via a transactional outbox, and provide measurable performance and observability.

- **Live Backend API URL:** https://ultimatehealth.blog/eventra (Health Check: https://ultimatehealth.blog/eventra/health/ready)
- **Live Frontend URL:** https://eventra-frontend-puce.vercel.app/

---

## 2. Functional Requirements

- **User & Role Management:** Customer and Organizer registration, login, and role-based access control (`CUSTOMER`, `ORGANIZER`).
- **Event Management:** Organizers create, list, update, and cancel their own events with capacity and date-range validation.
- **Event Discovery:** Public browsing of `PUBLISHED` events with search, date-range filtering, and pagination.
- **Concurrency-Safe Booking:** Customers reserve tickets atomically without overselling, with persistent `Idempotency-Key` support and single-transaction cancellation.
- **Asynchronous Notifications:** Transactional outbox + BullMQ workers + Resend for booking confirmations and event update notifications.

---

## 3. Architecture Diagram

```mermaid
flowchart LR
    Client["Client (Web / Mobile)"] -->|HTTPS| API["Express API (Modular Monolith)"]

    subgraph Core["Eventra Backend (Node.js / TypeScript)"]
        API --> Auth["Auth & RBAC"]
        API --> Events["Events & Discovery"]
        API --> Bookings["Bookings & Idempotency"]
        Bookings -->|Same TX| Outbox["outbox_events"]
        Events -->|Same TX| Outbox
        Dispatcher["Outbox Dispatcher"] -->|Publish Job| Queue["BullMQ Queues"]
        Worker["BullMQ Workers"] -->|Consume| Queue
    end

    Auth --> PG[("PostgreSQL (Source of Truth)")]
    Events --> PG
    Bookings --> PG
    Outbox --> PG

    API -->|Rate Limit / Cache-Aside| Redis[("Redis")]
    Queue -->|Job State & Retries| Redis
    Worker -->|Send Email| Resend["Resend API"]
```

---

## 4. Technology Choices & Design Decisions

| Decision | Problem | Alternatives Considered | Selected Solution & Trade-offs |
| :--- | :--- | :--- | :--- |
| **Modular Monolith** | Clear domain boundaries without distributed-ops overhead | Microservices; unstructured monolith | Single deployable Node.js process with `auth`, `events`, `bookings`, `outbox`, `workers` modules; supports ACID transactions across modules. |
| **PostgreSQL (`pg` + `node-pg-migrate`)** | Strict inventory consistency & zero overselling | Prisma/ORMs; NoSQL; Redis-only counters | Parameterized SQL with atomic `UPDATE ... WHERE available_tickets >= $1` and `FOR UPDATE` locking; no ORM codegen overhead. |
| **Redis + BullMQ** | Rate limiting, discovery caching, and durable background jobs | In-memory timers; DB polling | Shared sub-millisecond state and persistent job queues with exponential backoff (`attempts: 5`, `1000ms`). |
| **Resend** | Reliable transactional email without managing SMTP | Self-hosted SMTP; AWS SES | Clean TypeScript SDK with `idempotencyKey` support; external SaaS dependency. |

---

## 5. PostgreSQL Schema & Relationships

Managed via `node-pg-migrate` in `migrations/` (see [docs/database.md](docs/database.md)):
- **`users`**: `id` (UUID PK), `name`, `email` (unique `LOWER(email)`), `password_hash`, `role` (`ORGANIZER` | `CUSTOMER`), `created_at`, `updated_at`.
- **`events`**: `id` (UUID PK), `organizer_id` (FK → `users.id`), `title`, `description`, `venue`, `starts_at`, `ends_at` (`ends_at > starts_at`), `total_capacity` (`> 0`), `available_tickets` (`>= 0 AND <= total_capacity`), `status` (`DRAFT` | `PUBLISHED` | `CANCELLED`).
- **`bookings`**: `id` (UUID PK), `event_id` (FK → `events.id`), `customer_id` (FK → `users.id`), `quantity` (`> 0`), `status` (`CONFIRMED` | `CANCELLED`), `created_at`.
- **`idempotency_keys`**: `UNIQUE (user_id, endpoint, idempotency_key)`, `request_hash`, `status` (`IN_PROGRESS` | `COMPLETED`), `response_status`, `response_body`, `expires_at`.
- **`outbox_events`**: `id`, `event_type`, `payload`, `status` (`PENDING` | `DISPATCHED` | `FAILED`), `attempts`, `last_error`, `next_retry_at`, `dispatched_at`.
- **`notification_deliveries`**: `delivery_key` (unique), `recipient_email`, `template_name`, `status` (`PENDING` | `ACCEPTED` | `FAILED`), `provider_message_id`, `attempts`, `last_error`.

---

## 6. Database Setup

See [docs/postgresql-setup.md](docs/postgresql-setup.md) for Windows PostgreSQL 19 setup, `eventra_db` and `eventra_user` creation, and troubleshooting.

---

## 7. Authentication & RBAC

See [docs/auth.md](docs/auth.md):
- Passwords hashed with `bcrypt` (`12` rounds); `password_hash` is never returned.
- `HS256` JWTs signed with `env.JWT_SECRET` (`env.JWT_EXPIRES_IN`, default `15m`).
- `authenticate(env)`, `requireRole(...roles)`, and `requireOwnership(getOwnerId)` protect endpoints.

---

## 8. API Endpoint Documentation

Base path: `/api/v1` (plus `/health/live` and `/health/ready`).

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health/live` | Public | Liveness probe (`200 { status: "ok" }`) |
| `GET` | `/health/ready` | Public | Readiness probe checking PostgreSQL & Redis (`200` / `503`) |
| `GET` | `/api/v1` | Public | API info |
| `POST` | `/api/v1/auth/register` | Public | Register `CUSTOMER` |
| `POST` | `/api/v1/auth/register/organizer` | Public | Register `ORGANIZER` |
| `POST` | `/api/v1/auth/login` | Public | Issue JWT access token |
| `GET` | `/api/v1/auth/me` | Authenticated | Current user profile |
| `POST` | `/api/v1/events` | `ORGANIZER` | Create event (`DRAFT` or `PUBLISHED`) |
| `GET` | `/api/v1/events/mine` | `ORGANIZER` | List organizer's own events |
| `GET` | `/api/v1/events` | Public | List `PUBLISHED` events (search, dates, pagination) |
| `GET` | `/api/v1/events/:id` | Public / Owner | Event details (hides non-published from non-owners) |
| `PATCH` | `/api/v1/events/:id` | `ORGANIZER` (Owner) | Update event & enqueue `EVENT_UPDATED` outbox |
| `POST` | `/api/v1/events/:id/cancel` | `ORGANIZER` (Owner) | Cancel event & its `CONFIRMED` bookings |
| `POST` | `/api/v1/events/:id/bookings` | `CUSTOMER` | Create booking (atomic inventory + `Idempotency-Key`) |
| `GET` | `/api/v1/bookings` | `CUSTOMER` | List customer's bookings |
| `GET` | `/api/v1/bookings/:id` | `CUSTOMER` (Owner) | Get booking details |
| `POST` | `/api/v1/bookings/:id/cancel` | `CUSTOMER` (Owner) | Cancel booking & restore tickets once |

---

## 9. Booking Concurrency Strategy

See [docs/bookings.md](docs/bookings.md). `createBookingWithLock` checks out one `pg` client per transaction and executes an atomic conditional `UPDATE events SET available_tickets = available_tickets - $1 WHERE id = $2 AND status = 'PUBLISHED' AND available_tickets >= $1`. Concurrent transactions serialize on the PostgreSQL row lock, preventing overselling.

---

## 10. Idempotency Implementation

`POST /api/v1/events/:id/bookings` accepts `Idempotency-Key`, scoped to `(user_id, endpoint, idempotency_key)` in `idempotency_keys`. Identical retries replay the stored `201` response; payload mismatches return `409 CONFLICT`.

---

## 11. Transactional Outbox

See [docs/outbox.md](docs/outbox.md). Booking confirmations (`BOOKING_CONFIRMED`) and event updates (`EVENT_UPDATED`) are inserted into `outbox_events` in the same PostgreSQL transaction as the domain write. `src/outbox/outbox.dispatcher.ts` polls with `FOR UPDATE SKIP LOCKED` and publishes to BullMQ with `jobId: outbox-${id}`.

---

## 12. Background Workers & 13. Email Delivery

See [docs/email.md](docs/email.md). Independent BullMQ workers (`src/workers/bookingConfirmation.worker.ts` and `src/workers/eventNotification.worker.ts`) render templates (`src/notifications/email.templates.ts`) and send via Resend (`src/notifications/resend.client.ts`), tracking `PENDING` / `ACCEPTED` / `FAILED` in `notification_deliveries`.

---

## 14. Redis Caching

See [docs/caching.md](docs/caching.md). Cache-aside for `GET /api/v1/events` (`30s` TTL) and `GET /api/v1/events/:id` (`60s` TTL), invalidated on event update/cancellation, with graceful fallback if Redis is unavailable.

---

## 15. Security Practices

See [docs/security.md](docs/security.md): Helmet, explicit CORS (`CORS_ORIGINS`), Redis-backed rate limiting (login, registration, booking), strict Zod schemas (`.strict()`), parameterized SQL, `bcrypt`, `HS256` JWT verification, and redacted Pino logging.

---

## 16. Logging & Monitoring

See [docs/observability.md](docs/observability.md): Pino structured JSON logging (`src/config/logger.ts`) with `requestId` and secret redaction, `MetricsRegistry` (`src/observability/metrics.ts`), and `/health/live` + `/health/ready`.

---

## 17. Migrations & Backups

- **Migrations:** `npm run migrate:up` / `npm run migrate:down` (`node-pg-migrate`).
- **Backups:** Standard PostgreSQL `pg_dump` / `pg_restore` against `eventra_db` (not automated in-repo).

---

## 18. Testing Instructions

```powershell
npm run typecheck
npm run build
npm test
```

Vitest + Supertest suites in `tests/` (`unit`, `auth`, `api`, `db`, `concurrency`, `workers`) passed `6/6` test files (`10/10` tests).

---

## 19. CI/CD Workflow & 20. Deployment

- **CI:** [.github/workflows/ci.yml](.github/workflows/ci.yml) runs `npm ci`, `typecheck`, `build`, `node-pg-migrate up`, and `npm test` against `postgres:17-alpine` and `redis:7-alpine` on `push` and `pull_request` to `main`.
- **Deployment:** Run `npm run build`, `npm run migrate:up`, and `npm start` (`node dist/server.js`) with production environment variables (`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `CORS_ORIGINS`).

---

## 21–24. Performance Results & Comparison (`k6`)

See [docs/performance.md](docs/performance.md) for full `k6 v2.4.0` results on local Windows + PostgreSQL 19 (`totalCapacity: 500`):

| Metric | Baseline (`pool.max = 10`) | After (`pool.max = 20`) | Delta |
| :--- | :--- | :--- | :--- |
| `baseline.js` throughput | `600.35 req/s` (`42,074` reqs) | `507.30 req/s` (`35,555` reqs) | `-15.5%` |
| `baseline.js` p95 latency | `103.13 ms` | `147.09 ms` | `+43.96 ms` |
| `baseline.js` `booking_success` | `500` (0 oversold) | `500` (0 oversold) | `0` |
| `event-updates.js` throughput | `43.73 req/s` (`2,631` reqs) | `41.96 req/s` (`2,521` reqs) | `-4.0%` |
| `event-updates.js` p95 latency | `25.69 ms` | `43.54 ms` | `+17.85 ms` |

---

## 25. Known Limitations & 26. Future Improvements

- **Known Limitations:** Offset pagination (`LIMIT/OFFSET`) degrades on deep pages; `idempotency_keys` 24h rows require periodic cleanup; stateless JWTs cannot be revoked before expiry without a blocklist.
- **Future Improvements:** Keyset/cursor pagination for public feeds, `pg_trgm` GIN index for `ILIKE` search, and a scheduled cleanup job for expired `idempotency_keys`.

---

## 27. AI-Assisted Development Disclosure

Parts of this repository, test suite, and documentation were developed with AI-assisted coding tools and verified against local TypeScript compilation, PostgreSQL 19 migrations, Vitest/Supertest integration tests, and `k6` load tests.
