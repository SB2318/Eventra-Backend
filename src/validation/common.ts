import { z } from 'zod';

export const uuidParamSchema = z
  .object({
    id: z.string().uuid('Invalid UUID parameter'),
  })
  .strict();

export const emailSchema = z.string().trim().email('Invalid email format').toLowerCase();

export const paginationQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100, 'Limit cannot exceed 100').default(20),
  })
  .strict();

/**
 * Validates event dates and total capacity.
 * Intentionally excludes server-controlled fields (organizerId, availableTickets, status).
 */
export const createEventSchema = z
  .object({
    title: z.string().trim().min(1).max(255),
    description: z.string().trim().min(1),
    venue: z.string().trim().min(1).max(255),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    totalCapacity: z.coerce.number().int().positive('Total capacity must be positive'),
  })
  .strict()
  .refine((data) => data.endsAt > data.startsAt, {
    message: 'endsAt must be after startsAt',
    path: ['endsAt'],
  });

/**
 * Validates booking ticket quantity.
 * Intentionally excludes server-controlled fields (customerId, status).
 */
export const createBookingSchema = z
  .object({
    quantity: z.coerce.number().int().positive('Quantity must be a positive integer'),
  })
  .strict();
