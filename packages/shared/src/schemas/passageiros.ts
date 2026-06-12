/**
 * Passageiro request schemas (D-05, PAX-02).
 * Shared between Fastify (parseBody) and Web forms.
 *
 * Validation:
 *  - nome / sobrenome: required when creating (sobrenome required per PRD §4.3
 *    — needed for ticket issuance in Phase 4+).
 *  - cpf (if present): dígito verificador via validarCPF
 *  - data_nascimento (if present): NOT in the future
 *  - passaporte_validade (if present): NOT in the past (future-only —
 *    expired passport can't fly).
 *  - is_titular default false; service enforces 1-titular-per-cliente.
 */
import { z } from 'zod';
import { validarCPF } from '../cpf.js';

/** Coerce Date-like input to Date; reject invalid. */
const dateSchema = z.preprocess((v) => {
  if (v === undefined || v === null || v === '') return undefined;
  if (v instanceof Date) return v;
  if (typeof v === 'string' || typeof v === 'number') {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d;
  }
  return v;
}, z.date());

const optionalDateSchema = dateSchema.optional();

const basePassageiroShape = {
  nome: z.string().trim().min(2, 'nome must have at least 2 characters').max(120),
  sobrenome: z
    .string()
    .trim()
    .min(2, 'sobrenome must have at least 2 characters')
    .max(120),
  cpf: z
    .string()
    .trim()
    .min(11)
    .max(20)
    .optional()
    .refine((v) => v === undefined || validarCPF(v), {
      message: 'CPF inválido',
      params: { code: 'INVALID_CPF' },
    }),
  data_nascimento: optionalDateSchema.refine(
    (v) => v === undefined || v.getTime() <= Date.now(),
    { message: 'data_nascimento não pode ser futura', params: { code: 'FUTURE_BIRTHDATE' } },
  ),
  passaporte_numero: z.string().trim().min(1).max(40).optional(),
  passaporte_validade: optionalDateSchema.refine(
    (v) => v === undefined || v.getTime() >= Date.now() - 24 * 60 * 60 * 1000,
    { message: 'passaporte_validade não pode estar no passado', params: { code: 'PASSPORT_EXPIRED' } },
  ),
  parentesco: z.string().trim().min(1).max(40).optional(),
  is_titular: z.boolean().optional(),
};

export const createPassageiroSchema = z.object(basePassageiroShape);
export type CreatePassageiroInput = z.infer<typeof createPassageiroSchema>;

/** PATCH: all fields optional (no defaults). */
export const updatePassageiroSchema = z
  .object({
    ...basePassageiroShape,
    is_titular: z.boolean().optional(),
  })
  .partial();
export type UpdatePassageiroInput = z.infer<typeof updatePassageiroSchema>;
