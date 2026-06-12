/**
 * Canonical seed data for GestorMilhas Phase 1 (D-31).
 *
 * ⚠️  DEV / TEST ONLY — passwords are weak (`changeme`) and emails use the
 * reserved `.test` TLD. Production tenants must rotate these BEFORE go-live.
 *
 * Two tenants are seeded so cross-tenant isolation can be exercised end-to-end
 * (cross-tenant-block.test.ts + walking-skeleton smoke).
 */

export interface SeedTenant {
  slug: string;
  nome: string;
  timezone: string;
}

export interface SeedUser {
  tenant_slug: string;
  email: string;
  nome: string;
  password_plain: string;
  role: 'admin' | 'operador';
}

export const SEED_TENANTS: ReadonlyArray<SeedTenant> = [
  { slug: 'acme-milhas', nome: 'Acme Milhas', timezone: 'America/Sao_Paulo' },
  { slug: 'voa-rede', nome: 'Voa Rede', timezone: 'America/Sao_Paulo' },
];

export const SEED_USERS: ReadonlyArray<SeedUser> = [
  {
    tenant_slug: 'acme-milhas',
    email: 'admin@acme-milhas.test',
    nome: 'Admin Acme',
    password_plain: 'changeme',
    role: 'admin',
  },
  {
    tenant_slug: 'voa-rede',
    email: 'admin@voa-rede.test',
    nome: 'Admin Voa',
    password_plain: 'changeme',
    role: 'admin',
  },
];
