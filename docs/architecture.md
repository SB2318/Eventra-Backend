# Eventra Backend Architecture

> **Status:** Initial architecture specification. No application features, database schemas, or APIs are implemented yet.

Eventra is a production-oriented event booking backend built with **Node.js**, **Express**, **TypeScript**, **PostgreSQL**, **Redis**, **BullMQ**, and **Resend**.

---

## 1. System Architecture Diagram

```mermaid
flowchart LR
    Client["Client (Web / Mobile)"] -->|HTTPS| API["Express API (Modular Monolith)"]

    subgraph Core["Eventra Backend (Node.js / TypeScript)"]
        API --> Auth["Auth & Users"]
        API --> Events["Events & Inventory"]
        API --> Bookings["Bookings & Checkout"]
        API --> Notifications["Notifications"]
        Bookings -->|Enqueue Job| Queue["BullMQ Queue"]
        Worker["BullMQ Worker"] -->|Consume Job| Queue
    end

    Events -->|ACID / Row Locks| PG[("PostgreSQL (Source of Truth)")]
    Bookings -->|ACID / Row Locks| PG
    Auth -->|Users & Roles| PG

    API -->|Rate Limit / Cache| Redis[("Redis")]
    Queue -->|Job State & Retries| Redis

    Worker -->|Send Email| Resend["Resend API"]
```

---

## 2. Functional Requirements

- **User & Role Management**: Registration, authentication, and role-based access control for Event Organizers and Customers.
- **Event Management**: Organizers can create, update, publish, and cancel events, as well as define ticket tiers and capacities.
- **Event Discovery**: Customers can browse and search published events and view real-time ticket availability.
- **Concurrency-Safe Booking**: Customers can reserve and confirm tickets without overselling, even under high concurrent demand.
- **Booking Lifecycle**: Support for pending reservations, confirmations, cancellations, and expiration of unpaid/abandoned holds.
- **Asynchronous Notifications**: Reliable delivery of booking confirmations, cancellations, and event updates via email.

---

## 3. Roles: Event Organizer and Customer

| Role | Responsibilities & Capabilities |
| :--- | :--- |
| **Event Organizer** | Creates and manages events, configures ticket tiers and capacities, publishes/unpublishes events, and views booking/attendance summaries for their own events. |
| **Customer** | Browses published events, checks ticket availability, creates and confirms bookings, views booking history, and cancels eligible bookings. |

---

## 4. Main Application Modules

1. **Auth & Users**: Authentication, session/token handling, and role enforcement (`organizer`, `customer`).
2. **Events & Inventory**: Event CRUD, publishing state, ticket tier definitions, and capacity tracking.
3. **Bookings & Checkout**: Reservation creation, concurrency-safe inventory deduction, confirmation, and cancellation.
4. **Notifications**: Email template rendering and job dispatch for booking/event lifecycle events.
5. **Shared Infrastructure**: Configuration, database/Redis clients, error handling, logging, and health checks.

---

## 5. Modular Monolith Architecture

### Decision
- **The Problem**: We need clear domain boundaries (Auth, Events, Bookings, Notifications) without the operational overhead of distributed services at an early stage.
- **Alternatives Considered**:
  - *Microservices*: Independent services communicating over HTTP/gRPC or a message broker.
  - *Unstructured Monolith*: A single codebase with tightly coupled controllers, services, and database queries.
- **Why Selected**: A modular monolith enforces strict module boundaries (each module owns its domain logic and data access) within a single deployable Node.js process. It supports ACID transactions across modules (e.g., Bookings + Inventory) without distributed transactions.
- **Trade-offs & Limitations**: All modules share the same runtime process and deployment lifecycle; scaling a single hot module independently requires extracting it later.

---

## 6. PostgreSQL as the Source of Truth

### Decision
- **The Problem**: Ticket inventory and booking records require strict consistency, durability, and zero overselling under concurrent requests.
- **Alternatives Considered**:
  - *NoSQL (e.g., MongoDB)*: Flexible schema, but multi-document ACID transactions are heavier and less natural for relational inventory/booking constraints.
  - *Redis-only Inventory*: Fast in-memory counters, but risks data loss on crash/eviction and complicates relational queries and auditing.
- **Why Selected**: PostgreSQL provides full ACID guarantees, foreign-key integrity, `CHECK` constraints (e.g., `available_quantity >= 0`), and row-level locking (`SELECT ... FOR UPDATE`), making it ideal for ticket inventory.
- **Trade-offs & Limitations**: Vertical scaling limits on a single primary writer; high-throughput reads may eventually require read replicas.

