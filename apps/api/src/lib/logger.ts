/**
 * Pino logger with PII redaction (D-19, SEC-02).
 *
 * Redaction rules:
 *   - `password`, `password_hash`, `token`, `authorization`, `cookie` → `[Redacted]`
 *   - `cpf` (and nested) → `***.***.***-XX` (last 2 digits visible per Brazilian convention)
 *   - `passaporte_numero`, `data_nascimento` → `[Redacted]`
 *
 * Provides `logger` (app-wide) and `buildLogger(streamOpt)` for tests.
 */
import pino, { type DestinationStream, type LoggerOptions } from 'pino';
import { env } from '../config/env.js';

const REDACTED_FIELDS = [
  'password',
  'password_hash',
  'token',
  'authorization',
  'cookie',
  'access_token',
  'refresh_token',
  'passaporte_numero',
  'passaporte_numero_enc',
  'passaporte_validade',
  'data_nascimento',
  'data_nascimento_enc',
  'cpf_enc',
  'cpf_hash',
  'numero_conta',
  'respostas',
  'saldo_informado',
  '*.password',
  '*.password_hash',
  '*.token',
  '*.authorization',
  '*.cookie',
  '*.access_token',
  '*.refresh_token',
  '*.passaporte_numero',
  '*.passaporte_numero_enc',
  '*.passaporte_validade',
  '*.data_nascimento',
  '*.data_nascimento_enc',
  '*.cpf_enc',
  '*.cpf_hash',
  '*.numero_conta',
  '*.respostas',
  '*.saldo_informado',
  'req.headers.authorization',
  'req.headers.cookie',
  'body.password',
  'body.token',
  'body.access_token',
  'body.refresh_token',
  'body.passaporte_numero',
  'body.passaporte_validade',
  'body.data_nascimento',
  'body.respostas',
];

/** Public — exported for tests that want to assert the format. */
export function maskCpf(value: string): string {
  if (typeof value !== 'string') return '[Redacted]';
  const digits = value.replace(/\D/g, '');
  if (digits.length < 2) return '***.***.***-XX';
  const last2 = digits.slice(-2);
  return `***.***.***-${last2}`;
}

/**
 * Shallow rewrite: walks the top-level log object (and 1 level deep into nested
 * objects like `body`, `req.headers`, etc.) replacing any `cpf` string field
 * with maskCpf(value). We deliberately do not deep-recurse — Fastify's req/res
 * payloads are deep cyclic graphs (socket → server → socket) and pino's own
 * `redact` already handles `body.password` style paths.
 */
const MAX_DEPTH = 4;
function maskCpfInObject(input: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (depth > MAX_DEPTH) return input;
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    if (seen.has(input)) return input;
    seen.add(input);
    return input.map((v) => maskCpfInObject(v, depth + 1, seen));
  }
  if (typeof input === 'object') {
    if (seen.has(input as object)) return input;
    seen.add(input as object);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (k === 'cpf' && typeof v === 'string') {
        out[k] = maskCpf(v);
      } else if (v && typeof v === 'object') {
        out[k] = maskCpfInObject(v, depth + 1, seen);
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return input;
}

export function buildLogger(
  destination?: DestinationStream,
  overrides: Partial<LoggerOptions> = {},
): pino.Logger {
  const opts: LoggerOptions = {
    level: env.LOG_LEVEL,
    redact: {
      paths: REDACTED_FIELDS,
      censor: '[Redacted]',
    },
    // Apply CPF masking as a hook on every log object before redact runs.
    formatters: {
      log(obj) {
        return maskCpfInObject(obj) as Record<string, unknown>;
      },
    },
    ...overrides,
  };

  if (destination) return pino(opts, destination);

  if (env.NODE_ENV === 'development') {
    return pino({
      ...opts,
      transport: {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:standard' },
      },
    });
  }
  return pino(opts);
}

export const logger = buildLogger();
