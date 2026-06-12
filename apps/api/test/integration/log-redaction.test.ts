/**
 * Log redaction tests (D-19, SEC-02, T-01-C-04).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { PassThrough } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { buildLogger } from '../../src/lib/logger.js';
import { prismaBase } from '../../src/lib/prisma.js';
import { resetDb } from '../helpers/test-db.js';
import { seedTwoTenants } from '../helpers/seed-test-data.js';

afterAll(async () => {
  await prismaBase.$disconnect();
});

function captureStream(): { stream: PassThrough; collect: () => string } {
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on('data', (c) => chunks.push(Buffer.from(c)));
  return { stream, collect: () => Buffer.concat(chunks).toString('utf8') };
}

describe('log redaction', () => {
  it('logger.info({cpf}) renders ***.***.***-XX with last two digits visible', () => {
    const { stream, collect } = captureStream();
    const logger = buildLogger(stream, { level: 'info' });
    logger.info({ cpf: '12345678900' }, 'test cpf');
    logger.flush?.();
    const out = collect();
    expect(out).toContain('***.***.***-00');
    expect(out).not.toContain('12345678900');
  });

  it('logger.info({passaporte_numero}) renders [Redacted]', () => {
    const { stream, collect } = captureStream();
    const logger = buildLogger(stream, { level: 'info' });
    logger.info({ passaporte_numero: 'AB123456' }, 'test passport');
    logger.flush?.();
    const out = collect();
    expect(out).toContain('[Redacted]');
    expect(out).not.toContain('AB123456');
  });

  it('logger.info({data_nascimento}) renders [Redacted]', () => {
    const { stream, collect } = captureStream();
    const logger = buildLogger(stream, { level: 'info' });
    logger.info({ data_nascimento: '1990-01-15' }, 'test dob');
    logger.flush?.();
    const out = collect();
    expect(out).toContain('[Redacted]');
    expect(out).not.toContain('1990-01-15');
  });

  it('logger.info({password, token}) redacts secrets in nested objects', () => {
    const { stream, collect } = captureStream();
    const logger = buildLogger(stream, { level: 'info' });
    logger.info({ body: { password: 'super-secret-123', token: 'abc.def.ghi' } }, 'body');
    logger.flush?.();
    const out = collect();
    expect(out).not.toContain('super-secret-123');
    expect(out).not.toContain('abc.def.ghi');
    expect(out).toContain('[Redacted]');
  });

  it('Fastify login request: captured logs do not leak password plaintext', async () => {
    await resetDb();
    const world = await seedTwoTenants();
    const { stream, collect } = captureStream();
    const app: FastifyInstance = await buildApp({ loggerStream: stream });
    await app.ready();
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: world.adminA.email, password: 'super-secret-leaktest-12345' },
    });
    await app.close();
    const out = collect();
    expect(out).not.toContain('super-secret-leaktest-12345');
  });
});
