import 'dotenv/config';
import express, { Request, Response } from 'express';
import { parseEnv } from './config/env.js';

const env = parseEnv(process.env);
const app = express();

app.use(express.json());

app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', app: env.APP_NAME });
});

if (require.main === module) {
  app.listen(env.PORT, () => {
    console.log(`${env.APP_NAME} listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
}

export { app, env };
