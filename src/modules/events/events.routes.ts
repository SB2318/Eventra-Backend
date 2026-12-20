import { NextFunction, Request, Response, Router } from 'express';
import { Env } from '../../config/env.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { uuidParamSchema } from '../../validation/common.js';
import { authenticate, requireRole } from '../auth/auth.middleware.js';
import { EventCache } from './events.cache.js';
import {
  createEventController,
  createEventsControllers,
  listOrganizerEventsController,
} from './events.controller.js';
import {
  createEventBodySchema,
  listEventsQuerySchema,
  updateEventBodySchema,
} from './events.schemas.js';

// Populates req.user when a Bearer token is present, without rejecting unauthenticated requests.
 
function optionalAuthenticate(env: Env) {
  const auth = authenticate(env);
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.header('authorization')) {
      return next();
    }
    auth(req, res, next);
  };
}

export function createEventsRouter(env: Env, cache?: EventCache): Router {
  const router = Router();
  const {
    listPublishedEventsController,
    getEventByIdController,
    updateEventController,
    cancelEventController,
  } = createEventsControllers(cache);

  router.post(
    '/',
    authenticate(env),
    requireRole('ORGANIZER'),
    validate({ body: createEventBodySchema }),
    asyncHandler(createEventController)
  );

  router.get(
    '/mine',
    authenticate(env),
    requireRole('ORGANIZER'),
    validate({ query: listEventsQuerySchema }),
    asyncHandler(listOrganizerEventsController)
  );

  router.get(
    '/',
    validate({ query: listEventsQuerySchema }),
    asyncHandler(listPublishedEventsController)
  );

  router.get(
    '/:id',
    optionalAuthenticate(env),
    validate({ params: uuidParamSchema }),
    asyncHandler(getEventByIdController)
  );

  router.patch(
    '/:id',
    authenticate(env),
    requireRole('ORGANIZER'),
    validate({ params: uuidParamSchema, body: updateEventBodySchema }),
    asyncHandler(updateEventController)
  );

  router.post(
    '/:id/cancel',
    authenticate(env),
    requireRole('ORGANIZER'),
    validate({ params: uuidParamSchema }),
    asyncHandler(cancelEventController)
  );

  return router;
}
