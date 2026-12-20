import 'dotenv/config';
import { closeDatabasePool } from './config/database.js';
import { parseEnv } from './config/env.js';
import { createRedisConnection, closeRedisConnection } from './config/redis.js';
import { createGracefulShutdown } from './lifecycle/shutdown.js';
import { createResendEmailSender } from './notifications/resend.client.js';
import { dispatchPendingOutboxEvents } from './outbox/outbox.dispatcher.js';
import { createBookingConfirmationQueue } from './queues/bookingConfirmation.queue.js';
import { createEventNotificationQueue } from './queues/eventNotification.queue.js';
import { createBookingConfirmationWorker } from './workers/bookingConfirmation.worker.js';
import { createEventNotificationWorker } from './workers/eventNotification.worker.js';

const env = parseEnv(process.env);
const redisQueue = createRedisConnection(env);
const redisWorker = createRedisConnection(env);

const bookingQueue = createBookingConfirmationQueue(redisQueue);
const eventQueue = createEventNotificationQueue(redisQueue);
const emailSender = createResendEmailSender(env);

const bookingWorker = createBookingConfirmationWorker(redisWorker, emailSender);
const eventWorker = createEventNotificationWorker(redisWorker, emailSender);

const outboxInterval = setInterval(() => {
  void dispatchPendingOutboxEvents({
    bookingConfirmation: bookingQueue,
    eventNotification: eventQueue,
  }).catch((err) => {
    console.error('Outbox dispatch error:', err);
  });
}, 2000);

const shutdown = createGracefulShutdown(
  [
    {
      name: 'outbox-poller',
      close: async () => {
        clearInterval(outboxInterval);
      },
    },
    { name: 'booking-worker', close: () => bookingWorker.close() },
    { name: 'event-worker', close: () => eventWorker.close() },
    { name: 'booking-queue', close: () => bookingQueue.close() },
    { name: 'event-queue', close: () => eventQueue.close() },
    { name: 'redis-worker', close: () => closeRedisConnection(redisWorker) },
    { name: 'redis-queue', close: () => closeRedisConnection(redisQueue) },
    { name: 'postgresql-pool', close: () => closeDatabasePool() },
  ],
  Number(process.env.SHUTDOWN_TIMEOUT_MS) || 15_000
);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void shutdown().then(() => process.exit(0));
  });
}
