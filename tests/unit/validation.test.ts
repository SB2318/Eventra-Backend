import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import {
  createBookingSchema,
  createEventSchema,
  emailSchema,
  paginationQuerySchema,
  uuidParamSchema,
} from '../../src/validation/common.js';

describe('Unit: Environment & Validation Schemas', () => {
  it('validates required env vars and redacts secrets on error', () => {
    const secret = 'my_super_secret_123';
    expect(() => parseEnv({ DATABASE_URL: `mysql://u:${secret}@localhost/db` })).toThrow(
      /Invalid environment configuration/
    );
    try {
      parseEnv({ DATABASE_URL: `mysql://u:${secret}@localhost/db` });
    } catch (err) {
      expect((err as Error).message).not.toContain(secret);
    }
  });

  it('validates UUIDs, emails, pagination limits, and strict schemas', () => {
    expect(uuidParamSchema.safeParse({ id: '550e8400-e29b-41d4-a716-446655440000' }).success).toBe(true);
    expect(uuidParamSchema.safeParse({ id: 'bad-id' }).success).toBe(false);
    expect(emailSchema.parse('  User@Example.COM ')).toBe('user@example.com');
    expect(paginationQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(createBookingSchema.safeParse({ quantity: 2, status: 'CONFIRMED' }).success).toBe(false);
    expect(
      createEventSchema.safeParse({
        title: 'T',
        description: 'D',
        venue: 'V',
        startsAt: '2027-01-02T12:00:00Z',
        endsAt: '2027-01-02T10:00:00Z',
        totalCapacity: 10,
      }).success
    ).toBe(false);
  });
});
