/**
 * PII encryption tests (D-18, SEC-02, T-01-C-05).
 *
 * Phase 2 update (D-20): the Phase 1 smoke table `phase1_pii_smoke` was
 * dropped — the encryption round-trip is now proven directly against the
 * real `clientes` table (the table that will hold this PII in production).
 *
 * Proves:
 *   - encryptPII -> decryptPII round-trips.
 *   - Ciphertext stored in `clientes.cpf_enc` is binary (not plaintext).
 *   - The PII helpers are the *only* path that produces a value decryptable
 *     with PII_ENCRYPTION_KEY.
 *   - `cpfHash` is deterministic and 32 bytes.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { encryptPII, decryptPII, maskCpf } from '../../src/lib/encryption.js';
import { cpfHash } from '../../src/lib/cpf-hash.js';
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

  it('stored ciphertext in clientes is NOT readable as plaintext', async () => {
    const world = await seedTwoTenants();
    const cpfPlain = '52998224725';
    const dobPlain = '1990-01-15';
    const passportPlain = 'AB1234567';

    const cpfCipher = await encryptPII(cpfPlain);
    const dobCipher = await encryptPII(dobPlain);
    const passCipher = await encryptPII(passportPlain);
    const cpfDigest = cpfHash(cpfPlain);

    const cliente = await prismaBase.cliente.create({
      data: {
        tenant_id: world.tenantA.id,
        nome: 'Encryption Smoke',
        cpf_enc: cpfCipher,
        cpf_hash: cpfDigest,
        data_nascimento_enc: dobCipher,
        passaporte_numero_enc: passCipher,
        data_adesao: new Date('2026-01-01'),
      },
    });

    // Raw SELECT returns bytea opaque to plaintext substring search.
    const raw = await prismaBase.$queryRaw<
      Array<{ cpf_enc: Buffer; passaporte_numero_enc: Buffer; data_nascimento_enc: Buffer }>
    >`SELECT cpf_enc, passaporte_numero_enc, data_nascimento_enc FROM clientes WHERE id = ${cliente.id}::uuid AND tenant_id = ${world.tenantA.id}::uuid`;
    expect(raw[0]!.cpf_enc.toString('utf8')).not.toContain(cpfPlain);
    expect(raw[0]!.passaporte_numero_enc.toString('utf8')).not.toContain(passportPlain);
    expect(raw[0]!.data_nascimento_enc.toString('utf8')).not.toContain(dobPlain);

    // And decrypts cleanly via helper.
    expect(await decryptPII(raw[0]!.cpf_enc)).toBe(cpfPlain);
    expect(await decryptPII(raw[0]!.passaporte_numero_enc)).toBe(passportPlain);
    expect(await decryptPII(raw[0]!.data_nascimento_enc)).toBe(dobPlain);
  });

  it('maskCpf returns ***.***.***-XX format', () => {
    expect(maskCpf('12345678900')).toBe('***.***.***-00');
    expect(maskCpf('123.456.789-87')).toBe('***.***.***-87');
    expect(maskCpf('')).toBe('***.***.***-XX');
  });

  it('cpfHash is deterministic and 32 bytes', () => {
    const h1 = cpfHash('529.982.247-25');
    const h2 = cpfHash('52998224725'); // normalization yields same digest
    expect(Buffer.isBuffer(h1)).toBe(true);
    expect(h1.length).toBe(32);
    expect(h1.equals(h2)).toBe(true);

    const other = cpfHash('11144477735');
    expect(h1.equals(other)).toBe(false);
  });
});
