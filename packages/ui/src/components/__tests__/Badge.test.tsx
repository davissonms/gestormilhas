import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Badge } from '../Badge.js';

describe('<Badge>', () => {
  it('renders children', () => {
    render(<Badge>ativo</Badge>);
    expect(screen.getByText('ativo')).toBeInTheDocument();
  });

  it('applies variant class', () => {
    render(<Badge variant="success">ok</Badge>);
    expect(screen.getByText('ok').className).toMatch(/success/);
  });
});
