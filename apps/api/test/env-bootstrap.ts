/**
 * Worker-side env bootstrap. Runs in every test file BEFORE any module-load
 * (Vitest setupFiles), so `src/config/env.ts` sees these values.
 */
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'fatal';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://gestor:gestor_dev@localhost:5433/gestormilhas_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-bytes-minimum-fake-fake-fake';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-bytes-minimum-fake-fake-fake';
process.env.JWT_ACCESS_TTL = '15m';
process.env.JWT_REFRESH_TTL = '7d';
process.env.PII_ENCRYPTION_KEY = Buffer.alloc(32, 0xab).toString('base64');
process.env.CPF_HASH_KEY = Buffer.alloc(32, 0xcd).toString('base64');
process.env.WEB_ORIGIN = 'http://localhost:3000';
process.env.API_PORT = '3099';
