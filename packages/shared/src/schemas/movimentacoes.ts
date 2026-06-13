/**
 * Movimentação request schemas (Phase 3, Plan 03-03).
 *
 * Shared between Fastify (parseBody) and Web forms.
 *
 *   createMovimentacaoSchema  — POST /api/v1/contas/:id/movimentacoes
 *   deleteMovimentacaoSchema  — DELETE /api/v1/movimentacoes/:id (motivo body)
 *   extratoQuerySchema        — GET /api/v1/contas/:id/extrato
 *
 * Phase 3 expõe POST manual APENAS para os 3 tipos brancos-listados (D-04).
 * Filtro do extrato aceita TODOS os 10 tipos para preparar Fase 4/5
 * (saida_emissao, entrada_transferencia, etc. ficam visíveis no extrato
 * mesmo sem POST manual).
 */
import { z } from 'zod';

/** Whitelist (D-04): tipos aceitos por POST manual em Phase 3. */
export const TIPOS_MOV_MANUAIS = [
  'entrada_compra',
  'ajuste_positivo',
  'ajuste_negativo',
] as const;

/** Enum completo do Postgres (D-04). Usado para filtros e tipagem do response. */
export const TIPOS_MOV_ALL = [
  'entrada_transferencia',
  'entrada_compra',
  'entrada_compra_carrinho',
  'entrada_clube',
  'entrada_bonus',
  'saida_emissao',
  'saida_transferencia',
  'saida_expiracao',
  'ajuste_positivo',
  'ajuste_negativo',
] as const;

export const tipoMovManualSchema = z.enum(TIPOS_MOV_MANUAIS);
export const tipoMovAllSchema = z.enum(TIPOS_MOV_ALL);

export type TipoMovimentacaoManual = (typeof TIPOS_MOV_MANUAIS)[number];
export type TipoMovimentacaoAll = (typeof TIPOS_MOV_ALL)[number];

export const createMovimentacaoSchema = z
  .object({
    data_movimento: z.coerce.date(),
    tipo: tipoMovManualSchema,
    quantidade: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    custo_total_brl: z.number().nonnegative().optional(),
    descricao: z.string().trim().max(255).optional().nullable(),
  })
  .refine(
    (d) =>
      d.tipo !== 'entrada_compra' ||
      (typeof d.custo_total_brl === 'number' && d.custo_total_brl > 0),
    {
      path: ['custo_total_brl'],
      message: 'custo_total_brl obrigatório e > 0 para entrada_compra',
      params: { code: 'CUSTO_REQUIRED' },
    },
  )
  .refine(
    (d) =>
      d.tipo === 'entrada_compra' ||
      (typeof d.descricao === 'string' && d.descricao.trim().length > 0),
    {
      path: ['descricao'],
      message: 'descricao obrigatória para ajuste_positivo/ajuste_negativo',
      params: { code: 'DESCRICAO_REQUIRED_FOR_AJUSTE' },
    },
  );

export const deleteMovimentacaoSchema = z.object({
  motivo: z
    .string({ required_error: 'motivo obrigatório', invalid_type_error: 'motivo obrigatório' })
    .trim()
    .max(500)
    .refine((s) => s.length >= 10, {
      message: 'motivo deve ter ao menos 10 caracteres',
      params: { code: 'MOTIVO_REQUIRED' },
    }),
});

export const extratoQuerySchema = z.object({
  tipo: tipoMovAllSchema.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});

export type CreateMovimentacaoInput = z.infer<typeof createMovimentacaoSchema>;
export type DeleteMovimentacaoInput = z.infer<typeof deleteMovimentacaoSchema>;
export type ExtratoQuery = z.infer<typeof extratoQuerySchema>;
