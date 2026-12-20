import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { Express, NextFunction, Request, Response, Router } from 'express';
import helmet from 'helmet';
import { Env, parseEnv } from './config/env.js';
import { AppError } from './errors/AppError.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import {
  createBookingsRouter,
  createEventBookingsRouter,
} from './modules/bookings/bookings.routes.js';
import { EventCache } from './modules/events/events.cache.js';
import { createEventsRouter } from './modules/events/events.routes.js';

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
  }
}

export function createApp(
  env: Env = parseEnv(process.env),
  deps?: { eventCache?: EventCache }
): Express {
  const app = express();

  // Request ID correlation
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incomingId = req.header('x-request-id');
    const requestId = incomingId && incomingId.trim() ? incomingId.trim() : randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  });

  // Security headers & explicit CORS origins
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
    })
  );

  // JSON body parsing
  app.use(express.json());

  // Request logging
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      console.log(
        `[${req.requestId ?? '-'}] ${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs}ms`
      );
    });
    next();
  });

  // /api/v1 router
  const apiV1 = Router();
  apiV1.get('/', (_req: Request, res: Response) => {
    res.status(200).json({
      name: env.APP_NAME,
      version: 'v1',
      status: 'ok',
    });
  });

  apiV1.use('/auth', createAuthRouter(env));
  apiV1.use('/events/:id/bookings', createEventBookingsRouter(env));
  apiV1.use('/events', createEventsRouter(env, deps?.eventCache));
  apiV1.use('/bookings', createBookingsRouter(env));

  app.use('/api/v1', apiV1);

  // 404 handler
  app.use((req: Request, _res: Response, next: NextFunction) => {
    next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`));
  });

  // Centralized error handler
  app.use(createErrorHandler(env));

  return app;
}
