/**
 * Cliente request schemas (D-01..D-10, CLI-01..04).
 * Shared between Fastify (parseBody) and Web forms.
 *
 * Validation:
 *  - CPF (if present): dígito verificador via validarCPF
 *  - data_nascimento (if present): NOT in the future
 *  - data_renovacao (if present): strictly > data_adesao
 */
import { z } from 'zod';
import { validarCPF } from '../cpf.js';

/** Cliente status enum mirrors prisma ClienteStatus. */
export const clienteStatusSchema = z.enum(['ativo', 'inativo', 'pausado']);
export type ClienteStatusInput = z.infer<typeof clienteStatusSchema>;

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

const baseClienteShape = {
  nome: z.string().trim().min(2, 'nome must have at least 2 characters').max(120),
  sobrenome: z.string().trim().min(1).max(120).optional(),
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
  email: z.string().trim().email().max(160).optional(),
  telefone: z.string().trim().min(1).max(30).optional(),
  passaporte_numero: z.string().trim().min(1).max(40).optional(),
  passaporte_validade: optionalDateSchema,
  data_adesao: dateSchema,
  data_renovacao: optionalDateSchema,
  origem_indicacao: z.string().trim().min(1).max(160).optional(),
  status: clienteStatusSchema.optional(),
  observacoes: z.string().trim().max(4000).optional(),
};

export const createClienteSchema = z
  .object(baseClienteShape)
  .superRefine((data, ctx) => {
    if (
      data.data_renovacao !== undefined &&
      data.data_adesao !== undefined &&
      data.data_renovacao.getTime() <= data.data_adesao.getTime()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['data_renovacao'],
        message: 'data_renovacao must be after data_adesao',
        params: { code: 'RENOVATION_BEFORE_ADHESION' },
      });
    }
  });
export type CreateClienteInput = z.infer<typeof createClienteSchema>;

/** Same shape but every field optional — no cross-field refines on patch
 *  unless both fields supplied (handled in service when needed). */
export const updateClienteSchema = z.object(baseClienteShape).partial();
export type UpdateClienteInput = z.infer<typeof updateClienteSchema>;

/** Query params for GET /clientes. */
export const listClientesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(25),
  q: z.string().trim().min(1).max(160).optional(),
  cpf: z.string().trim().min(1).max(20).optional(),
  include_archived: z
    .preprocess((v) => {
      if (v === undefined) return false;
      if (typeof v === 'boolean') return v;
      if (typeof v === 'string') return v === 'true' || v === '1';
      return Boolean(v);
    }, z.boolean())
    .default(false),
});
export type ListClientesQuery = z.infer<typeof listClientesQuerySchema>;
