import { z } from 'zod';

export const createEventBodySchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(255),
    description: z.string().trim().min(1, 'Description is required'),
    venue: z.string().trim().min(1, 'Venue is required').max(255),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    totalCapacity: z.coerce.number().int().positive('Total capacity must be positive'),
    status: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'),
  })
  .strict()
  .refine((data) => data.endsAt > data.startsAt, {
    message: 'endsAt must be after startsAt',
    path: ['endsAt'],
  });

export const listEventsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100, 'Limit cannot exceed 100').default(20),
    search: z.string().trim().min(1).max(100).optional(),
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
  })
  .strict()
  .refine(
    (data) => !data.fromDate || !data.toDate || data.toDate >= data.fromDate,
    {
      message: 'toDate must be greater than or equal to fromDate',
      path: ['toDate'],
    }
  );

export const updateEventBodySchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().min(1).optional(),
    venue: z.string().trim().min(1).max(255).optional(),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
    totalCapacity: z.coerce.number().int().positive('Total capacity must be positive').optional(),
    status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })
  .refine((data) => !data.startsAt || !data.endsAt || data.endsAt > data.startsAt, {
    message: 'endsAt must be after startsAt',
    path: ['endsAt'],
  });

export type CreateEventInput = z.infer<typeof createEventBodySchema>;
export type UpdateEventInput = z.infer<typeof updateEventBodySchema>;
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
