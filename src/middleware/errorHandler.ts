import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { Env } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { AppError, ErrorCode } from '../errors/AppError.js';

interface PgErrorLike {
  code?: string;
  constraint?: string;
}

function isPgError(err: unknown): err is PgErrorLike {
  return typeof err === 'object' && err !== null && 'code' in err && typeof (err as PgErrorLike).code === 'string';
}

export function createErrorHandler(env: Env) {
  const logger = createLogger(env);
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = req.requestId;

    let statusCode = 500;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let message = 'Internal server error';
    let details: unknown;

    if (err instanceof AppError) {
      statusCode = err.statusCode;
      code = err.code;
      message = err.message;
      details = err.details;
    } else if (err instanceof ZodError) {
      statusCode = 400;
      code = 'VALIDATION_ERROR';
      message = 'Validation failed';
      details = err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
    } else if (isPgError(err)) {
      if (err.code === '23505') {
        statusCode = 409;
        code = 'CONFLICT';
        message = 'Resource already exists';
      } else if (err.code === '23503') {
        statusCode = 400;
        code = 'BAD_REQUEST';
        message = 'Referenced resource does not exist';
      } else if (err.code === '23514') {
        statusCode = 400;
        code = 'VALIDATION_ERROR';
        message = 'Request violates data integrity constraint';
      }
    }

    if (statusCode >= 500) {
      logger.error({ requestId, code, err }, 'Unhandled application error');
    } else {
      logger.warn({ requestId, code, statusCode }, message);
    }

    const errorPayload: Record<string, unknown> = {
      code,
      message,
      requestId,
    };

    if (details !== undefined) {
      errorPayload.details = details;
    }

    if (env.NODE_ENV !== 'production' && statusCode >= 500 && err instanceof Error && err.stack) {
      errorPayload.stack = err.stack;
    }

    res.status(statusCode).json({ error: errorPayload });
  };
}
