/**
 * Vitest globalSetup — boots the test environment.
 *
 * Strategy (per D-29 + executor note: "if testcontainers proves flaky on Node 25,
 * fall back to docker-compose with a dedicated test DB"): we use the existing
 * `gestormilhas-db` Postgres container and a dedicated `gestormilhas_test` DB.
 * The DB is created out-of-band by `pnpm db:up` + manual createdb (documented
 * in 01-03-SUMMARY.md). Migrations are deployed once per Vitest run here.
 *
 * Tests share one Postgres instance; isolation is per-test via `resetDb()` which
 * TRUNCATEs all tenant-scoped tables in dependency order.
 */
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const apiRoot = resolve(__dirname, '..');

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://gestor:gestor_dev@localhost:5433/gestormilhas_test';

const TEST_JWT_ACCESS = 'test-access-secret-32-bytes-minimum-fake-fake-fake';
const TEST_JWT_REFRESH = 'test-refresh-secret-32-bytes-minimum-fake-fake-fake';
const TEST_PII_KEY = Buffer.alloc(32, 0xab).toString('base64');
const TEST_CPF_HASH_KEY = Buffer.alloc(32, 0xcd).toString('base64');

export default async function (): Promise<() => Promise<void>> {
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'silent';
  process.env.DATABASE_URL = TEST_DB_URL;
  process.env.JWT_ACCESS_SECRET = TEST_JWT_ACCESS;
  process.env.JWT_REFRESH_SECRET = TEST_JWT_REFRESH;
  process.env.JWT_ACCESS_TTL = '15m';
  process.env.JWT_REFRESH_TTL = '7d';
  process.env.PII_ENCRYPTION_KEY = TEST_PII_KEY;
  process.env.CPF_HASH_KEY = TEST_CPF_HASH_KEY;
  process.env.WEB_ORIGIN = 'http://localhost:3000';
  process.env.API_PORT = '0';

  // Apply migrations (idempotent — Prisma skips already-applied ones).
  try {
    execSync('pnpm exec prisma migrate deploy', {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: TEST_DB_URL },
      stdio: 'pipe',
    });
  } catch (err: any) {
    // eslint-disable-next-line no-console
    console.error('Test DB migrate failed — is the test DB created?', err?.stderr?.toString?.());
    throw err;
  }

  return async () => {
    /* teardown noop — DB persists across runs */
  };
}
