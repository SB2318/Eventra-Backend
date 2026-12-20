import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodType } from 'zod';

type ValidationIssue = ZodError['issues'][number];

export interface ValidationSchemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const issues: ValidationIssue[] = [];

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        issues.push(...result.error.issues);
      } else {
        req.params = result.data as Request['params'];
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        issues.push(...result.error.issues);
      } else {
        Object.defineProperty(req, 'query', {
          value: result.data,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        issues.push(...result.error.issues);
      } else {
        req.body = result.data;
      }
    }

    if (issues.length > 0) {
      return next(new ZodError(issues));
    }

    next();
  };
}
