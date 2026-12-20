# Eventra — Production-Oriented Event Booking Backend

**Building a reliable event booking system with concurrency-safe reservations, transactional workflows, background processing and measurable performance.**

![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-000000?style=flat-square&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=flat-square&logo=redis&logoColor=white)
![BullMQ](https://img.shields.io/badge/BullMQ-FF6B35?style=flat-square)
[![CI](https://github.com/SB2318/Eventra-Backend/actions/workflows/ci.yml/badge.svg)](https://github.com/SB2318/Eventra-Backend/actions/workflows/ci.yml)
![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)

> **Project status: Work in Progress**

Eventra is a backend engineering project designed to explore how real-world event booking systems handle concurrent requests, limited inventory, asynchronous notifications, database consistency and infrastructure failures.

The objective is not simply to build booking APIs. It is to engineer a backend where correctness, reliability and performance can be tested and demonstrated.

---

## Table of Contents

- [Overview](#overview)
- [Problem Statement](#problem-statement)
- [Project Objectives](#project-objectives)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Core Features](#core-features)
- [Database Design](#database-design)
- [Concurrency Strategy](#concurrency-strategy)
- [Idempotency](#idempotency)
- [Background Processing](#background-processing)
- [Transactional Outbox](#transactional-outbox)
- [Security](#security)
- [Performance Engineering](#performance-engineering)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Testing](#testing)
- [Engineering Acceptance Criteria](#engineering-acceptance-criteria)
- [Deployment](#deployment)
- [Documentation](#documentation)
- [Future Improvements](#future-improvements)

---

## Overview

Eventra is a modular monolith-based event booking backend built using Node.js, TypeScript, Express.js, PostgreSQL and Redis.

It provides separate workflows for customers and event organizers.

Customers can discover events, check ticket availability and create bookings. Organizers can manage events, monitor reservations and communicate updates to registered customers.

The system is designed around an important backend engineering challenge:

**How do you guarantee that available tickets are never oversold when hundreds of customers attempt to book the same event simultaneously?**

Eventra approaches this through PostgreSQL transactions, atomic inventory updates, database constraints and idempotent request handling.

It also explores asynchronous job processing, reliable email delivery, caching, observability and performance benchmarking.

## Problem Statement

A basic event booking API may work correctly when requests arrive sequentially.

However, production systems encounter different challenges:

- Multiple customers attempting to reserve the last available tickets.
- Duplicate requests caused by network failures or client retries.
- Database connections becoming exhausted under load.
- Email notifications failing after a successful booking.
- Stale cached event availability.
- Background jobs failing or being processed more than once.
- Unexpected application restarts during active requests.
- Increasing database latency as booking records grow.

Eventra is designed to address these engineering problems through measurable implementation and testing.

## Project Objectives

1. Build a secure event booking REST API.
2. Prevent ticket overselling under concurrent requests.
3. Maintain consistent booking and inventory records.
4. Protect booking operations against duplicate submissions.
5. Process notifications asynchronously.
6. Recover notification work after infrastructure failures.
7. Improve database and API performance through measurement.
8. Establish automated testing and CI/CD workflows.
9. Document architecture decisions and engineering trade-offs.

## Technology Stack

| Component | Technology | Responsibility |
|---|---|---|
| Runtime | Node.js | Application runtime |
| Language | TypeScript | Type safety |
| Framework | Express.js | REST API |
| Database | PostgreSQL 17 | Persistent storage |
| Database driver | pg | SQL execution |
| Migrations | node-pg-migrate | Schema versioning |
| Cache | Redis | Caching and queue infrastructure |
| Job queue | BullMQ | Asynchronous processing |
| Authentication | JWT | Access authentication |
| Password hashing | bcrypt | Secure password storage |
| Validation | Zod | Request validation |
| Email | Resend | Email delivery |
| Logging | Pino | Structured logging |
| Security | Helmet | HTTP security headers |
| Testing | Vitest, Supertest | Automated testing |
| Load testing | k6 | Performance benchmarking |
| Documentation | OpenAPI / Swagger | API documentation |
| CI/CD | GitHub Actions | Automated quality checks |
| Containerization | Docker | Reproducible environments |

## Architecture

Eventra follows a modular monolith architecture.

The API server and background workers share the same codebase but run as separate processes.

```text
                   CLIENT APPLICATIONS
                           |
                           v
                     EXPRESS API
                           |
                MIDDLEWARE LAYER
          Authentication | RBAC | Zod
              Rate Limiting | Errors
                           |
                           v
                   APPLICATION LAYER
                           |
          +----------------+----------------+
          |                |                |
          v                v                v
        Users            Events          Bookings
          |                |                |
          +----------------+----------------+
                           |
                           v
                      PostgreSQL
                           |
                Transactional Outbox
                           |
                           v
                     OUTBOX WORKER
                           |
                           v
                     Redis / BullMQ
                           |
                           v
                   NOTIFICATION WORKER
                           |
                           v
                     Resend Email API
```

### Architectural principles

- Keep business logic separate from HTTP controllers.
- Use repositories for database operations.
- Use PostgreSQL transactions for critical operations.
- Keep external service calls outside database transactions.
- Process non-critical operations asynchronously.
- Make background jobs retryable and idempotent.
- Scale API and worker processes independently.

## Core Features

### 1. Authentication and authorization

- User registration and login.
- Password hashing with bcrypt.
- JWT-based authentication.
- Role-based authorization.
- Resource ownership validation.
- Protected organizer operations.

Supported roles:

- CUSTOMER
- ORGANIZER

Organizer privileges must be granted through a trusted process rather than accepting arbitrary roles from public registration requests.

### 2. Event management

Organizers can:

- Create events.
- Update event information.
- Publish events.
- Cancel events.
- View event bookings.
- Monitor booking statistics.

Customers can:

- Browse published events.
- Search and filter events.
- View event information.
- Check ticket availability.
- Access their booking history.

### 3. Concurrency-safe booking engine

The booking engine uses atomic PostgreSQL inventory updates.

A booking must succeed only when sufficient tickets are available.

The inventory update and booking insertion happen inside the same transaction.

This prevents competing transactions from successfully reserving the same remaining inventory.

### 4. Idempotent booking requests

Booking requests support idempotency keys to protect against duplicate submissions.

Repeated requests with the same key and equivalent payload should not create multiple bookings.

Conflicting payloads using an existing key must be rejected.

### 5. Asynchronous notifications

BullMQ handles background notification processing.

Planned notification workflows:

- Booking confirmation emails.
- Event update notifications.
- Notification retries.
- Delivery status tracking.
- Batch processing for large recipient lists.

### 6. Redis caching

Redis will be used for:

- Event listing cache.
- Frequently accessed event information.
- Cache invalidation after event updates.
- Rate limiting.
- Background queue infrastructure.

Caching will be introduced after establishing an uncached baseline.

---

## Database Design

PostgreSQL is the primary source of truth.

Initial database entities:

| Table | Responsibility |
|---|---|
| users | Customer and organizer accounts |
| events | Event information and inventory |
| bookings | Customer reservations |
| idempotency_keys | Duplicate request protection |
| outbox_events | Reliable event publishing |
| notification_deliveries | Email delivery tracking |

### Entity relationships

- One organizer can create multiple events.
- One customer can create multiple bookings.
- One event can have multiple bookings.
- Every booking belongs to one customer and one event.
- One outbox event can generate multiple notification deliveries.

### Database engineering

- Foreign key constraints.
- Unique constraints.
- CHECK constraints.
- Composite indexes.
- Connection pooling.
- Version-controlled migrations.
- Backup and restoration procedures.
- Query analysis using `EXPLAIN ANALYZE`.

## Concurrency Strategy

Ticket inventory is a critical consistency boundary.

Consider an event with 100 available tickets and 500 customers attempting to reserve one ticket each.

The expected result is:

- Maximum successful bookings: 100.
- Remaining inventory: 0.
- Additional requests: rejected as unavailable.

The database performs a conditional atomic update:

```sql
UPDATE events
SET available_tickets = available_tickets - $1
WHERE id = $2
  AND status = 'PUBLISHED'
  AND available_tickets >= $1
RETURNING id;
```

If no row is returned, the booking cannot proceed.

The booking record and inventory update are committed together.

This is an essential correctness property that will be verified through concurrency tests.

## Idempotency

Eventra will use idempotency keys for booking operations.

The system will store:

- User ID.
- Idempotency key.
- Request hash.
- Processing status.
- Original response.

The same key and same request should return the original booking result rather than creating another reservation.

A different request payload with the same key should be rejected.

## Background Processing

BullMQ and Redis will handle asynchronous jobs.

Initial job types:

| Job | Responsibility |
|---|---|
| booking-confirmation | Send booking confirmation |
| event-update-notification | Notify affected customers |

Workers will support:

- Configurable retries.
- Exponential backoff.
- Deterministic job IDs.
- Failure tracking.
- Batch processing.
- Graceful shutdown.

## Transactional Outbox

Eventra will implement the transactional outbox pattern to improve reliability between PostgreSQL and Redis.

Problem:

A booking may be committed successfully while Redis becomes unavailable before the notification job is published.

Without a recovery mechanism, the booking exists but the notification may be lost.

Solution:

1. Create the booking.
2. Update ticket inventory.
3. Insert an outbox event.
4. Commit everything in one PostgreSQL transaction.
5. Let a separate dispatcher publish pending events to BullMQ.
6. Track dispatch and delivery status.

This ensures that the notification intent is persisted alongside the business transaction.

Email delivery is not assumed to be exactly once. Duplicate delivery risks will be handled through delivery tracking and provider-supported idempotency.

## Security

Security is part of the application design.

Planned controls:

- JWT authentication.
- bcrypt password hashing.
- Role-based authorization.
- Zod request validation.
- Parameterized SQL queries.
- Helmet security headers.
- Explicit CORS configuration.
- Redis-backed rate limiting.
- Environment-based secrets.
- Database least-privilege roles.
- Centralized error handling.
- Request correlation IDs.

Sensitive information such as passwords, tokens, database credentials and internal stack traces must never be exposed in API responses or logs.

## Performance Engineering

Performance will be evaluated through two separate experiments.

### Baseline implementation

- No Redis caching.
- Initial database queries.
- Initial booking implementation.
- Synchronous notification baseline where applicable.

### Optimized implementation

- PostgreSQL connection pooling.
- Atomic booking transactions.
- Redis caching.
- Query optimization and indexing.
- Idempotency protection.
- Asynchronous notification processing.
- Controlled rate limiting.

### Load testing scenarios

| Scenario | Virtual users | Objective |
|---|---:|---|
| Light | 10 | Initial behaviour |
| Moderate | 50 | Normal concurrency |
| Heavy | 100 | Increased load |
| Stress | 250 | Identify bottlenecks |
| Extreme | 500 | Observe degradation |

These are planned test scenarios, not claimed system capacity.

### Metrics to measure

- Requests per second.
- Successful bookings.
- Sold-out responses.
- HTTP 429 responses.
- HTTP 5xx responses.
- p50 latency.
- p95 latency.
- p99 latency.
- Database connections.
- CPU and memory usage.
- Queue waiting time.

The objective is to compare correctness and performance, not just report a high request-per-second number.

## Project Structure

```text
eventra/
├── src/
│   ├── config/
│   │   ├── database.ts
│   │   ├── redis.ts
│   │   └── env.ts
│   │
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── events/
│   │   ├── bookings/
│   │   └── notifications/
│   │
│   ├── middleware/
│   │   ├── authenticate.ts
│   │   ├── authorize.ts
│   │   ├── validate.ts
│   │   ├── rateLimiter.ts
│   │   └── errorHandler.ts
│   │
│   ├── queues/
│   ├── workers/
│   ├── services/
│   ├── database/
│   │   └── migrations/
│   ├── utils/
│   ├── app.ts
│   └── server.ts
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── concurrency/
│
├── load-tests/
│   ├── baseline.js
│   ├── optimized.js
│   └── event-updates.js
│
├── docs/
│   ├── architecture.md
│   ├── database.md
│   └── performance.md
│
├── .github/
│   └── workflows/
│       └── ci.yml
│
├── .env.example
├── .gitignore
├── docker-compose.yml
├── package.json
└── README.md
```

## Getting Started

### Prerequisites

- Node.js
- npm
- PostgreSQL 17
- Redis
- Git
- Docker (optional)

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/eventra.git

cd eventra
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file using `.env.example` as a reference.

### 4. Start PostgreSQL and Redis

You can use local installations or Docker-based services.

### 5. Run database migrations

```bash
npx node-pg-migrate up
```

### 6. Start the development server

The exact npm scripts will be documented as the application foundation is implemented.

## Environment Variables

Example configuration:

```env
NODE_ENV=development
PORT=4000

DATABASE_URL=postgresql://eventra_user:password@localhost:5432/eventra_db

REDIS_HOST=localhost
REDIS_PORT=6379

JWT_SECRET=replace_with_a_secure_secret
JWT_EXPIRES_IN=15m

RESEND_API_KEY=
EMAIL_FROM=
```

Never commit actual credentials or production secrets.

## Testing

Eventra will use multiple testing layers.

| Test type | Purpose |
|---|---|
| Unit tests | Business logic |
| Integration tests | API and database workflows |
| Concurrency tests | Prevent ticket overselling |
| Idempotency tests | Prevent duplicate bookings |
| Worker tests | Retry and failure handling |
| Load tests | Measure performance |

A successful HTTP response alone does not establish that a workflow is correct.

## Engineering Acceptance Criteria

The project uses 18 engineering requirements as its definition of done.

- [ ] Authentication and authorization
- [ ] Input validation and sanitisation
- [ ] Database indexing and query optimisation
- [ ] Centralized error handling
- [ ] Logging and monitoring
- [ ] Rate limiting and throttling
- [ ] Redis caching
- [ ] Database transactions
- [ ] API versioning
- [ ] Idempotency
- [ ] Retry and timeout strategies
- [ ] Security and secrets management
- [ ] Database migrations and backups
- [ ] Unit and integration testing
- [ ] CI/CD and deployment
- [ ] Health checks
- [ ] Graceful shutdown
- [ ] Technical documentation

**A requirement will only be marked complete after implementation and verification.**

## Deployment

Planned infrastructure:

| Component | Platform |
|---|---|
| API server | Render |
| Background worker | Render |
| PostgreSQL | Neon |
| Redis | Upstash |
| Email delivery | Resend |
| Source control | GitHub |
| CI/CD | GitHub Actions |

The API server and worker will be deployed as separate services.

## Documentation

Additional engineering documentation will cover:

- System architecture.
- Database schema and relationships.
- Transaction and concurrency strategy.
- API contracts.
- Caching decisions.
- Background job lifecycle.
- Performance benchmarks.
- Deployment and recovery procedures.

## Future Improvements

Potential extensions after the core booking system is stable:

- Payment gateway integration.
- Booking expiration and reservation holds.
- Event waitlists.
- Distributed tracing.
- Advanced monitoring dashboards.
- Horizontal scaling experiments.
- Database read replicas.
- Event-driven integrations.

## Engineering Philosophy

Eventra follows one central principle:

**Never consider a backend feature production-ready just because its API returns HTTP 200.**

- Authentication must reject unauthorized access.
- Booking must survive concurrent requests without overselling.
- Notifications must be delivered and failures tracked.
- Caching must handle stale data correctly.
- Backups must be restorable.
- Deployment must pass integration tests.

The goal is to understand, implement and verify the engineering decisions behind a reliable backend system.

---

**Eventra — Engineering reliability beyond CRUD.**

---

## Local CI Verification

Before pushing or opening a pull request, run the same checks as `.github/workflows/ci.yml`:

```powershell
npm ci
npm run typecheck
npm run build
npm run migrate:up
npm test
```
