import { Request, Response, Router } from 'express';
import { Env } from '../../config/env.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { validate } from '../../middleware/validate.js';
import { authenticate, requireRole } from './auth.middleware.js';
import { loginSchema, registerSchema } from './auth.schemas.js';
import {
  getCurrentUser,
  loginUser,
  registerCustomer,
  registerOrganizer,
} from './auth.service.js';

export function createAuthRouter(env: Env): Router {
  const router = Router();

  router.post(
    '/register',
    validate({ body: registerSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const user = await registerCustomer(req.body);
      res.status(201).json({ user });
    })
  );

  router.post(
    '/register/organizer',
    validate({ body: registerSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const user = await registerOrganizer(req.body);
      res.status(201).json({ user });
    })
  );

  router.post(
    '/login',
    validate({ body: loginSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const result = await loginUser(req.body, env);
      res.status(200).json(result);
    })
  );

  router.get(
    '/me',
    authenticate(env),
    asyncHandler(async (req: Request, res: Response) => {
      const user = await getCurrentUser(req.user!.id);
      res.status(200).json({ user });
    })
  );

  router.get(
    '/organizer-only',
    authenticate(env),
    requireRole('ORGANIZER'),
    (_req: Request, res: Response) => {
      res.status(200).json({ ok: true, role: 'ORGANIZER' });
    }
  );

  router.get(
    '/customer-only',
    authenticate(env),
    requireRole('CUSTOMER'),
    (_req: Request, res: Response) => {
      res.status(200).json({ ok: true, role: 'CUSTOMER' });
    }
  );

  return router;
}
