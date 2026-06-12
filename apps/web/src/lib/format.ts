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

export function statusBadgeVariant(
  status: 'ativo' | 'inativo' | 'pausado' | null | undefined,
): 'success' | 'neutral' | 'warning' {
  if (status === 'ativo') return 'success';
  if (status === 'pausado') return 'warning';
  return 'neutral';
}
