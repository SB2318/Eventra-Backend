import { JobsOptions, Queue, QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';

export const BOOKING_CONFIRMATION_QUEUE_NAME = 'booking-confirmation';

export interface BookingConfirmationJobData {
  bookingId: string;
  customerId: string;
  eventId: string;
  quantity: number;
}

export const BOOKING_CONFIRMATION_DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: {
    type: 'exponential',
    delay: 1000,
  },
  removeOnComplete: { count: 1000 },
  removeOnFail: { count: 5000 },
};

export function createBookingConfirmationQueue(connection: Redis): Queue<BookingConfirmationJobData> {
  return new Queue<BookingConfirmationJobData>(BOOKING_CONFIRMATION_QUEUE_NAME, {
    connection,
    defaultJobOptions: BOOKING_CONFIRMATION_DEFAULT_JOB_OPTIONS,
  });
}

export function attachBookingConfirmationFailureHandler(queueEvents: QueueEvents): void {
  queueEvents.on('failed', ({ jobId, failedReason }) => {
    console.error(
      `[${BOOKING_CONFIRMATION_QUEUE_NAME}] Job ${jobId} failed: ${failedReason}`
    );
  });
}
