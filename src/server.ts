import 'dotenv/config';
import { createApp } from './app.js';
import { parseEnv } from './config/env.js';

const env = parseEnv(process.env);
const app = createApp(env);

const server = app.listen(env.PORT, () => {
  console.log(`${env.APP_NAME} listening on port ${env.PORT} (${env.NODE_ENV})`);
});

export { server };
