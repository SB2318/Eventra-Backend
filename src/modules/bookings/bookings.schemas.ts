import { z } from 'zod';

export const createBookingBodySchema = z
  .object({
    quantity: z.coerce.number().int().positive('Quantity must be a positive integer'),
  })
  .strict();

export const listBookingsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100, 'Limit cannot exceed 100').default(20),
  })
  .strict();

export type CreateBookingInput = z.infer<typeof createBookingBodySchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
