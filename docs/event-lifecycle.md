# Event Lifecycle Rules

## States
- `DRAFT`: Created by an organizer; visible only to the owning organizer (`GET /api/v1/events/mine`, `GET /api/v1/events/:id`).
- `PUBLISHED`: Visible to the public (`GET /api/v1/events`, `GET /api/v1/events/:id`) and eligible for booking.
- `CANCELLED`: Terminal state; cannot be modified or re-cancelled (`409 CONFLICT`).

## Modification Rules (`PATCH /api/v1/events/:id`)
- **Ownership:** Only the owning `ORGANIZER` may update an event (`403 FORBIDDEN` otherwise).
- **Date Validation:** Merged `endsAt` must be strictly after `startsAt` (`400 VALIDATION_ERROR`).
- **Capacity & Existing Bookings:**
  - `confirmedBooked = total_capacity - available_tickets`.
  - `totalCapacity` cannot be reduced below `confirmedBooked` (`409 CONFLICT`).
  - When `totalCapacity` changes, `available_tickets` is recalculated as `newTotalCapacity - confirmedBooked` inside a `FOR UPDATE` transaction.
- **Timestamps:** `updated_at` is updated to `NOW()` on every modification.

## Cancellation Rules (`POST /api/v1/events/:id/cancel`)
- **Ownership:** Only the owning `ORGANIZER` may cancel an event (`403 FORBIDDEN` otherwise).
- **Transactional State Change:** Inside a single PostgreSQL transaction (`FOR UPDATE` on the event row):
  1. Sets `events.status = 'CANCELLED'` and `events.updated_at = NOW()`.
  2. Transitions all `CONFIRMED` bookings for that event to `CANCELLED`.
- Customer notification jobs will be enqueued asynchronously in a later phase.
