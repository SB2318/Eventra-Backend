import 'dotenv/config';

declare const process: {
  env: Record<string, string | undefined>;
};

process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'vitest_jwt_secret_at_least_16_chars';
}
