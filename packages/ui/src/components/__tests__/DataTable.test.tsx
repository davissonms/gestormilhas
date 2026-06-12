import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, type DataTableColumn } from '../DataTable.js';

interface Row {
  id: string;
  nome: string;
  email: string;
}

const COLUMNS: DataTableColumn<Row>[] = [
  { key: 'nome', header: 'Nome', render: (r) => r.nome },
  { key: 'email', header: 'E-mail', render: (r) => r.email },
];

const ROWS: Row[] = [
  { id: '1', nome: 'Ana', email: 'ana@test.com' },
  { id: '2', nome: 'Bruno', email: 'bruno@test.com' },
];

describe('<DataTable>', () => {
  it('renders header and rows', () => {
    render(
      <DataTable
        columns={COLUMNS}
        rows={ROWS}
        keyExtractor={(r) => r.id}
      />,
    );
    // Headers appear in <th> (desktop) + as keys inside mobile cards;
    // both renders coexist in jsdom because tailwind media classes don't gate.
    expect(screen.getAllByText('Nome').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ana').length).toBeGreaterThan(0);
    expect(screen.getAllByText('bruno@test.com').length).toBeGreaterThan(0);
  });

  it('shows loading state', () => {
    render(
      <DataTable columns={COLUMNS} rows={[]} keyExtractor={(r) => r.id} loading />,
    );
    expect(screen.getByTestId('datatable-loading')).toBeInTheDocument();
  });

  it('shows empty slot when rows are empty', () => {
    render(
      <DataTable
        columns={COLUMNS}
        rows={[]}
        keyExtractor={(r) => r.id}
        empty={<div>Vazio</div>}
      />,
    );
    expect(screen.getByText('Vazio')).toBeInTheDocument();
  });

  it('pagination calls onChange when clicking next', async () => {
    const onChange = vi.fn();
    render(
      <DataTable
        columns={COLUMNS}
        rows={ROWS}
        keyExtractor={(r) => r.id}
        pagination={{ page: 1, pageSize: 2, total: 4, onChange }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /próxima/i }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('row click fires onRowClick', async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={COLUMNS}
        rows={ROWS}
        keyExtractor={(r) => r.id}
        onRowClick={onRowClick}
      />,
    );
    // Click row in desktop table (first matching cell text "Ana")
    const tableRows = screen.getAllByTestId('datatable-row');
    await userEvent.click(tableRows[0]!);
    expect(onRowClick).toHaveBeenCalledWith(ROWS[0]);
  });
});
