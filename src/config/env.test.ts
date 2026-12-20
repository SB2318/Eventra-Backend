import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv } from './env.js';

describe('parseEnv', () => {
  it('parses valid required environment variables and applies defaults', () => {
    const env = parseEnv({
      DATABASE_URL: 'postgresql://eventra_user:secret@localhost:5432/eventra_db',
    });

    assert.equal(env.NODE_ENV, 'development');
    assert.equal(env.PORT, 3000);
    assert.equal(env.APP_NAME, 'Eventra');
    assert.equal(env.LOG_LEVEL, 'info');
    assert.equal(env.DATABASE_URL, 'postgresql://eventra_user:secret@localhost:5432/eventra_db');
  });

  it('parses explicit application, Redis, and email configuration', () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      PORT: '8080',
      APP_NAME: 'EventraAPI',
      LOG_LEVEL: 'warn',
      DATABASE_URL: 'postgres://user:pass@db.example.com:5432/eventra',
      REDIS_URL: 'redis://localhost:6379',
      RESEND_API_KEY: 're_test_123',
      EMAIL_FROM: 'noreply@eventra.example',
    });

    assert.equal(env.NODE_ENV, 'production');
    assert.equal(env.PORT, 8080);
    assert.equal(env.APP_NAME, 'EventraAPI');
    assert.equal(env.LOG_LEVEL, 'warn');
    assert.equal(env.REDIS_URL, 'redis://localhost:6379');
    assert.equal(env.RESEND_API_KEY, 're_test_123');
    assert.equal(env.EMAIL_FROM, 'noreply@eventra.example');
  });

  it('fails fast with a readable error when DATABASE_URL is missing', () => {
    assert.throws(
      () => parseEnv({}),
      (err: Error) => {
        assert.match(err.message, /Invalid environment configuration/);
        assert.match(err.message, /DATABASE_URL/);
        return true;
      }
    );
  });

  it('does not expose secret values in validation error messages', () => {
    const secret = 'super_secret_password_123';
    assert.throws(
      () =>
        parseEnv({
          DATABASE_URL: `mysql://user:${secret}@localhost:3306/db`,
          PORT: 'not-a-number',
        }),
      (err: Error) => {
        assert.match(err.message, /DATABASE_URL/);
        assert.match(err.message, /PORT/);
        assert.equal(err.message.includes(secret), false);
        return true;
      }
    );
  });
});
