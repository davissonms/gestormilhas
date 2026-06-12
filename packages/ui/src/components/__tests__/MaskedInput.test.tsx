import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { MaskedInput, applyCpfMask, applyTelefoneMask } from '../MaskedInput.js';

describe('applyCpfMask', () => {
  it('formats partial inputs progressively', () => {
    expect(applyCpfMask('123')).toBe('123');
    expect(applyCpfMask('1234')).toBe('123.4');
    expect(applyCpfMask('1234567')).toBe('123.456.7');
    expect(applyCpfMask('12345678900')).toBe('123.456.789-00');
  });

  it('strips non-digits', () => {
    expect(applyCpfMask('abc123.456.789-00xyz')).toBe('123.456.789-00');
  });

  it('clamps to 11 digits', () => {
    expect(applyCpfMask('123456789001234')).toBe('123.456.789-00');
  });
});

describe('applyTelefoneMask', () => {
  it('formats mobile BR number', () => {
    expect(applyTelefoneMask('11999998888')).toBe('(11) 99999-8888');
  });
  it('formats landline', () => {
    expect(applyTelefoneMask('1133334444')).toBe('(11) 3333-4444');
  });
});

describe('<MaskedInput>', () => {
  it('renders masked value as user types CPF', async () => {
    function Wrapper() {
      const [value, setValue] = React.useState('');
      return (
        <MaskedInput
          label="CPF"
          mask="cpf"
          value={value}
          onChange={(_masked, raw) => setValue(raw)}
        />
      );
    }
    render(<Wrapper />);
    const input = screen.getByLabelText('CPF') as HTMLInputElement;
    await userEvent.type(input, '12345678900');
    expect(input.value).toBe('123.456.789-00');
  });

  it('calls onChange with (masked, raw)', async () => {
    const onChange = vi.fn();
    render(<MaskedInput label="CPF" mask="cpf" value="" onChange={onChange} />);
    const input = screen.getByLabelText('CPF') as HTMLInputElement;
    await userEvent.type(input, '1');
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1]!;
    expect(lastCall[0]).toBe('1');
    expect(lastCall[1]).toBe('1');
  });

  it('shows error message', () => {
    render(<MaskedInput label="CPF" mask="cpf" value="" error="CPF inválido" />);
    expect(screen.getByRole('alert')).toHaveTextContent('CPF inválido');
  });
});
