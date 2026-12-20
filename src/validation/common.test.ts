import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBookingSchema,
  createEventSchema,
  emailSchema,
  paginationQuerySchema,
  uuidParamSchema,
} from './common.js';

describe('Common validation schemas', () => {
  it('validates UUID parameters and rejects non-UUIDs', () => {
    assert.equal(uuidParamSchema.safeParse({ id: '550e8400-e29b-41d4-a716-446655440000' }).success, true);
    assert.equal(uuidParamSchema.safeParse({ id: 'not-a-uuid' }).success, false);
  });

  it('normalizes valid emails and rejects invalid formats', () => {
    const valid = emailSchema.safeParse('  Alice@Example.COM ');
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(valid.data, 'alice@example.com');
    }
    assert.equal(emailSchema.safeParse('not-an-email').success, false);
  });

  it('enforces pagination limits and rejects unexpected query keys', () => {
    const valid = paginationQuerySchema.safeParse({ page: '2', limit: '50' });
    assert.equal(valid.success, true);
    assert.equal(paginationQuerySchema.safeParse({ limit: '101' }).success, false);
    assert.equal(paginationQuerySchema.safeParse({ role: 'ORGANIZER' }).success, false);
  });

  it('rejects invalid event dates and client-supplied server fields', () => {
    const invalidDates = createEventSchema.safeParse({
      title: 'Conf',
      description: 'Tech conf',
      venue: 'Hall A',
      startsAt: '2026-12-21T12:00:00Z',
      endsAt: '2026-12-21T10:00:00Z',
      totalCapacity: 100,
    });
    assert.equal(invalidDates.success, false);

    const extraField = createEventSchema.safeParse({
      title: 'Conf',
      description: 'Tech conf',
      venue: 'Hall A',
      startsAt: '2026-12-21T10:00:00Z',
      endsAt: '2026-12-21T12:00:00Z',
      totalCapacity: 100,
      availableTickets: 999,
    });
    assert.equal(extraField.success, false);
  });

  it('rejects non-positive booking quantities and client-supplied status', () => {
    assert.equal(createBookingSchema.safeParse({ quantity: 2 }).success, true);
    assert.equal(createBookingSchema.safeParse({ quantity: 0 }).success, false);
    assert.equal(createBookingSchema.safeParse({ quantity: 1, status: 'CONFIRMED' }).success, false);
  });
});
