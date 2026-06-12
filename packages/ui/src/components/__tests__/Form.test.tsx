import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Form, FormField } from '../Form.js';

describe('<Form> + <FormField>', () => {
  it('submit serializes named inputs', async () => {
    const onSubmit = vi.fn();
    render(
      <Form onSubmit={onSubmit}>
        <FormField name="nome" label="Nome">
          <input id="nome" name="nome" defaultValue="Ana" />
        </FormField>
        <button type="submit">Salvar</button>
      </Form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const firstCall = onSubmit.mock.calls[0]!;
    expect(firstCall[0]).toEqual({ nome: 'Ana' });
  });

  it('FormField renders error message', () => {
    render(
      <FormField name="email" label="E-mail" error="E-mail inválido">
        <input id="email" name="email" />
      </FormField>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('E-mail inválido');
  });

  it('FormField renders hint when no error', () => {
    render(
      <FormField name="cpf" label="CPF" hint="Apenas números">
        <input id="cpf" name="cpf" />
      </FormField>,
    );
    expect(screen.getByText('Apenas números')).toBeInTheDocument();
  });
});
