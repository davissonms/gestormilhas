/**
 * Per-test isolation: TRUNCATE tenant-scoped tables (and tenants themselves)
 * in dependency order. Faster than a transactional rollback because we share
 * one Postgres connection across the whole Vitest run (singleFork: true).
 */
import { prismaBase } from '../../src/lib/prisma.js';

export async function resetDb(): Promise<void> {
  await prismaBase.$executeRawUnsafe(
    `TRUNCATE TABLE "formularios_onboarding", "passageiros", "clientes", "refresh_tokens", "audit_logs", "users", "tenants" RESTART IDENTITY CASCADE`,
  );
}

export { prismaBase };
