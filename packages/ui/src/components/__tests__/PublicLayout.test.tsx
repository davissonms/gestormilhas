import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PublicLayout } from '../PublicLayout.js';

describe('<PublicLayout>', () => {
  it('renders header, children and LGPD footer', () => {
    render(
      <PublicLayout>
        <p>form goes here</p>
      </PublicLayout>,
    );
    expect(screen.getByTestId('public-layout-header')).toBeInTheDocument();
    expect(screen.getByTestId('public-layout-main')).toBeInTheDocument();
    expect(screen.getByText('form goes here')).toBeInTheDocument();
    expect(screen.getByTestId('public-layout-footer').textContent).toMatch(/LGPD/);
  });

  it('shows the tenant name when provided', () => {
    render(
      <PublicLayout tenantNome="Agência Alfa">
        <span>body</span>
      </PublicLayout>,
    );
    expect(screen.getByTestId('public-layout-tenant')).toHaveTextContent('Agência Alfa');
  });

  it('does NOT render the AppShell hamburger (no sidebar)', () => {
    render(
      <PublicLayout>
        <span>body</span>
      </PublicLayout>,
    );
    expect(screen.queryByTestId('app-shell-hamburger')).not.toBeInTheDocument();
  });

  it('accepts custom LGPD notice override', () => {
    render(
      <PublicLayout lgpdNotice={<span>custom-notice-xyz</span>}>
        <span>body</span>
      </PublicLayout>,
    );
    expect(screen.getByText('custom-notice-xyz')).toBeInTheDocument();
  });
});
