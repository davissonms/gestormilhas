/**
 * Schemas para o endpoint GET /api/v1/lembretes (Plan 03-04, D-11).
 *
 * Phase 3 só lista lembretes pendentes (job de disparo é Fase 5/6); status
 * default = 'pendente'. Paginação obrigatória.
 */
import { z } from 'zod';

export const LEMBRETE_STATUSES = [
  'pendente',
  'disparado',
  'resolvido',
  'ignorado',
] as const;

export const LEMBRETE_CANAIS = ['painel', 'email', 'whatsapp'] as const;

export type LembreteStatus = (typeof LEMBRETE_STATUSES)[number];
export type LembreteCanal = (typeof LEMBRETE_CANAIS)[number];

export const listLembretesQuerySchema = z.object({
  status: z.enum(LEMBRETE_STATUSES).optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});

export type ListLembretesQuery = z.infer<typeof listLembretesQuerySchema>;
