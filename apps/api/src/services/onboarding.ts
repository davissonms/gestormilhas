/**
 * Onboarding service layer (Plan 02-04, D-11..D-16, D-19, SEC-04).
 *
 * - createOnboardingLink: gestor authenticated → row in FormularioOnboarding
 *   with random token + status='enviado' + audit.
 * - submitOnboarding: PUBLIC (no auth). Loaded by token. State must be
 *   'enviado'. Server captures LGPD ip / ua / timestamp — body is IGNORED
 *   for those fields (T-02-19 anti-forgery).
 * - importOnboarding: gestor authenticated. Transactional. Match Cliente by
 *   (tenant_id, cpf_hash) where deleted_at IS NULL (M-6: archived clientes
 *   coexist, not resurrected). Programas declarados live in form respostas
 *   JSONB only — NEVER written to cliente.observacoes (M-5 / D-19).
 * - discardOnboarding: gestor authenticated. status → 'descartado'.
 *
 * State machine: enviado → respondido → importado | descartado.
 * enviado → descartado also allowed. Anything else → 409 INVALID_STATE_TRANSITION.
 */
import { Prisma, type FormularioOnboarding, type Cliente, type Passageiro } from '@prisma/client';
import { normalizarCPF } from '@gestormilhas/shared';
import type { SubmitOnboardingInput } from '@gestormilhas/shared';
import { prismaBase } from '../lib/prisma.js';
import { encryptPII } from '../lib/encryption.js';
import { cpfHash } from '../lib/cpf-hash.js';
import { audit } from '../lib/audit.js';
import { ServiceError } from '../lib/service-error.js';
import { generateOnboardingToken } from '../lib/onboarding-token.js';
import { generateQrCode } from '../lib/qrcode.js';
import { env } from '../config/env.js';

export interface CreateOnboardingLinkResult {
  id: string;
  token: string;
  url: string;
  qr_code_base64: string;
  status: 'enviado';
}

export async function createOnboardingLink(input: {
  userId: string;
  tenantId: string;
}): Promise<CreateOnboardingLinkResult> {
  const { userId, tenantId } = input;

  let row: FormularioOnboarding | null = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const token = generateOnboardingToken();
    try {
      row = await prismaBase.formularioOnboarding.create({
        data: {
          tenant_id: tenantId,
          token,
          status: 'enviado',
          created_by: userId,
          updated_by: userId,
          respostas: Prisma.JsonNull,
        },
      });
      break;
    } catch (err) {
      // Unique conflict on token — try again with a fresh one.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        continue;
      }
      throw err;
    }
  }
  if (!row) {
    throw new ServiceError(
      'TOKEN_GENERATION_FAILED',
      'Não foi possível gerar token único após várias tentativas',
    );
  }

  const url = `${env.WEB_ORIGIN}/onboarding/${row.token}`;
  const qr_code_base64 = await generateQrCode(url);

  await audit({
    action: 'onboarding_link_created',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'FormularioOnboarding',
    entity_id: row.id,
    payload: { token_prefix: row.token.slice(0, 8) },
  });

  return {
    id: row.id,
    token: row.token,
    url,
    qr_code_base64,
    status: 'enviado',
  };
}

/** Load a form by token without tenant context (public route). */
export async function getOnboardingFormByToken(
  token: string,
): Promise<(FormularioOnboarding & { tenant: { nome: string } }) | null> {
  return prismaBase.formularioOnboarding.findUnique({
    where: { token },
    include: { tenant: { select: { nome: true } } },
  });
}

