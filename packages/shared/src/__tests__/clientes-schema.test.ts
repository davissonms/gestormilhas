import { describe, it, expect } from 'vitest';
import {
  createClienteSchema,
  updateClienteSchema,
  listClientesQuerySchema,
} from '../schemas/clientes.js';

describe('createClienteSchema', () => {
  const baseValid = {
    nome: 'Maria',
    data_adesao: '2026-01-01',
  };

  it('accepts minimum valid payload', () => {
    const res = createClienteSchema.safeParse(baseValid);
    expect(res.success).toBe(true);
  });

  it('rejects nome shorter than 2 chars', () => {
    const res = createClienteSchema.safeParse({ ...baseValid, nome: 'A' });
    expect(res.success).toBe(false);
  });

  it('accepts a known-valid CPF', () => {
    const res = createClienteSchema.safeParse({ ...baseValid, cpf: '529.982.247-25' });
    expect(res.success).toBe(true);
  });

  it('rejects invalid CPF with code INVALID_CPF', () => {
    const res = createClienteSchema.safeParse({ ...baseValid, cpf: '111.111.111-11' });
    expect(res.success).toBe(false);
    if (!res.success) {
      const cpfIssue = res.error.issues.find((i) => i.path[0] === 'cpf');
      expect(cpfIssue).toBeDefined();
      expect(((cpfIssue as any)?.params)?.code).toBe('INVALID_CPF');
    }
  });

  it('rejects future data_nascimento with FUTURE_BIRTHDATE', () => {
    const future = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365).toISOString();
    const res = createClienteSchema.safeParse({ ...baseValid, data_nascimento: future });
    expect(res.success).toBe(false);
    if (!res.success) {
      const issue = res.error.issues.find((i) => i.path[0] === 'data_nascimento');
      expect(((issue as any)?.params)?.code).toBe('FUTURE_BIRTHDATE');
    }
  });

  it('rejects data_renovacao <= data_adesao with RENOVATION_BEFORE_ADHESION', () => {
    const res = createClienteSchema.safeParse({
      ...baseValid,
      data_adesao: '2026-01-01',
      data_renovacao: '2025-12-31',
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      const issue = res.error.issues.find((i) => i.path[0] === 'data_renovacao');
      expect(((issue as any)?.params)?.code).toBe('RENOVATION_BEFORE_ADHESION');
    }
  });

  it('accepts data_renovacao > data_adesao', () => {
    const res = createClienteSchema.safeParse({
      ...baseValid,
      data_adesao: '2026-01-01',
      data_renovacao: '2027-01-01',
    });
    expect(res.success).toBe(true);
  });

  it('rejects email malformed', () => {
    const res = createClienteSchema.safeParse({ ...baseValid, email: 'not-an-email' });
    expect(res.success).toBe(false);
  });
});

describe('updateClienteSchema', () => {
  it('accepts empty patch', () => {
    expect(updateClienteSchema.safeParse({}).success).toBe(true);
  });
  it('accepts partial patch (only nome)', () => {
    expect(updateClienteSchema.safeParse({ nome: 'Nova' }).success).toBe(true);
  });
  it('still validates CPF when provided', () => {
    expect(updateClienteSchema.safeParse({ cpf: '111.111.111-11' }).success).toBe(false);
  });
});

describe('listClientesQuerySchema', () => {
  it('applies defaults page=1, pageSize=25, include_archived=false', () => {
    const res = listClientesQuerySchema.parse({});
    expect(res.page).toBe(1);
    expect(res.pageSize).toBe(25);
    expect(res.include_archived).toBe(false);
  });
  it('caps pageSize at 100', () => {
    expect(listClientesQuerySchema.safeParse({ pageSize: 999 }).success).toBe(false);
  });
  it('coerces include_archived="true" to boolean', () => {
    const res = listClientesQuerySchema.parse({ include_archived: 'true' });
    expect(res.include_archived).toBe(true);
  });
});
