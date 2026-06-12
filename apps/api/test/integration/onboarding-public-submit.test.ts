/**
 * Public onboarding GET schema + POST submit (Plan 02-04 Task 3).
 *
 * Covers:
 *  - GET schema returns tenant_nome + form schema
 *  - 404 for invalid token; 410 for importado/descartado
 *  - happy submit: status=respondido, LGPD captured SERVER-SIDE
 *  - anti-forgery: body's lgpd_aceite_em / lgpd_aceite_ip ignored
 *  - replay → 410 FORM_GONE
 *  - missing aceite_lgpd → 400 LGPD_REQUIRED
 *  - invalid CPF → 400 INVALID_CPF
 *  - M-4: memory-stream pino capture, no plaintext CPF or respostas leak
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import {
  createTestTenant,
  createTestUser,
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

const VALID_CPF = '52998224725';
const INVALID_CPF = '11111111111';

async function bootstrap(opts: { tenantNome?: string } = {}): Promise<{
  tenantId: string;
  token: string;
}> {
  const t = await createTestTenant({ nome: opts.tenantNome });
  const u = await createTestUser({ tenant_id: t.id });
  const tok = await loginAndGetToken(app, u.email, u.passwordPlain);
  return { tenantId: t.id, token: tok };
}

async function createLink(authToken: string): Promise<{ id: string; token: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/onboarding/links',
    headers: { authorization: `Bearer ${authToken}` },
  });
  const d = res.json().data;
  return { id: d.id, token: d.token };
}

function payload(opts: { cpf?: string; aceite?: any; extras?: Record<string, unknown> } = {}) {
  return {
    dados_pessoais: {
      nome: 'Ana',
      sobrenome: 'Souza',
      cpf: opts.cpf ?? VALID_CPF,
    },
    passageiros: [],
    programas_declarados: [],
    aceite_lgpd: opts.aceite ?? { aceito: true },
    ...(opts.extras ?? {}),
  };
}

describe('GET /api/v1/public/onboarding/:token', () => {
  it('NO auth required: returns tenant_nome + schema for status=enviado', async () => {
    const { token } = await bootstrap({ tenantNome: 'Agencia Acme' });
    const link = await createLink(token);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/public/onboarding/${link.token}`,
    });
    expect(res.statusCode).toBe(200);
    const d = res.json().data;
    expect(d.tenant_nome).toBe('Agencia Acme');
    expect(d.status).toBe('enviado');
    expect(d.schema.version).toBe(1);
  });

  it('404 FORM_NOT_FOUND for invalid token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/public/onboarding/nonexistent-token-xxx',
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().errors[0].code).toBe('FORM_NOT_FOUND');
  });

  it('410 FORM_GONE when descartado', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/${link.id}/descartar`,
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/public/onboarding/${link.token}`,
    });
    expect(res.statusCode).toBe(410);
    expect(res.json().errors[0].code).toBe('FORM_GONE');
  });
});

describe('POST /api/v1/public/onboarding/:token', () => {
  it('happy submit: status→respondido, LGPD captured server-side', async () => {
    const { tenantId, token } = await bootstrap();
    const link = await createLink(token);
    const beforeStart = new Date(Date.now() - 1000);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${link.token}`,
      payload: payload(),
      headers: { 'user-agent': 'TestUA/1.0' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.ok).toBe(true);

    const row = await prismaBase.formularioOnboarding.findUnique({ where: { id: link.id } });
    expect(row?.status).toBe('respondido');
    expect(row?.lgpd_aceite_em).not.toBeNull();
    expect(row!.lgpd_aceite_em!.getTime()).toBeGreaterThan(beforeStart.getTime());
    expect(row?.lgpd_aceite_ip).toBeTruthy();
    expect(row?.lgpd_aceite_user_agent).toBe('TestUA/1.0');

    const audits = await prismaBase.auditLog.findMany({
      where: { tenant_id: tenantId, action: 'onboarding_submitted' },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]!.user_id).toBeNull();
  });

  it('anti-forgery: body lgpd_aceite_em/ip ignored — server timestamps win', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    const startTime = Date.now();
    await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${link.token}`,
      payload: payload({
        extras: {
          lgpd_aceite_em: '2020-01-01T00:00:00.000Z',
          lgpd_aceite_ip: '1.2.3.4',
          lgpd_aceite_user_agent: 'EvilForge/9.9',
        },
      }),
      headers: { 'user-agent': 'LegitUA/1.0' },
    });
    const row = await prismaBase.formularioOnboarding.findUnique({ where: { id: link.id } });
    expect(row!.lgpd_aceite_em!.getTime()).toBeGreaterThanOrEqual(startTime);
    expect(row?.lgpd_aceite_ip).not.toBe('1.2.3.4');
    expect(row?.lgpd_aceite_user_agent).toBe('LegitUA/1.0');
  });

  it('replay → 410 FORM_GONE', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${link.token}`,
      payload: payload(),
    });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${link.token}`,
      payload: payload(),
    });
    expect(res.statusCode).toBe(410);
    expect(res.json().errors[0].code).toBe('FORM_GONE');
  });

  it('missing aceite_lgpd → 400 LGPD_REQUIRED', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    const body = payload();
    delete (body as any).aceite_lgpd;
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${link.token}`,
      payload: body,
    });
    expect(res.statusCode).toBe(400);
    const codes = res.json().errors.map((e: any) => e.code);
    expect(codes).toContain('LGPD_REQUIRED');
  });

  it('aceite_lgpd.aceito=false → 400 LGPD_REQUIRED', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${link.token}`,
      payload: payload({ aceite: { aceito: false } }),
    });
    expect(res.statusCode).toBe(400);
    const codes = res.json().errors.map((e: any) => e.code);
    expect(codes).toContain('LGPD_REQUIRED');
  });

  it('invalid CPF → 400 INVALID_CPF', async () => {
    const { token } = await bootstrap();
    const link = await createLink(token);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/public/onboarding/${link.token}`,
      payload: payload({ cpf: INVALID_CPF }),
    });
    expect(res.statusCode).toBe(400);
    const codes = res.json().errors.map((e: any) => e.code);
    expect(codes).toContain('INVALID_CPF');
  });

  it('M-4 redaction regression: no plaintext CPF or respostas in pino logs', async () => {
    const captured: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        captured.push(chunk.toString('utf8'));
        cb();
      },
    });
    // Custom app with logger piped to our memory stream.
    const customApp = await buildApp({ loggerStream: stream });
    await customApp.ready();
    try {
      const t = await createTestTenant();
      const u = await createTestUser({ tenant_id: t.id });
      const authTok = await loginAndGetToken(customApp, u.email, u.passwordPlain);
      const linkRes = await customApp.inject({
        method: 'POST',
        url: '/api/v1/onboarding/links',
        headers: { authorization: `Bearer ${authTok}` },
      });
      const link = linkRes.json().data;
      await customApp.inject({
        method: 'POST',
        url: `/api/v1/public/onboarding/${link.token}`,
        payload: payload(),
        headers: { 'user-agent': 'TestUA/1.0' },
      });
      const allLogs = captured.join('\n');
      // Assert no plaintext (normalized) CPF leaked
      expect(allLogs).not.toContain('52998224725');
      // Assert no formatted CPF leaked
      expect(allLogs).not.toContain('529.982.247-25');
      // If `respostas` appears as a key in any log line, it must be the Redacted censor.
      const respostasLines = captured.filter((l) => l.includes('respostas'));
      for (const line of respostasLines) {
        // Look for "respostas":<value> — value must be the Redacted censor or absent.
        const match = line.match(/"respostas"\s*:\s*("?\[Redacted\]"?|null)/);
        // We accept either: the field doesn't appear with raw data, or it's [Redacted].
        // If the field appears with a raw object/string we fail.
        if (line.match(/"respostas"\s*:\s*\{/) || line.match(/"respostas"\s*:\s*"(?!\[Redacted\])/)) {
          throw new Error(`respostas leaked unredacted: ${line}`);
        }
        void match;
      }
    } finally {
      await customApp.close();
    }
  });
});
