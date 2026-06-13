/** Small client-side formatters for BR locale. */

export function formatDateBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

/** Convert ISO datetime to YYYY-MM-DD for <input type="date">. */
export function isoToDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/** Format integer miles with pt-BR thousands separator. Sign optional. */
export function formatMilhas(n: number | null | undefined, opts: { sign?: boolean } = {}): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const abs = Math.abs(Math.trunc(n));
  const formatted = abs.toLocaleString('pt-BR');
  if (opts.sign) {
    if (n > 0) return `+${formatted}`;
    if (n < 0) return `-${formatted}`;
  }
  return formatted;
}

/** Format BRL amount. */
export function formatBRL(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return n.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Format CPM (BRL per 1000 miles). Shows R$ X,XXXX / 1k. */
export function formatCPM(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n) || n === 0) return '—';
  const v = n.toLocaleString('pt-BR', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
  return `R$ ${v} / 1k`;
}

export function statusBadgeVariant(
  status: 'ativo' | 'inativo' | 'pausado' | null | undefined,
): 'success' | 'neutral' | 'warning' {
  if (status === 'ativo') return 'success';
  if (status === 'pausado') return 'warning';
  return 'neutral';
}