export async function submitOnboarding(input: {
  token: string;
  payload: SubmitOnboardingInput;
  ip: string | null;
  userAgent: string | null;
}): Promise<{ ok: true; form_id: string }> {
  const { token, payload, ip, userAgent } = input;

  const form = await prismaBase.formularioOnboarding.findUnique({
    where: { token },
  });
  if (!form) {
    throw new ServiceError('FORM_NOT_FOUND', 'Formulário não encontrado', 'token');
  }
  if (form.status === 'importado' || form.status === 'descartado') {
    throw new ServiceError(
      'FORM_GONE',
      'Formulário não está mais disponível',
      'token',
    );
  }
  if (form.status === 'respondido') {
    // Replay prevention: do NOT accept a second submit on the same token.
    throw new ServiceError(
      'FORM_GONE',
      'Formulário já foi respondido',
      'token',
    );
  }
  if (form.status !== 'enviado') {
    throw new ServiceError(
      'INVALID_STATE_TRANSITION',
      `Transição inválida: ${form.status} → respondido`,
      'status',
    );
  }

  const now = new Date();
  // CRITICAL: server-side capture of LGPD metadata. Body input is IGNORED.
  const updated = await prismaBase.formularioOnboarding.update({
    where: { id: form.id },
    data: {
      respostas: payload as unknown as Prisma.InputJsonValue,
      status: 'respondido',
      lgpd_aceite_em: now,
      lgpd_aceite_ip: ip,
      lgpd_aceite_user_agent: userAgent ? userAgent.slice(0, 400) : null,
      updated_by: null,
    },
  });

  await audit({
    action: 'onboarding_submitted',
    tenant_id: form.tenant_id,
    user_id: null,
    entity_type: 'FormularioOnboarding',
    entity_id: form.id,
    ip,
    user_agent: userAgent,
    payload: {
      passageiros_count: payload.passageiros?.length ?? 0,
      programas_count: payload.programas_declarados?.length ?? 0,
    },
  });

  return { ok: true, form_id: updated.id };
}

export interface ImportOnboardingResult {
  form_id: string;
  cliente_id: string;
  created: boolean;
  passageiros_count: number;
  programas_declarados_count: number;
}

interface RespostasShape {
  dados_pessoais?: {
    nome?: string;
    sobrenome?: string;
    cpf?: string;
    data_nascimento?: string | null;
    email?: string | null;
    telefone?: string | null;
  };
  passaporte?: { numero?: string | null; validade?: string | null };
  passageiros?: Array<{
    nome: string;
    sobrenome: string;
    cpf?: string | null;
    data_nascimento?: string | null;
    passaporte_numero?: string | null;
    passaporte_validade?: string | null;
    parentesco?: string | null;
  }>;
  programas_declarados?: string[];
}

