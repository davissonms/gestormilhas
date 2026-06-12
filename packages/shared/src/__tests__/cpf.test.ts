import { describe, it, expect } from 'vitest';
import { validarCPF, normalizarCPF, formatCPF } from '../cpf.js';

describe('normalizarCPF', () => {
  it('strips formatting', () => {
    expect(normalizarCPF('529.982.247-25')).toBe('52998224725');
  });
  it('returns empty for non-string', () => {
    expect(normalizarCPF(null)).toBe('');
    expect(normalizarCPF(undefined)).toBe('');
  });
  it('preserves already-normalized', () => {
    expect(normalizarCPF('52998224725')).toBe('52998224725');
  });
});

describe('validarCPF', () => {
  it('accepts a known-valid CPF (formatted)', () => {
    expect(validarCPF('529.982.247-25')).toBe(true);
  });
  it('accepts a known-valid CPF (digits only)', () => {
    expect(validarCPF('52998224725')).toBe(true);
  });
  it('rejects all-equal digits', () => {
    expect(validarCPF('111.111.111-11')).toBe(false);
    expect(validarCPF('00000000000')).toBe(false);
  });
  it('rejects invalid check digit', () => {
    expect(validarCPF('123.456.789-00')).toBe(false);
  });
  it('rejects empty / non-string', () => {
    expect(validarCPF('')).toBe(false);
    expect(validarCPF('abc')).toBe(false);
    expect(validarCPF(null)).toBe(false);
    expect(validarCPF(undefined)).toBe(false);
  });
  it('rejects wrong length', () => {
    expect(validarCPF('1234567890')).toBe(false);
    expect(validarCPF('123456789012')).toBe(false);
  });
});

describe('formatCPF', () => {
  it('formats 11-digit input', () => {
    expect(formatCPF('52998224725')).toBe('529.982.247-25');
  });
  it('returns null for wrong length', () => {
    expect(formatCPF('123')).toBeNull();
  });
});
