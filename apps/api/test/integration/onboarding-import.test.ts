/**
 * POST /api/v1/onboarding/:id/importar (Plan 02-04 Task 2).
 *
 * Covers:
 *  - happy path: form respondido → cliente created + titular + familiares
 *  - M-5: cliente.observacoes does NOT contain programas_declarados text
 *  - re-import blocked (409 INVALID_STATE_TRANSITION) — state machine idempotency
 *  - cpf_hash upsert: pre-existing active cliente with same CPF → UPDATE
 *  - M-6: archived cliente with same CPF → new active cliente coexists
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import {
  createTestTenant,
  createTestUser,
  createTestCliente,
  loginAndGetToken,
} from '../helpers/factories.js';

let app: FastifyInstance;

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ loggerOptions: false });
  await app.ready();
});

afterAll(async () => {
  await prismaBase.$disconnect();
});

const VALID_CPF_A = '52998224725';
const VALID_CPF_B = '11144477735';

async function bootstrap(): Promise<{ tenantId: string; userId: string; token: string }> {
  const t = await createTestTenant();
  const u = await createTestUser({ tenant_id: t.id });
  const token = await loginAndGetToken(app, u.email, u.passwordPlain);
  return { tenantId: t.id, userId: u.id, token };
}

async function createAndSubmit(
  token: string,
  payload: Record<string, unknown>,
): Promise<{ formId: string; formToken: string }> {
  const linkRes = await app.inject({
    method: 'POST',
    url: '/api/v1/onboarding/links',
    headers: { authorization: `Bearer ${token}` },
  });
  const { id, token: formToken } = linkRes.json().data;
  const subRes = await app.inject({
    method: 'POST',
    url: `/api/v1/public/onboarding/${formToken}`,
    payload,
  });
  if (subRes.statusCode !== 200) {
    throw new Error(`submit failed: ${subRes.statusCode} ${subRes.payload}`);
  }
  return { formId: id, formToken };
}

function fullPayload(cpf: string, opts: { passageiros?: unknown[]; programas?: string[] } = {}) {
  return {
    dados_pessoais: {
      nome: 'Ana',
      sobrenome: 'Souza',
      cpf,
      email: 'ana@example.test',
      telefone: '11999999999',
    },
    passaporte: { numero: 'AB123456', validade: null },
    passageiros: opts.passageiros ?? [],
    programas_declarados: opts.programas ?? ['Smiles', 'LATAM Pass'],
    aceite_lgpd: { aceito: true },
  };
}

describe('POST /onboarding/:id/importar', () => {
  it('happy: respondido → cria cliente + titular + familiares', async () => {
    const { tenantId, token } = await bootstrap();
    const { formId } = await createAndSubmit(
      token,
      fullPayload(VALID_CPF_A, {
        passageiros: [
          { nome: 'Mariana', sobrenome: 'Souza', parentesco: 'filha' },
          { nome: 'Joao', sobrenome: 'Souza', parentesco: 'filho' },
        ],
      }),
    );
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${formId}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.created).toBe(true);
    expect(data.passageiros_count).toBe(3); // titular + 2 familiares
    expect(data.programas_declarados_count).toBe(2);

    const passageiros = await prismaBase.passageiro.findMany({
      where: { cliente_id: data.cliente_id, deleted_at: null },
    });
    expect(passageiros).toHaveLength(3);
    expect(passageiros.filter((p) => p.is_titular)).toHaveLength(1);

    const form = await prismaBase.formularioOnboarding.findUnique({ where: { id: formId } });
    expect(form?.status).toBe('importado');
    expect(form?.cliente_id).toBe(data.cliente_id);

    // M-5: observacoes must NOT contain "Programas declarados" nor the program names.
    const cliente = await prismaBase.cliente.findUnique({ where: { id: data.cliente_id } });
    expect(cliente?.observacoes).toBeNull();
    // programas_declarados live in the form respostas JSONB:
    const r = form?.respostas as { programas_declarados?: string[] } | null;
    expect(r?.programas_declarados).toEqual(['Smiles', 'LATAM Pass']);

    // audit row
    const audits = await prismaBase.auditLog.findMany({
      where: { tenant_id: tenantId, action: 'onboarding_imported' },
    });
    expect(audits).toHaveLength(1);
    expect((audits[0]!.payload as any).programas_declarados_count).toBe(2);
  });

  it('re-import same form → 409 INVALID_STATE_TRANSITION (state-machine idempotency)', async () => {
    const { token } = await bootstrap();
    const { formId } = await createAndSubmit(token, fullPayload(VALID_CPF_A));
    await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${formId}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${formId}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().errors[0].code).toBe('INVALID_STATE_TRANSITION');
  });

  it('cpf_hash upsert: pre-existing active cliente with same CPF → UPDATE (no duplicate)', async () => {
    const { tenantId, token } = await bootstrap();
    // pre-create cliente A with same CPF
    const preCliente = await createTestCliente({
      tenant_id: tenantId,
      cpf: VALID_CPF_A,
      nome: 'Ana Preexistente',
    });

    const { formId } = await createAndSubmit(token, fullPayload(VALID_CPF_A));
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${formId}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.created).toBe(false);
    expect(data.cliente_id).toBe(preCliente.id);

    // Only ONE active cliente for this tenant.
    const all = await prismaBase.cliente.findMany({
      where: { tenant_id: tenantId, deleted_at: null },
    });
    expect(all).toHaveLength(1);
  });

  it('M-6 archived coexistence: archived cliente with same CPF → new active cliente created (not resurrected)', async () => {
    const { tenantId, token } = await bootstrap();
    // pre-create archived cliente A with cpf X
    const clienteA = await createTestCliente({
      tenant_id: tenantId,
      cpf: VALID_CPF_A,
      nome: 'Arquivada',
    });
    await prismaBase.cliente.update({
      where: { id: clienteA.id },
      data: { deleted_at: new Date(), deleted_by: null },
    });

    const { formId } = await createAndSubmit(token, fullPayload(VALID_CPF_A));
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${formId}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.created).toBe(true);
    expect(data.cliente_id).not.toBe(clienteA.id);

    // archived cliente A is intact
    const a = await prismaBase.cliente.findUnique({ where: { id: clienteA.id } });
    expect(a?.deleted_at).not.toBeNull();

    // exactly 1 active cliente with that cpf_hash
    const actives = await prismaBase.cliente.findMany({
      where: { tenant_id: tenantId, deleted_at: null },
    });
    expect(actives).toHaveLength(1);
    expect(actives[0]!.id).toBe(data.cliente_id);
  });

  it('idempotency across two distinct forms for same CPF: second form import reuses cliente', async () => {
    const { tenantId, token } = await bootstrap();
    // form 1
    const f1 = await createAndSubmit(token, fullPayload(VALID_CPF_B));
    const r1 = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${f1.formId}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(r1.json().data.created).toBe(true);
    const firstClienteId = r1.json().data.cliente_id;

    // form 2 — same CPF
    const f2 = await createAndSubmit(token, fullPayload(VALID_CPF_B));
    const r2 = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${f2.formId}/importar`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(r2.statusCode).toBe(200);
    expect(r2.json().data.created).toBe(false);
    expect(r2.json().data.cliente_id).toBe(firstClienteId);

    const actives = await prismaBase.cliente.findMany({
      where: { tenant_id: tenantId, deleted_at: null },
    });
    expect(actives).toHaveLength(1);
  });
});
