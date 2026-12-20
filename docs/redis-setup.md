# Local Redis & BullMQ Setup

Eventra uses **Redis** and **BullMQ** for background job queues (`booking-confirmation` and `event-notification`).

## Local Redis on Windows
1. **Docker (Recommended):**
   ```powershell
   docker run -d --name eventra-redis -p 6379:6379 redis:7-alpine
   ```
2. **Verify Redis is running:**
   ```powershell
   docker exec -it eventra-redis redis-cli ping
   # Expected output: PONG
   ```
3. **Environment Variable:**
   Set `REDIS_URL=redis://localhost:6379` in `.env`.

## Queue Configuration
- **Connection (`src/config/redis.ts`):** Uses `maxRetriesPerRequest: null` and `enableReadyCheck: true` so both API producers and BullMQ workers can share the same Redis configuration.
- **Retry & Backoff:** `attempts: 5` with `exponential` backoff starting at `1000ms`.
- **Job Retention:** `removeOnComplete: { count: 1000 }` and `removeOnFail: { count: 5000 }`.
