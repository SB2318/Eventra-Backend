import { JobsOptions, Queue, QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';

export const EVENT_NOTIFICATION_QUEUE_NAME = 'event-notification';

export interface EventNotificationJobData {
  eventId: string;
  type: 'EVENT_CANCELLED' | 'EVENT_UPDATED';
}

export const EVENT_NOTIFICATION_DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: {
    type: 'exponential',
    delay: 1000,
  },
  removeOnComplete: { count: 1000 },
  removeOnFail: { count: 5000 },
};

export function createEventNotificationQueue(connection: Redis): Queue<EventNotificationJobData> {
  return new Queue<EventNotificationJobData>(EVENT_NOTIFICATION_QUEUE_NAME, {
    connection,
    defaultJobOptions: EVENT_NOTIFICATION_DEFAULT_JOB_OPTIONS,
  });
}

export function attachEventNotificationFailureHandler(queueEvents: QueueEvents): void {
  queueEvents.on('failed', ({ jobId, failedReason }) => {
    console.error(
      `[${EVENT_NOTIFICATION_QUEUE_NAME}] Job ${jobId} failed: ${failedReason}`
    );
  });
}
