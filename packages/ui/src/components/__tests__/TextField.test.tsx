import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TextField } from '../TextField.js';

describe('<TextField>', () => {
  it('associates label with input via htmlFor/id', () => {
    render(<TextField label="Email" placeholder="you@example.com" />);
    const input = screen.getByLabelText('Email');
    expect(input).toBeInTheDocument();
    expect(input.tagName).toBe('INPUT');
  });

  it('renders error and sets aria-invalid + aria-describedby', () => {
    render(<TextField label="Email" error="Email inválido" />);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const errorEl = screen.getByRole('alert');
    expect(errorEl).toHaveTextContent('Email inválido');
    expect(input.getAttribute('aria-describedby')).toContain(errorEl.id);
  });

  it('renders hint text when no error', () => {
    render(<TextField label="Senha" hint="Mínimo 8 caracteres" />);
    expect(screen.getByText('Mínimo 8 caracteres')).toBeInTheDocument();
  });

  it('does NOT set aria-invalid when no error', () => {
    render(<TextField label="Email" />);
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid');
  });
});
