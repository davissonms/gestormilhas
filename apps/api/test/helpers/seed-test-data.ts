/**
 * Test seeders: creates 2 tenants (`acme`, `voa`), 1 admin each.
 *   admin@acme.test / TestPassword123!
 *   admin@voa.test  / TestPassword123!
 */
import { prismaBase } from '../../src/lib/prisma.js';
import { hashPassword } from '../../src/lib/password.js';

export interface SeededWorld {
  tenantA: { id: string; slug: string };
  tenantB: { id: string; slug: string };
  adminA: { id: string; email: string };
  adminB: { id: string; email: string };
  passwordPlain: string;
}

export async function seedTwoTenants(): Promise<SeededWorld> {
  const passwordPlain = 'TestPassword123!';
  const hash = await hashPassword(passwordPlain);

  const tenantA = await prismaBase.tenant.create({
    data: { nome: 'Acme Milhas', slug: 'acme' },
  });
  const tenantB = await prismaBase.tenant.create({
    data: { nome: 'Voa Rede', slug: 'voa' },
  });

  const adminA = await prismaBase.user.create({
    data: {
      tenant_id: tenantA.id,
      email: 'admin@acme.test',
      password_hash: hash,
      nome: 'Admin Acme',
      role: 'admin',
    },
  });
  const adminB = await prismaBase.user.create({
    data: {
      tenant_id: tenantB.id,
      email: 'admin@voa.test',
      password_hash: hash,
      nome: 'Admin Voa',
      role: 'admin',
    },
  });

  return {
    tenantA: { id: tenantA.id, slug: tenantA.slug },
    tenantB: { id: tenantB.id, slug: tenantB.slug },
    adminA: { id: adminA.id, email: adminA.email },
    adminB: { id: adminB.id, email: adminB.email },
    passwordPlain,
  };
}
