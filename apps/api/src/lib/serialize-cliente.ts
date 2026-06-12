/**
 * Cliente / Passageiro serializers used by the REST surface.
 *
 * - `cpf_masked` is ALWAYS present (D-02): default safe view.
 * - `cpf` / `data_nascimento` / `passaporte_numero` plaintext only when
 *   `opts.includePii === true`.
 * - `idade` is always computed from data_nascimento_enc (decrypted on the
 *   fly when included) — and from null otherwise.
 * - NEVER serialize the raw `*_enc` / `cpf_hash` buffers.
 */
import type { Cliente, Passageiro } from '@prisma/client';
import { idade } from '@gestormilhas/shared';
import { decryptPII, maskCpf } from './encryption.js';

export interface SerializeOpts {
  includePii?: boolean;
  passageirosCount?: number;
}

export interface SerializedCliente {
  id: string;
  tenant_id: string;
  nome: string;
  sobrenome: string | null;
  email: string | null;
  telefone: string | null;
  passaporte_validade: string | null;
  data_adesao: string;
  data_renovacao: string | null;
  origem_indicacao: string | null;
  status: string;
  observacoes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  cpf_masked: string | null;
  idade: number | null;
  passageiros_count?: number;
  // PII (only when includePii)
  cpf?: string | null;
  data_nascimento?: string | null;
  passaporte_numero?: string | null;
}

export async function serializeCliente(
  cliente: Cliente,
  opts: SerializeOpts = {},
): Promise<SerializedCliente> {
  const [cpfPlain, dobPlain, passaportePlain] = await Promise.all([
    cliente.cpf_enc ? decryptPII(cliente.cpf_enc) : Promise.resolve(null),
    cliente.data_nascimento_enc
      ? decryptPII(cliente.data_nascimento_enc)
      : Promise.resolve(null),
    cliente.passaporte_numero_enc
      ? decryptPII(cliente.passaporte_numero_enc)
      : Promise.resolve(null),
  ]);

  const out: SerializedCliente = {
    id: cliente.id,
    tenant_id: cliente.tenant_id,
    nome: cliente.nome,
    sobrenome: cliente.sobrenome,
    email: cliente.email,
    telefone: cliente.telefone,
    passaporte_validade: cliente.passaporte_validade
      ? cliente.passaporte_validade.toISOString()
      : null,
    data_adesao: cliente.data_adesao.toISOString(),
    data_renovacao: cliente.data_renovacao
      ? cliente.data_renovacao.toISOString()
      : null,
    origem_indicacao: cliente.origem_indicacao,
    status: cliente.status,
    observacoes: cliente.observacoes,
    created_at: cliente.created_at.toISOString(),
    updated_at: cliente.updated_at.toISOString(),
    deleted_at: cliente.deleted_at ? cliente.deleted_at.toISOString() : null,
    cpf_masked: cpfPlain ? maskCpf(cpfPlain) : null,
    idade: idade(dobPlain),
  };
  if (opts.passageirosCount !== undefined) {
    out.passageiros_count = opts.passageirosCount;
  }
  if (opts.includePii) {
    out.cpf = cpfPlain;
    out.data_nascimento = dobPlain;
    out.passaporte_numero = passaportePlain;
  }
  return out;
}

export interface SerializedPassageiro {
  id: string;
  tenant_id: string;
  cliente_id: string;
  nome: string;
  sobrenome: string | null;
  parentesco: string | null;
  is_titular: boolean;
  passaporte_validade: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  cpf_masked: string | null;
  idade: number | null;
  cpf?: string | null;
  data_nascimento?: string | null;
  passaporte_numero?: string | null;
}

export async function serializePassageiro(
  p: Passageiro,
  opts: SerializeOpts = {},
): Promise<SerializedPassageiro> {
  const [cpfPlain, dobPlain, passaportePlain] = await Promise.all([
    p.cpf_enc ? decryptPII(p.cpf_enc) : Promise.resolve(null),
    p.data_nascimento_enc ? decryptPII(p.data_nascimento_enc) : Promise.resolve(null),
    p.passaporte_numero_enc
      ? decryptPII(p.passaporte_numero_enc)
      : Promise.resolve(null),
  ]);
  const out: SerializedPassageiro = {
    id: p.id,
    tenant_id: p.tenant_id,
    cliente_id: p.cliente_id,
    nome: p.nome,
    sobrenome: p.sobrenome,
    parentesco: p.parentesco,
    is_titular: p.is_titular,
    passaporte_validade: p.passaporte_validade
      ? p.passaporte_validade.toISOString()
      : null,
    created_at: p.created_at.toISOString(),
    updated_at: p.updated_at.toISOString(),
    deleted_at: p.deleted_at ? p.deleted_at.toISOString() : null,
    cpf_masked: cpfPlain ? maskCpf(cpfPlain) : null,
    idade: idade(dobPlain),
  };
  if (opts.includePii) {
    out.cpf = cpfPlain;
    out.data_nascimento = dobPlain;
    out.passaporte_numero = passaportePlain;
  }
  return out;
}
