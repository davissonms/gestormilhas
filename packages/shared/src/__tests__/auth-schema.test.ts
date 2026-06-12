import { describe, it, expect } from 'vitest';
import { ZodError } from 'zod';
import { loginSchema, refreshSchema } from '../schemas/auth.js';
import { paginationSchema } from '../schemas/pagination.js';
import { jwtPayloadSchema } from '../types/jwt-payload.js';

describe('loginSchema', () => {
  it('accepts a valid login payload', () => {
    const out = loginSchema.parse({ email: 'a@b.com', password: 'changeme' });
    expect(out.email).toBe('a@b.com');
    expect(out.password).toBe('changeme');
  });

  it('rejects invalid email AND short password with two issues', () => {
    try {
      loginSchema.parse({ email: 'not-an-email', password: 'x' });
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(ZodError);
      const ze = e as ZodError;
      expect(ze.issues).toHaveLength(2);
      const paths = ze.issues.map((i) => i.path[0]).sort();
      expect(paths).toEqual(['email', 'password']);
    }
  });

  it('rejects password longer than 128 chars', () => {
    expect(() =>
      loginSchema.parse({ email: 'a@b.com', password: 'a'.repeat(129) }),
    ).toThrow(ZodError);
  });
});

describe('refreshSchema', () => {
  it('accepts empty object (token comes from cookie)', () => {
    expect(refreshSchema.parse({})).toEqual({});
  });
});

describe('paginationSchema', () => {
  it('defaults page=1 and pageSize=20', () => {
    const out = paginationSchema.parse({});
    expect(out.page).toBe(1);
    expect(out.pageSize).toBe(20);
  });

  it('coerces stringified numbers (querystring path)', () => {
    const out = paginationSchema.parse({ page: '3', pageSize: '50' });
    expect(out.page).toBe(3);
    expect(out.pageSize).toBe(50);
  });

  it('caps pageSize at 100', () => {
    expect(() => paginationSchema.parse({ pageSize: 101 })).toThrow(ZodError);
  });

  it('rejects non-positive page', () => {
    expect(() => paginationSchema.parse({ page: 0 })).toThrow(ZodError);
  });
});

describe('jwtPayloadSchema', () => {
  const validPayload = {
    user_id: '00000000-0000-0000-0000-000000000001',
    tenant_id: '00000000-0000-0000-0000-000000000002',
    role: 'admin' as const,
    iat: 1700000000,
    exp: 1700000900,
  };

  it('accepts a valid payload', () => {
    expect(jwtPayloadSchema.parse(validPayload)).toEqual(validPayload);
  });

  it('rejects missing tenant_id', () => {
    const { tenant_id: _omit, ...rest } = validPayload;
    expect(() => jwtPayloadSchema.parse(rest)).toThrow(ZodError);
  });

  it('rejects unknown role', () => {
    expect(() => jwtPayloadSchema.parse({ ...validPayload, role: 'root' })).toThrow(ZodError);
  });
});
