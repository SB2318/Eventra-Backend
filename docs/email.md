# Email Notifications (Resend + BullMQ)

## Configuration
Set the following environment variables in `.env`:
- `RESEND_API_KEY`: Your Resend API key.
- `EMAIL_FROM`: Verified sender address (e.g., `notifications@yourdomain.com`).

## Architecture
- **Templates (`src/notifications/email.templates.ts`):** Pure functions separated from business logic.
- **Provider Client (`src/notifications/resend.client.ts`):** Validates recipient email format, sends via Resend SDK, and passes `idempotencyKey` to prevent duplicate provider sends.
- **Delivery Tracking (`notification_deliveries` table):** Tracks `PENDING`, `ACCEPTED` (with `provider_message_id`), and `FAILED` (with `attempts` and `last_error`). Email delivery never runs inside PostgreSQL transactions.
- **Workers:**
  - `src/workers/bookingConfirmation.worker.ts`: Sends booking confirmation after commit.
  - `src/workers/eventNotification.worker.ts`: Queries `CONFIRMED` bookings in batches of `50` (excluding `CANCELLED`) and sends event update emails.

## Provider Acceptance vs. Final Inbox Delivery
Marking a row `ACCEPTED` in `notification_deliveries` means **Resend accepted the API request** and returned a `provider_message_id`. Final delivery to the recipient's inbox happens asynchronously downstream (and can be tracked via Resend webhooks if needed).