---

## 7. Redis Responsibilities

### Decision
- **The Problem**: The system needs fast, ephemeral state for rate limiting, short-lived caching, and background job coordination without overloading PostgreSQL.
- **Alternatives Considered**:
  - *In-memory Node.js state*: Lost on restart and not shared across multiple API instances.
  - *PostgreSQL polling/tables*: Adds unnecessary write/read load to the primary database for transient data.
- **Why Selected**: Redis provides sub-millisecond, shared, in-memory storage for:
  - BullMQ job queues and retry state.
  - API rate limiting and abuse protection.
  - Short-lived read caching (e.g., public event listings) with explicit invalidation.
- **Trade-offs & Limitations**: Data in Redis is treated as ephemeral/derived; PostgreSQL remains the authoritative source of truth.

---

## 8. BullMQ Background Job Architecture

### Decision
- **The Problem**: Tasks like sending emails, expiring unpaid reservations, and generating reports should not block HTTP request/response cycles.
- **Alternatives Considered**:
  - *Synchronous execution in Express handlers*: Increases tail latency and couples booking success to third-party API availability.
  - *In-process `setTimeout` / `node-cron`*: Not durable across restarts and duplicates work across multiple instances.
- **Why Selected**: BullMQ (backed by Redis) provides persistent queues, configurable retries with exponential backoff, dead-letter handling, and delayed jobs (e.g., reservation expiration).
- **Trade-offs & Limitations**: Introduces Redis as a required dependency for background processing and requires running separate worker processes in production.

---

## 9. Real Email Delivery through Resend

### Decision
- **The Problem**: Eventra must reliably deliver transactional emails (booking confirmations, cancellations) without managing SMTP infrastructure.
- **Alternatives Considered**:
  - *Self-hosted SMTP / Nodemailer*: High operational burden for deliverability, IP reputation, and bounce handling.
  - *AWS SES*: Powerful, but requires more boilerplate setup and IAM/sandbox configuration.
- **Why Selected**: Resend offers a clean TypeScript SDK, modern developer experience, and reliable transactional email delivery, invoked asynchronously from BullMQ workers.
- **Trade-offs & Limitations**: External SaaS dependency; requires idempotent job handling so retries do not send duplicate emails.

---

## 10. Booking Concurrency Strategy

### Decision
- **The Problem**: Multiple customers may attempt to book the last remaining tickets for an event simultaneously, risking overselling (race conditions).
- **Alternatives Considered**:
  - *Application-level locks*: Do not work across multiple API instances.
  - *Optimistic locking (version column)*: High retry/failure rate under heavy contention for popular events.
- **Why Selected**: Pessimistic row-level locking (`SELECT ... FOR UPDATE`) inside a PostgreSQL transaction on the target ticket tier/event row, combined with `CHECK (available_quantity >= 0)` and idempotency keys on booking requests.
- **Trade-offs & Limitations**: Row locks serialize concurrent writes to the same ticket tier, which can increase latency during extreme flash-sale spikes.

---

## 11. Deployment Architecture

### Decision
- **The Problem**: The application needs a predictable, scalable deployment topology separating HTTP traffic from background workers.
- **Alternatives Considered**:
  - *Single process running API + Workers*: Background CPU/IO spikes can degrade API response times.
  - *Serverless functions*: Cold starts and connection-pool exhaustion against PostgreSQL.
- **Why Selected**: Containerized deployment (Docker) running:
  - **API Service**: Stateless Express instances behind a load balancer.
  - **Worker Service**: Dedicated BullMQ worker instances consuming background jobs.
  - **Managed PostgreSQL & Redis**: Persistent data and queue state.
- **Trade-offs & Limitations**: Requires managing container orchestration and separate scaling policies for API vs. Worker services.

---

## 12. Performance Testing Strategy

### Decision
- **The Problem**: Concurrency-safe booking and database locking must be validated under realistic load before production.
- **Alternatives Considered**:
  - *Manual testing / unit tests only*: Cannot uncover lock contention, connection-pool exhaustion, or race conditions.
- **Why Selected**: Automated load and contention testing (e.g., `k6` or `Artillery`) targeting:
  - **Flash-sale contention**: Many concurrent users booking the same limited ticket tier (verifying zero overselling).
  - **Steady-state throughput**: Mixed read (event browsing) and write (booking) traffic measuring p95/p99 latency and error rates.
- **Trade-offs & Limitations**: Requires a dedicated staging environment mirroring production database and Redis sizing.
