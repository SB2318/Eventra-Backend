import { NextFunction, Request, Response } from 'express';
import { Redis } from 'ioredis';
import { AppError } from '../errors/AppError.js';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
  redis?: Redis | null;
  keyGenerator?: (req: Request) => string;
}

const memoryFallback = new Map<string, { count: number; resetAt: number }>();


export function createRateLimiter(options: RateLimitOptions) {
  const windowSeconds = Math.ceil(options.windowMs / 1000);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const clientKey = options.keyGenerator
      ? options.keyGenerator(req)
      : req.ip || 'unknown';
    const key = `rl:${options.keyPrefix}:${clientKey}`;

    try {
      let count: number;
      let ttlSeconds = windowSeconds;

      if (options.redis) {
        count = await options.redis.incr(key);
        if (count === 1) {
          await options.redis.expire(key, windowSeconds);
        } else {
          const ttl = await options.redis.ttl(key);
          if (ttl > 0) ttlSeconds = ttl;
        }
      } else {
        const now = Date.now();
        const entry = memoryFallback.get(key);
        if (!entry || entry.resetAt <= now) {
          count = 1;
          memoryFallback.set(key, { count: 1, resetAt: now + options.windowMs });
        } else {
          entry.count += 1;
          count = entry.count;
          ttlSeconds = Math.ceil((entry.resetAt - now) / 1000);
        }
      }

      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.max - count)));

      if (count > options.max) {
        res.setHeader('Retry-After', String(ttlSeconds));
        return next(new AppError(429, 'BAD_REQUEST', 'Too many requests, please try again later'));
      }

      next();
    } catch {
      // Fail open if Redis errors unexpectedly
      next();
    }
  };
}
