/**
 * Idempotent Prisma seed (D-31).
 *
 * Re-running this script MUST NOT throw — every write is upsert-shaped:
 *   - Tenants: `upsert` by unique slug.
 *   - Users: `findFirst` then `update` / `create` (composite uniqueness on
 *     `(tenant_id, LOWER(email))` is enforced by a partial functional index
 *     — Prisma doesn't expose it as a model unique key, so we emulate upsert).
 *
 * Outputs a summary table at the end + a DEV-ONLY credentials reminder.
 *
 * Usage:
 *   pnpm db:seed          # from repo root
 *   pnpm --filter @gestormilhas/api db:seed
 */
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/password.js';
import { SEED_TENANTS, SEED_USERS } from './seed-data.js';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  // 1. Tenants — upsert by slug.
  for (const t of SEED_TENANTS) {
    await prisma.tenant.upsert({
      where: { slug: t.slug },
      update: { nome: t.nome, timezone: t.timezone },
      create: { slug: t.slug, nome: t.nome, timezone: t.timezone },
    });
  }

  // 2. Users — emulate upsert via findFirst (composite uniqueness lives in a
  //    partial functional index, not visible to Prisma model unique keys).
  for (const u of SEED_USERS) {
    const tenant = await prisma.tenant.findUnique({ where: { slug: u.tenant_slug } });
    if (!tenant) {
      throw new Error(`Tenant slug "${u.tenant_slug}" not seeded — order error.`);
    }
    const existing = await prisma.user.findFirst({
      where: {
        tenant_id: tenant.id,
        email: u.email.toLowerCase(),
        deleted_at: null,
      },
    });
    const password_hash = await hashPassword(u.password_plain);
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          nome: u.nome,
          role: u.role,
          ativo: true,
          // Refresh hash so a credential rotation here is reflected on re-seed.
          password_hash,
        },
      });
    } else {
      await prisma.user.create({
        data: {
          tenant_id: tenant.id,
          email: u.email.toLowerCase(),
          nome: u.nome,
          role: u.role,
          password_hash,
          ativo: true,
        },
      });
    }
  }

  // 3. Summary.
  const tenantCount = await prisma.tenant.count();
  const userCount = await prisma.user.count({ where: { deleted_at: null } });

  /* eslint-disable no-console */
  console.log('\n=== Seed complete ===');
  console.log(`Tenants in DB: ${tenantCount}`);
  console.log(`Users in DB:   ${userCount}`);
  console.log('\nSeeded credentials (DEV / TEST ONLY — rotate before prod):');
  for (const u of SEED_USERS) {
    console.log(`  ${u.email}  /  ${u.password_plain}   (tenant: ${u.tenant_slug}, role: ${u.role})`);
  }
  console.log('');
  /* eslint-enable no-console */
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
