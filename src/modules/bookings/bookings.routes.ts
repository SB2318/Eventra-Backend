import { Router } from 'express';
import { Env } from '../../config/env.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { uuidParamSchema } from '../../validation/common.js';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import {
  cancelCustomerBookingController,
  createBookingController,
  getCustomerBookingByIdController,
  listCustomerBookingsController,
} from './bookings.controller.js';
import { createBookingBodySchema, listBookingsQuerySchema } from './bookings.schemas.js';

export function createBookingsRouter(env: Env): Router {
  const router = Router();

  router.get(
    '/',
    authenticate(env),
    requireRole('CUSTOMER'),
    validate({ query: listBookingsQuerySchema }),
    asyncHandler(listCustomerBookingsController)
  );

  router.get(
    '/:id',
    authenticate(env),
    requireRole('CUSTOMER'),
    validate({ params: uuidParamSchema }),
    asyncHandler(getCustomerBookingByIdController)
  );

  router.post(
    '/:id/cancel',
    authenticate(env),
    requireRole('CUSTOMER'),
    validate({ params: uuidParamSchema }),
    asyncHandler(cancelCustomerBookingController)
  );

  return router;
}

export function createEventBookingsRouter(env: Env): Router {
  const router = Router({ mergeParams: true });

  router.post(
    '/',
    authenticate(env),
    requireRole('CUSTOMER'),
    validate({ params: uuidParamSchema, body: createBookingBodySchema }),
    asyncHandler(createBookingController)
  );

  return router;
}
