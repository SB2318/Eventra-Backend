import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';
import { UserRole } from './auth.service.js';

export interface AuthenticatedUser {
  id: string;
  role: UserRole;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthenticatedUser;
  }
}

interface JwtPayload {
  sub?: string;
  role?: UserRole;
}

export function authenticate(env: Env) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid authorization header'));
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Missing access token'));
    }

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ['HS256'],
      }) as JwtPayload;

      if (!decoded.sub || (decoded.role !== 'ORGANIZER' && decoded.role !== 'CUSTOMER')) {
        return next(new AppError(401, 'UNAUTHORIZED', 'Invalid token payload'));
      }

      req.user = {
        id: decoded.sub,
        role: decoded.role,
      };
      next();
    } catch {
      next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired access token'));
    }
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
    }

    next();
  };
}

export function requireOwnership(getOwnerId: (req: Request) => Promise<string | null>) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      }

      const ownerId = await getOwnerId(req);
      if (!ownerId) {
        return next(new AppError(404, 'NOT_FOUND', 'Resource not found'));
      }

      if (ownerId !== req.user.id) {
        return next(new AppError(403, 'FORBIDDEN', 'You do not own this resource'));
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
