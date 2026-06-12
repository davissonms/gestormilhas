/**
 * Deterministic CPF hash (D-04).
 *
 * `cpfHash(cpf)` returns an HMAC-SHA256 digest (32 raw bytes) keyed by
 * `env.CPF_HASH_KEY`. Stored in `clientes.cpf_hash` / `passageiros.cpf_hash`
 * as `bytea`. Backs the partial unique index `(tenant_id, cpf_hash) WHERE
 * deleted_at IS NULL AND cpf_hash IS NOT NULL`.
 *
 * Determinism: the same CPF (after normalization) always produces the same
 * digest under a given CPF_HASH_KEY. Rotating CPF_HASH_KEY requires
 * recomputing all rows — that is a documented manual operation (see SUMMARY).
 *
 * Why a separate key from PII_ENCRYPTION_KEY: rotating the encryption key
 * (re-encrypt cpf_enc) and rotating the hash key (recompute cpf_hash) are
 * independent operations with different costs and triggers.
 */
import { createHmac } from 'node:crypto';
import { normalizarCPF } from '@gestormilhas/shared';
import { env } from '../config/env.js';

export function cpfHash(cpf: string): Buffer {
  const norm = normalizarCPF(cpf);
  if (norm.length === 0) {
    throw new Error('cpfHash: input must contain digits');
  }
  const key = Buffer.from(env.CPF_HASH_KEY, 'base64');
  return createHmac('sha256', key).update(norm).digest();
}
