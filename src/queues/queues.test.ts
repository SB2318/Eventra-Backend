import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_CONFIRMATION_DEFAULT_JOB_OPTIONS,
  BOOKING_CONFIRMATION_QUEUE_NAME,
} from './bookingConfirmation.queue.js';
import {
  EVENT_NOTIFICATION_DEFAULT_JOB_OPTIONS,
  EVENT_NOTIFICATION_QUEUE_NAME,
} from './eventNotification.queue.js';

describe('BullMQ queue configurations', () => {
  it('configures booking-confirmation queue with retries, exponential backoff, and retention', () => {
    assert.equal(BOOKING_CONFIRMATION_QUEUE_NAME, 'booking-confirmation');
    assert.equal(BOOKING_CONFIRMATION_DEFAULT_JOB_OPTIONS.attempts, 5);
    assert.deepEqual(BOOKING_CONFIRMATION_DEFAULT_JOB_OPTIONS.backoff, {
      type: 'exponential',
      delay: 1000,
    });
    assert.deepEqual(BOOKING_CONFIRMATION_DEFAULT_JOB_OPTIONS.removeOnComplete, { count: 1000 });
    assert.deepEqual(BOOKING_CONFIRMATION_DEFAULT_JOB_OPTIONS.removeOnFail, { count: 5000 });
  });

  it('configures event-notification queue with retries, exponential backoff, and retention', () => {
    assert.equal(EVENT_NOTIFICATION_QUEUE_NAME, 'event-notification');
    assert.equal(EVENT_NOTIFICATION_DEFAULT_JOB_OPTIONS.attempts, 5);
    assert.deepEqual(EVENT_NOTIFICATION_DEFAULT_JOB_OPTIONS.backoff, {
      type: 'exponential',
      delay: 1000,
    });
    assert.deepEqual(EVENT_NOTIFICATION_DEFAULT_JOB_OPTIONS.removeOnComplete, { count: 1000 });
    assert.deepEqual(EVENT_NOTIFICATION_DEFAULT_JOB_OPTIONS.removeOnFail, { count: 5000 });
  });
});