function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function importOnboarding(input: {
  formId: string;
  userId: string;
  tenantId: string;
}): Promise<ImportOnboardingResult> {
  const { formId, userId, tenantId } = input;

  const form = await prismaBase.formularioOnboarding.findFirst({
    where: { id: formId },
  });
  if (!form) {
    throw new ServiceError('NOT_FOUND', 'Formulário não encontrado', 'id');
  }
  if (form.tenant_id !== tenantId) {
    throw new ServiceError('TENANT_FORBIDDEN', 'Cross-tenant access denied', 'id');
  }
  if (form.status !== 'respondido') {
    throw new ServiceError(
      'INVALID_STATE_TRANSITION',
      `Transição inválida: ${form.status} → importado`,
      'status',
    );
  }

  const respostas = (form.respostas as RespostasShape | null) ?? {};
  const dados = respostas.dados_pessoais ?? {};
  if (!dados.cpf || !dados.nome) {
    throw new ServiceError(
      'INVALID_PAYLOAD',
      'Dados pessoais incompletos no formulário',
      'respostas',
    );
  }
  const normTitularCpf = normalizarCPF(dados.cpf);
  const titularCpfHash = cpfHash(normTitularCpf);

  // M-6: only ACTIVE cliente (deleted_at IS NULL) is matched. Archived
  // clientes with the same CPF coexist via the partial unique index — we
  // must NOT resurrect them.
  const existingCliente = await prismaBase.cliente.findFirst({
    where: {
      tenant_id: tenantId,
      cpf_hash: titularCpfHash,
      deleted_at: null,
    },
  });

  // Encrypt all PII OUTSIDE the transaction (pgcrypto round-trips are slow).
  const titularDob = parseDate(dados.data_nascimento ?? null);
  const titularPassValidade = parseDate(respostas.passaporte?.validade ?? null);
  const titularPassNumero = respostas.passaporte?.numero ?? null;

  const [titularCpfEnc, titularDobEnc, titularPassEnc] = await Promise.all([
    encryptPII(normTitularCpf),
    titularDob ? encryptPII(titularDob.toISOString()) : Promise.resolve(null),
    titularPassNumero ? encryptPII(titularPassNumero) : Promise.resolve(null),
  ]);

  // Pre-process familiares (encryptions) BEFORE the tx.
  const familiares = respostas.passageiros ?? [];
  const encFamiliares = await Promise.all(
    familiares.map(async (p) => {
      const normCpf = p.cpf ? normalizarCPF(p.cpf) : null;
      const dob = parseDate(p.data_nascimento ?? null);
      const [cpf_enc, dob_enc, pass_enc] = await Promise.all([
        normCpf ? encryptPII(normCpf) : Promise.resolve(null),
        dob ? encryptPII(dob.toISOString()) : Promise.resolve(null),
        p.passaporte_numero ? encryptPII(p.passaporte_numero) : Promise.resolve(null),
      ]);
      return {
        raw: p,
        cpf_hash: normCpf ? cpfHash(normCpf) : null,
        cpf_enc,
        dob_enc,
        pass_enc,
        passaporte_validade: parseDate(p.passaporte_validade ?? null),
      };
    }),
  );

  let cliente: Cliente;
  let created = false;
  let passageirosCount = 0;

  try {
    const txResult = await prismaBase.$transaction(async (tx) => {
      let target: Cliente;
      let didCreate = false;

      if (existingCliente) {
        target = await tx.cliente.update({
          where: { id: existingCliente.id },
          data: {
            // Light update: nome/sobrenome/email/telefone if currently null.
            nome: existingCliente.nome || dados.nome!,
            sobrenome: existingCliente.sobrenome ?? dados.sobrenome ?? null,
            email: existingCliente.email ?? dados.email ?? null,
            telefone: existingCliente.telefone ?? dados.telefone ?? null,
            passaporte_validade:
              existingCliente.passaporte_validade ?? titularPassValidade,
            updated_by: userId,
            // Do NOT overwrite encrypted PII columns on re-import unless missing.
            ...(existingCliente.cpf_enc ? {} : { cpf_enc: titularCpfEnc, cpf_hash: titularCpfHash }),
            ...(existingCliente.data_nascimento_enc ? {} : { data_nascimento_enc: titularDobEnc }),
            ...(existingCliente.passaporte_numero_enc
              ? {}
              : { passaporte_numero_enc: titularPassEnc }),
          },
        });
      } else {
        target = await tx.cliente.create({
          data: {
            tenant_id: tenantId,
            nome: dados.nome!,
            sobrenome: dados.sobrenome ?? null,
            email: dados.email ?? null,
            telefone: dados.telefone ?? null,
            cpf_enc: titularCpfEnc,
            cpf_hash: titularCpfHash,
            data_nascimento_enc: titularDobEnc,
            passaporte_numero_enc: titularPassEnc,
            passaporte_validade: titularPassValidade,
            data_adesao: new Date(),
            status: 'ativo',
            // M-5 / D-19: programas_declarados NEVER goes into observacoes.
            observacoes: null,
            created_by: userId,
            updated_by: userId,
          },
        });
        didCreate = true;
      }

      // Ensure a titular passageiro exists for this cliente.
      const existingTitular = await tx.passageiro.findFirst({
        where: {
          cliente_id: target.id,
          is_titular: true,
          deleted_at: null,
        },
      });
      let titularRow: Passageiro;
      if (!existingTitular) {
        titularRow = await tx.passageiro.create({
          data: {
            tenant_id: tenantId,
            cliente_id: target.id,
            nome: dados.nome!,
            sobrenome: dados.sobrenome ?? null,
            cpf_enc: titularCpfEnc,
            cpf_hash: titularCpfHash,
            data_nascimento_enc: titularDobEnc,
            passaporte_numero_enc: titularPassEnc,
            passaporte_validade: titularPassValidade,
            parentesco: 'titular',
            is_titular: true,
            created_by: userId,
            updated_by: userId,
          },
        });
      } else {
        titularRow = existingTitular;
      }

      let pCount = 1; // counting titular
      for (const f of encFamiliares) {
        // Idempotent familiar upsert: match by (cliente_id, cpf_hash). When CPF
        // missing we always create (no good dedupe key).
        let existingFam: Passageiro | null = null;
        if (f.cpf_hash) {
          existingFam = await tx.passageiro.findFirst({
            where: {
              cliente_id: target.id,
              cpf_hash: f.cpf_hash,
              is_titular: false,
              deleted_at: null,
            },
          });
        }
        if (existingFam) {
          pCount += 1;
          continue;
        }
        await tx.passageiro.create({
          data: {
            tenant_id: tenantId,
            cliente_id: target.id,
            nome: f.raw.nome,
            sobrenome: f.raw.sobrenome,
            cpf_enc: f.cpf_enc,
            cpf_hash: f.cpf_hash,
            data_nascimento_enc: f.dob_enc,
            passaporte_numero_enc: f.pass_enc,
            passaporte_validade: f.passaporte_validade,
            parentesco: f.raw.parentesco ?? null,
            is_titular: false,
            created_by: userId,
            updated_by: userId,
          },
        });
        pCount += 1;
      }

      // Mark form as imported (final state).
      await tx.formularioOnboarding.update({
        where: { id: form.id },
        data: {
          status: 'importado',
          cliente_id: target.id,
          updated_by: userId,
        },
      });

      return { target, didCreate, pCount, titularId: titularRow.id };
    });

    cliente = txResult.target;
    created = txResult.didCreate;
    passageirosCount = txResult.pCount;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new ServiceError(
        'CPF_DUPLICATE',
        'Conflito de CPF durante importação',
        'cpf',
      );
    }
    throw err;
  }

  const programasCount = (respostas.programas_declarados ?? []).length;
  await audit({
    action: 'onboarding_imported',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'FormularioOnboarding',
    entity_id: form.id,
    payload: {
      cliente_id: cliente.id,
      created,
      passageiros_count: passageirosCount,
      programas_declarados_count: programasCount,
    },
  });

  return {
    form_id: form.id,
    cliente_id: cliente.id,
    created,
    passageiros_count: passageirosCount,
    programas_declarados_count: programasCount,
  };
}

export async function discardOnboarding(input: {
  formId: string;
  userId: string;
  tenantId: string;
}): Promise<{ ok: true }> {
  const { formId, userId, tenantId } = input;

  const form = await prismaBase.formularioOnboarding.findFirst({
    where: { id: formId },
  });
  if (!form) {
    throw new ServiceError('NOT_FOUND', 'Formulário não encontrado', 'id');
  }
  if (form.tenant_id !== tenantId) {
    throw new ServiceError('TENANT_FORBIDDEN', 'Cross-tenant access denied', 'id');
  }
  if (form.status === 'importado' || form.status === 'descartado') {
    throw new ServiceError(
      'INVALID_STATE_TRANSITION',
      `Transição inválida: ${form.status} → descartado`,
      'status',
    );
  }

  await prismaBase.formularioOnboarding.update({
    where: { id: formId },
    data: { status: 'descartado', updated_by: userId },
  });

  await audit({
    action: 'onboarding_discarded',
    tenant_id: tenantId,
    user_id: userId,
    entity_type: 'FormularioOnboarding',
    entity_id: formId,
    payload: { previous_status: form.status },
  });

  return { ok: true };
}
