/**
 * ContaPrograma request schemas (Phase 3, Plan 03-02).
 *
 * Shared between Fastify (parseBody) and Web forms.
 *
 *   createContaSchema  — POST /api/v1/clientes/:clienteId/contas
 *   updateContaSchema  — PATCH /api/v1/contas/:id (partial)
 *
 * NOTE: campos imutáveis (`saldo_atualizado_em`, `proximo_lembrete_saldo`)
 * são rejeitados no nível da rota ANTES do Zod (400 IMMUTABLE_FIELD), pois
 * Zod `.partial()` ignora unknown keys por default.
 */
import { z } from 'zod';

export const tipoProgramaSchema = z.enum(['aereo', 'banco', 'coalizao']);
export type TipoProgramaInput = z.infer<typeof tipoProgramaSchema>;

export const statusContaSchema = z.enum(['ativa', 'inativa']);
export type StatusContaInput = z.infer<typeof statusContaSchema>;

const baseContaShape = {
  programa: z.string().trim().min(1).max(80),
  tipo_programa: tipoProgramaSchema,
  numero_conta: z.string().trim().max(60).nullable().optional(),
  status: statusContaSchema.optional(),
};

export const createContaSchema = z.object(baseContaShape);

export const updateContaSchema = z
  .object(baseContaShape)
  .partial()
  .refine((d) => Object.keys(d).length > 0, {
    message: 'EMPTY_PATCH',
    params: { code: 'EMPTY_PATCH' },
  });

/**
 * Campos jamais aceitos por PATCH /contas/:id — owned pelo livro-caixa
 * (saldo_atualizado_em) e pelo motor de lembretes (proximo_lembrete_saldo).
 * Tentativa de envio → 400 IMMUTABLE_FIELD.
 */
export const updateContaForbiddenKeys = [
  'saldo_atualizado_em',
  'proximo_lembrete_saldo',
] as const;

export type CreateContaInput = z.infer<typeof createContaSchema>;
export type UpdateContaInput = z.infer<typeof updateContaSchema>;
