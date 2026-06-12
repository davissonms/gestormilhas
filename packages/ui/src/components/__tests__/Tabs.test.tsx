import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs } from '../Tabs.js';

const TABS = [
  { id: 'dados', label: 'Dados', content: <div>Painel Dados</div> },
  { id: 'passageiros', label: 'Passageiros', content: <div>Painel Pax</div> },
  { id: 'timeline', label: 'Timeline', content: <div>Painel Timeline</div> },
];

describe('<Tabs>', () => {
  it('renders first tab content by default', () => {
    render(<Tabs tabs={TABS} aria-label="cliente-tabs" />);
    expect(screen.getByText('Painel Dados')).toBeInTheDocument();
  });

  it('switches panel on click', async () => {
    render(<Tabs tabs={TABS} aria-label="cliente-tabs" />);
    await userEvent.click(screen.getByRole('tab', { name: 'Passageiros' }));
    expect(screen.getByText('Painel Pax')).toBeInTheDocument();
  });

  it('ArrowRight moves focus and selection', async () => {
    render(<Tabs tabs={TABS} aria-label="cliente-tabs" />);
    const first = screen.getByRole('tab', { name: 'Dados' });
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Passageiros' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
