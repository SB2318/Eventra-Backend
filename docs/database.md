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
