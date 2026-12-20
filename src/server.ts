import 'dotenv/config';
import { createApp } from './app.js';
import { closeDatabasePool } from './config/database.js';
import { parseEnv } from './config/env.js';
import { createGracefulShutdown } from './lifecycle/shutdown.js';

const env = parseEnv(process.env);
const app = createApp(env);

const server = app.listen(env.PORT, () => {
  console.log(`${env.APP_NAME} listening on port ${env.PORT} (${env.NODE_ENV})`);
});

const shutdown = createGracefulShutdown(
  [
    {
      name: 'http-server',
      close: () =>
        new Promise<void>((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        }),
    },
    {
      name: 'postgresql-pool',
      close: () => closeDatabasePool(),
    },
  ],
  Number(process.env.SHUTDOWN_TIMEOUT_MS) || 10_000
);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void shutdown().then(() => process.exit(0));
  });
}

export { server, shutdown };
