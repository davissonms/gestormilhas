import type { LembreteStatus, LembreteCanal } from '../schemas/lembretes.js';

export interface LembreteItem {
  id: string;
  tipo: string;
  entidade_tipo: string;
  entidade_id: string;
  cliente_id: string | null;
  disparar_em: string; // ISO 8601 timestamp
  canal: LembreteCanal;
  status: LembreteStatus;
  mensagem: string | null;
  created_at: string;
}

export interface ListLembretesResponse {
  items: LembreteItem[];
  total: number;
  page: number;
  pageSize: number;
}
