/**
 * Base Prisma client (D-03, D-10).
 *
 * `prismaBase` — un-extended client. Used for:
 *   - migrations / seeds
 *   - audit_logs writes (must bypass tenant filter)
 *   - login (must search users across tenants)
 *   - tests / fixtures
 *
 * The tenant-scoped client (`getPrisma()`) lives in `middleware/tenant.ts` —
 * it wraps this one with `$extends` and pulls tenant_id from AsyncLocalStorage.
 */
import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

export const prismaBase = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});
