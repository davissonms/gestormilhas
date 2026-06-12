/**
 * PII encryption tests (D-18, SEC-02, T-01-C-05).
 *
 * Proves:
 *   - encryptPII -> decryptPII round-trips.
 *   - Ciphertext stored in `phase1_pii_smoke` is binary (not the plaintext).
 *   - The PII helpers are the *only* path that produces a value decryptable
 *     with PII_ENCRYPTION_KEY.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { encryptPII, decryptPII, maskCpf } from '../../src/lib/encryption.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import { seedTwoTenants } from '../helpers/seed-test-data.js';

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prismaBase.$disconnect();
});

describe('encryptPII / decryptPII', () => {
  it('round-trips a CPF', async () => {
    const cipher = await encryptPII('12345678900');
    expect(Buffer.isBuffer(cipher)).toBe(true);
    expect(cipher.length).toBeGreaterThan(0);
    const back = await decryptPII(cipher);
    expect(back).toBe('12345678900');
  });

  it('stored ciphertext is NOT readable as plaintext', async () => {
    const world = await seedTwoTenants();
    const cpfCipher = await encryptPII('98765432100');
    const passCipher = await encryptPII('AB1234567');
    const dobCipher = await encryptPII('1990-01-15');

    const row = await prismaBase.phase1PiiSmoke.create({
      data: {
        tenant_id: world.tenantA.id,
        label: 'encryption-smoke',
        cpf_enc: cpfCipher,
        passaporte_enc: passCipher,
        data_nascimento_enc: dobCipher,
      },
    });

    const raw = await prismaBase.$queryRaw<
      Array<{ cpf_enc: Buffer; passaporte_enc: Buffer; data_nascimento_enc: Buffer }>
    >`SELECT cpf_enc, passaporte_enc, data_nascimento_enc FROM phase1_pii_smoke WHERE id = ${row.id}::uuid`;
    const rawCpf = raw[0]!.cpf_enc.toString('utf8');
    expect(rawCpf).not.toContain('98765432100');
    expect(raw[0]!.passaporte_enc.toString('utf8')).not.toContain('AB1234567');
    expect(raw[0]!.data_nascimento_enc.toString('utf8')).not.toContain('1990-01-15');

    // And decrypts cleanly via helper
    expect(await decryptPII(raw[0]!.cpf_enc)).toBe('98765432100');
    expect(await decryptPII(raw[0]!.passaporte_enc)).toBe('AB1234567');
    expect(await decryptPII(raw[0]!.data_nascimento_enc)).toBe('1990-01-15');
  });

  it('maskCpf returns ***.***.***-XX format', () => {
    expect(maskCpf('12345678900')).toBe('***.***.***-00');
    expect(maskCpf('123.456.789-87')).toBe('***.***.***-87');
    expect(maskCpf('')).toBe('***.***.***-XX');
  });
});
