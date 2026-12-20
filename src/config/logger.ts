import pino from 'pino';
import { Env } from './env.js';

export function createLogger(env?: Partial<Env>) {
  const level = env?.LOG_LEVEL ?? process.env.LOG_LEVEL ?? 'info';
  const nodeEnv = env?.NODE_ENV ?? process.env.NODE_ENV ?? 'development';

  return pino({
    level,
    enabled: nodeEnv !== 'test',
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'password',
        'passwordHash',
        'token',
        'accessToken',
        '*.password',
        '*.token',
      ],
      censor: '[REDACTED]',
    },
  });
}
