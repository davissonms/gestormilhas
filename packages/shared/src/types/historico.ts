/**
 * Timeline event contract (D-09, CLI-04).
 *
 * Phase 2 returns `{ items: [], has_more: false }` from
 * `GET /api/v1/clientes/:id/historico`. The discriminated union is defined
 * NOW so Phase 4+ (emissões), Phase 5 (transferências), Phase 3
 * (movimentações) and Phase 6 (demandas) can append without breaking the
 * contract — frontends already type the variants.
 */
export interface TimelineEventBase {
  at: string; // ISO 8601
  summary: string;
  actor_user_id?: string | null;
}

export type TimelineEvent =
  | (TimelineEventBase & { type: 'cliente_created' })
  | (TimelineEventBase & { type: 'cliente_updated'; changes: Record<string, unknown> })
  | (TimelineEventBase & { type: 'emissao'; emissao_id: string })
  | (TimelineEventBase & { type: 'transferencia'; transferencia_id: string })
  | (TimelineEventBase & { type: 'movimentacao'; movimentacao_id: string })
  | (TimelineEventBase & { type: 'demanda'; demanda_id: string });

export interface HistoricoResponse {
  items: TimelineEvent[];
  has_more: boolean;
}
