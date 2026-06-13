/**
 * ContaPrograma serializers (Plan 03-02).
 *
 * Junta a row escrita (Prisma `ContaPrograma`) com o saldo derivado
 * (`SaldoConta`) num payload do envelope. Decimal/BigInt do Postgres
 * → number JSON-safe; date → ISO `YYYY-MM-DD` ou ISO 8601.
 */
import type { ContaPrograma, Prisma } from '@prisma/client';
import type {
  ContaDetail,
  ContaListItem,
  SaldoConta,
} from '@gestormilhas/shared';

/**
 * Forma raw da row retornada por `SELECT * FROM v_saldo_conta WHERE ...`
 * via `$queryRaw`. Prisma desserializa BIGINT como bigint, DECIMAL como
 * `Prisma.Decimal`, DATE como `Date`.
 */
export interface RawSaldoView {
  conta_programa_id: string;
  saldo: bigint;
  custo_acumulado_entradas: Prisma.Decimal | null;
  milhas_acumuladas_entradas: bigint;
  data_ultima_movimentacao: Date | null;
}

const EMPTY_SALDO: SaldoConta = {
  saldo: 0,
  cpm_medio_brl: 0,
  custo_acumulado_entradas_brl: 0,
  milhas_acumuladas_entradas: 0,
  data_ultima_movimentacao: null,
};

/** Round half-up to `digits` casas decimais. */
function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Converte uma row da view em `SaldoConta`. */
export function serializeSaldo(view: RawSaldoView | null | undefined): SaldoConta {
  if (!view) return { ...EMPTY_SALDO };
  const custo = view.custo_acumulado_entradas
    ? Number(view.custo_acumulado_entradas.toString())
    : 0;
  const milhas = Number(view.milhas_acumuladas_entradas);
  // CPM = (custo / milhas) * 1000 — BRL por 1000 milhas
  const cpm = milhas > 0 ? (custo / milhas) * 1000 : 0;
  return {
    saldo: Number(view.saldo),
    cpm_medio_brl: round(cpm, 4),
    custo_acumulado_entradas_brl: round(custo, 2),
    milhas_acumuladas_entradas: milhas,
    data_ultima_movimentacao: view.data_ultima_movimentacao
      ? view.data_ultima_movimentacao.toISOString().slice(0, 10)
      : null,
  };
}

function baseFields(row: ContaPrograma) {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    cliente_id: row.cliente_id,
    programa: row.programa,
    tipo_programa: row.tipo_programa,
    numero_conta: row.numero_conta,
    status: row.status,
    saldo_atualizado_em: row.saldo_atualizado_em
      ? row.saldo_atualizado_em.toISOString().slice(0, 10)
      : null,
    proximo_lembrete_saldo: row.proximo_lembrete_saldo
      ? row.proximo_lembrete_saldo.toISOString().slice(0, 10)
      : null,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
    deleted_at: row.deleted_at ? row.deleted_at.toISOString() : null,
  };
}

export function serializeConta(row: ContaPrograma, saldo: SaldoConta): ContaListItem {
  return { ...baseFields(row), saldo };
}

/**
 * `precisa_conferir`:
 *   - true se `saldo_atualizado_em IS NULL` (nunca foi conferido);
 *   - true se `proximo_lembrete_saldo <= hoje` (lembrete venceu);
 *   - false caso contrário.
 *
 * `today` é parametrizável para testes determinísticos.
 */
export function precisaConferirHoje(
  row: Pick<ContaPrograma, 'saldo_atualizado_em' | 'proximo_lembrete_saldo'>,
  today: Date = new Date(),
): boolean {
  if (row.saldo_atualizado_em === null) return true;
  if (row.proximo_lembrete_saldo === null) return true;
  // Comparar por YYYY-MM-DD evita drift de fuso (D-13: America/Sao_Paulo).
  const dueIso = row.proximo_lembrete_saldo.toISOString().slice(0, 10);
  const todayIso = today.toISOString().slice(0, 10);
  return dueIso <= todayIso;
}

export function serializeContaDetail(
  row: ContaPrograma,
  saldo: SaldoConta,
  today?: Date,
): ContaDetail {
  return {
    ...baseFields(row),
    saldo,
    precisa_conferir: precisaConferirHoje(row, today),
  };
}
