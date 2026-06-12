/**
 * <DataTable> — tabela genérica paginada com fallback de cards em mobile (D-24).
 *
 * Sem deps externas (não consumimos @tanstack/react-table para manter o bundle leve).
 * Suporta colunas tipadas, paginação controlada externamente, loading, empty.
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface DataTableColumn<Row> {
  key: string;
  header: React.ReactNode;
  render: (row: Row) => React.ReactNode;
  className?: string;
}

export interface DataTablePagination {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}

export interface DataTableProps<Row> {
  columns: DataTableColumn<Row>[];
  rows: Row[];
  keyExtractor: (row: Row) => string;
  pagination?: DataTablePagination;
  loading?: boolean;
  empty?: React.ReactNode;
  onRowClick?: (row: Row) => void;
  renderMobileCard?: (row: Row) => React.ReactNode;
  /** Optional accessible caption */
  caption?: React.ReactNode;
}

export function DataTable<Row>({
  columns,
  rows,
  keyExtractor,
  pagination,
  loading,
  empty,
  onRowClick,
  renderMobileCard,
  caption,
}: DataTableProps<Row>) {
  if (loading) {
    return (
      <div
        role="status"
        aria-label="Carregando"
        className="flex items-center justify-center py-12 text-neutral-500"
        data-testid="datatable-loading"
      >
        <svg
          aria-hidden="true"
          className="animate-spin h-6 w-6 text-primary-500"
          viewBox="0 0 24 24"
          fill="none"
        >
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
          <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" />
        </svg>
      </div>
    );
  }

  if (!rows.length) {
    return <div data-testid="datatable-empty">{empty}</div>;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Desktop: real table */}
      <div className="hidden md:block overflow-x-auto rounded-md border border-neutral-200 bg-neutral-0">
        <table className="w-full text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="border-b border-neutral-200 bg-neutral-50/60">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    'text-left px-4 py-3 font-medium text-neutral-700',
                    c.className,
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={keyExtractor(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'border-b border-neutral-100 last:border-b-0',
                  onRowClick && 'cursor-pointer hover:bg-neutral-50',
                )}
                data-testid="datatable-row"
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn('px-4 py-3 text-neutral-900', c.className)}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: list of cards */}
      <div className="md:hidden flex flex-col gap-2">
        {rows.map((row) => (
          <div
            key={keyExtractor(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={cn(
              'rounded-md border border-neutral-200 bg-neutral-0 p-3',
              onRowClick && 'cursor-pointer hover:bg-neutral-50',
            )}
            data-testid="datatable-card"
          >
            {renderMobileCard ? (
              renderMobileCard(row)
            ) : (
              <div className="flex flex-col gap-1 text-sm">
                {columns.map((c) => (
                  <div key={c.key} className="flex justify-between gap-2">
                    <span className="text-neutral-500">{c.header}</span>
                    <span className="text-neutral-900 text-right">{c.render(row)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {pagination && <DataTablePager pagination={pagination} />}
    </div>
  );
}

function DataTablePager({ pagination }: { pagination: DataTablePagination }) {
  const { page, pageSize, total, onChange } = pagination;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div
      className="flex items-center justify-between text-sm text-neutral-500"
      data-testid="datatable-pager"
    >
      <span>
        {from}–{to} de {total}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="px-3 py-1 rounded-md border border-neutral-300 hover:bg-neutral-100 disabled:opacity-50 disabled:cursor-not-allowed"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          aria-label="Página anterior"
        >
          Anterior
        </button>
        <span aria-live="polite">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          className="px-3 py-1 rounded-md border border-neutral-300 hover:bg-neutral-100 disabled:opacity-50 disabled:cursor-not-allowed"
          onClick={() => onChange(page + 1)}
          disabled={page >= totalPages}
          aria-label="Próxima página"
        >
          Próxima
        </button>
      </div>
    </div>
  );
}
