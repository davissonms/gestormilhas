/**
 * Test factories — small builders for Cliente/Passageiro fixtures used across
 * Phase 2 integration tests. Talk to the raw `prismaBase` (bypass tenant
 * filter) and explicitly pass `tenant_id` so callers don't need a request
 * context.
 */
import type { FastifyInstance } from 'fastify';
import type { Cliente, Tenant, User, Role } from '@prisma/client';
import { prismaBase } from '../../src/lib/prisma.js';
import { hashPassword } from '../../src/lib/password.js';
import { encryptPII } from '../../src/lib/encryption.js';
import { cpfHash } from '../../src/lib/cpf-hash.js';
import { normalizarCPF } from '@gestormilhas/shared';

let _counter = 0;

export async function createTestTenant(
  opts: { slug?: string; nome?: string } = {},
): Promise<Tenant> {
  _counter += 1;
  const slug = opts.slug ?? `tenant-${Date.now()}-${_counter}`;
  return prismaBase.tenant.create({
    data: {
      slug,
      nome: opts.nome ?? `Test Tenant ${_counter}`,
    },
  });
}

export async function createTestUser(opts: {
  tenant_id: string;
  role?: Role;
  email?: string;
  password?: string;
  nome?: string;
}): Promise<User & { passwordPlain: string }> {
  _counter += 1;
  const passwordPlain = opts.password ?? 'TestPassword123!';
  const password_hash = await hashPassword(passwordPlain);
  const email = (opts.email ?? `user-${Date.now()}-${_counter}@test.local`).toLowerCase();
  const user = await prismaBase.user.create({
    data: {
      tenant_id: opts.tenant_id,
      email,
      password_hash,
      nome: opts.nome ?? `Test User ${_counter}`,
      role: opts.role ?? 'admin',
    },
  });
  return Object.assign(user, { passwordPlain });
}

export async function createTestCliente(opts: {
  tenant_id: string;
  created_by?: string | null;
  nome?: string;
  cpf?: string;
  data_nascimento?: Date;
  data_adesao?: Date;
}): Promise<Cliente> {
  _counter += 1;
  const data: any = {
    tenant_id: opts.tenant_id,
    nome: opts.nome ?? `Cliente ${_counter}`,
    data_adesao: opts.data_adesao ?? new Date('2026-01-01'),
    created_by: opts.created_by ?? null,
  };
  if (opts.cpf) {
    const norm = normalizarCPF(opts.cpf);
    data.cpf_enc = await encryptPII(norm);
    data.cpf_hash = cpfHash(opts.cpf);
  }
  if (opts.data_nascimento) {
    data.data_nascimento_enc = await encryptPII(opts.data_nascimento.toISOString());
  }
  return prismaBase.cliente.create({ data });
}

/** Hit POST /auth/login and return access_token. */
export async function loginAndGetToken(
  app: FastifyInstance,
  email: string,
  password: string,
): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password },
  });
  if (res.statusCode !== 200) {
    throw new Error(
      `loginAndGetToken: ${email} → status ${res.statusCode}: ${res.payload}`,
    );
  }
  return res.json().data.access_token as string;
}
