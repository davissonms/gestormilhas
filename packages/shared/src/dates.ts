/**
 * Pure date helpers shared between API and Web.
 *
 * `addMonths(date, n)` — calendar-month addition with end-of-month clamp.
 *   Date.UTC math (no DST issues), idempotent for any positive/negative `n`.
 *
 * Rationale (Phase 3, Plan 03-04 / PROG-04):
 *   Used to compute `proximo_lembrete_saldo = data + 1 mês` após confirmação
 *   manual de saldo. JavaScript's nativa `setMonth` overflows ("31 jan + 1m
 *   → 03 mar"), o que produz `proximo_lembrete_saldo = 03/03` quando a
 *   conferência foi feita em 31/01. Esse comportamento corrompe a semântica
 *   do lembrete mensal ("dispare em 1 mês"). Clamp manual garante:
 *     addMonths(2026-01-31, 1) → 2026-02-28
 *     addMonths(2024-01-31, 1) → 2024-02-29  (bissexto)
 *     addMonths(2026-03-31, 1) → 2026-04-30
 *     addMonths(2026-12-31, 1) → 2027-01-31  (sem clamp — Jan tem 31 dias)
 *
 * Implementação:
 *   - Trabalha em UTC para evitar saltos de DST/timezone.
 *   - Dia destino = min(diaOriginal, ultimoDiaDoMesDestino).
 */

/** Último dia (UTC) do mês {year, month} onde month é 0-indexado (0=Jan). */
function lastDayOfMonthUTC(year: number, monthIndex: number): number {
  // Dia 0 do mês seguinte == último dia do mês corrente.
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Adiciona `n` meses calendário a `date`, com clamp para o último dia do mês
 * destino quando o dia original não existe lá. Retorna NOVA `Date` em UTC.
 *
 * Aceita `n` negativo (subtrai meses). Preserva hora/min/seg/ms em UTC.
 */
export function addMonths(date: Date, n: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  const h = date.getUTCHours();
  const mi = date.getUTCMinutes();
  const s = date.getUTCSeconds();
  const ms = date.getUTCMilliseconds();

  // Normaliza ano/mês destino (lida com overflow negativo e positivo).
  const totalMonths = m + n;
  const targetYear = y + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;

  const lastDay = lastDayOfMonthUTC(targetYear, targetMonth);
  const targetDay = Math.min(d, lastDay);

  return new Date(Date.UTC(targetYear, targetMonth, targetDay, h, mi, s, ms));
}
