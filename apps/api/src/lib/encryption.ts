/**
 * PII encryption helpers (D-18, SEC-02).
 *
 * Uses Postgres pgcrypto `pgp_sym_encrypt` / `pgp_sym_decrypt`. The encryption
 * key lives in env (`PII_ENCRYPTION_KEY`) and never leaves the process; the
 * ciphertext lives in `bytea` columns. A raw DB dump cannot read the cleartext
 * without the key.
 *
 * Phase 2 will consume these helpers for `clientes.cpf`, `passageiros.passaporte_numero`,
 * etc. Phase 1 only proves the round-trip via `Phase1PiiSmoke`.
 */
import { prismaBase } from './prisma.js';
import { env } from '../config/env.js';

export async function encryptPII(plaintext: string): Promise<Buffer> {
  const rows = await prismaBase.$queryRaw<Array<{ ciphertext: Buffer }>>`
    SELECT pgp_sym_encrypt(${plaintext}::text, ${env.PII_ENCRYPTION_KEY}::text) AS ciphertext
  `;
  if (!rows[0]?.ciphertext) {
    throw new Error('encryptPII: pgp_sym_encrypt returned no row');
  }
  return rows[0].ciphertext;
}

export async function decryptPII(ciphertext: Buffer): Promise<string> {
  const rows = await prismaBase.$queryRaw<Array<{ plaintext: string }>>`
    SELECT pgp_sym_decrypt(${ciphertext}::bytea, ${env.PII_ENCRYPTION_KEY}::text) AS plaintext
  `;
  if (rows[0]?.plaintext === undefined) {
    throw new Error('decryptPII: pgp_sym_decrypt returned no row');
  }
  return rows[0].plaintext;
}

/**
 * Mask a CPF for non-log display surfaces (UI badges, error messages).
 * Same format as the log redactor: `***.***.***-XX`.
 */
export function maskCpf(cpf: string): string {
  const digits = (cpf ?? '').replace(/\D/g, '');
  if (digits.length < 2) return '***.***.***-XX';
  return `***.***.***-${digits.slice(-2)}`;
}
