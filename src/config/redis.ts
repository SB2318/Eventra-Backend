import { Redis } from 'ioredis';
import { Env, parseEnv } from './env.js';

/**
 * Creates a reusable Redis connection configured for both BullMQ queues and workers.
 * `maxRetriesPerRequest: null` is required by BullMQ for blocking worker commands.
 */
export function createRedisConnection(env: Env = parseEnv(process.env)): Redis {
  const redisUrl = env.REDIS_URL || 'redis://localhost:6379';
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });

  client.on('error', (err: Error) => {
    console.error('Redis connection error:', err.message);
  });

  return client;
}

export async function checkRedisConnection(client: Redis): Promise<boolean> {
  const pong = await client.ping();
  return pong === 'PONG';
}

export async function closeRedisConnection(client: Redis): Promise<void> {
  await client.quit();
}
