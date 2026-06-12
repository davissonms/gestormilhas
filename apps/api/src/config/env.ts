/**
 * Environment validation (D-07). Fail fast at module load.
 */
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  API_PORT: z.coerce.number().int().positive().default(3001),

  DATABASE_URL: z.string().url(),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be >= 32 chars'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be >= 32 chars'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),

  // base64-encoded 32 bytes (256 bits) per D-18
  PII_ENCRYPTION_KEY: z
    .string()
    .refine(
      (v) => {
        try {
          return Buffer.from(v, 'base64').length === 32;
        } catch {
          return false;
        }
      },
      { message: 'PII_ENCRYPTION_KEY must be base64-encoded 32 bytes' },
    ),

  // base64-encoded 32 bytes — HMAC key for cpf_hash (D-04). MUST be distinct
  // from PII_ENCRYPTION_KEY so rotation of one does not force rebuild of the
  // other (separation of concerns: encryption key rotation vs hash recomputation).
  CPF_HASH_KEY: z
    .string()
    .refine(
      (v) => {
        try {
          return Buffer.from(v, 'base64').length === 32;
        } catch {
          return false;
        }
      },
      {
        message:
          'CPF_HASH_KEY must be base64-encoded 32 bytes (distinct from PII_ENCRYPTION_KEY)',
      },
    ),

  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment — refusing to boot.');
}

export const env = parsed.data;
export type Env = typeof env;
