import { describe, it, expect } from 'vitest';
import { ok, fail, failMany, type ApiResponse } from '../api-envelope.js';
import { ERROR_CODES } from '../error-codes.js';

describe('api-envelope', () => {
  it('ok() builds a success envelope', () => {
    const r = ok({ id: 1 });
    expect(r.success).toBe(true);
    expect(r.data).toEqual({ id: 1 });
    expect(r.message).toBeNull();
    expect(r.errors).toBeNull();
    expect(typeof r.timestamp).toBe('string');
    // ISO 8601
    expect(() => new Date(r.timestamp).toISOString()).not.toThrow();
  });

  it('ok() accepts an optional message', () => {
    const r = ok({ id: 1 }, 'created');
    expect(r.message).toBe('created');
  });

  it('fail() builds a failure envelope with one error', () => {
    const r = fail(ERROR_CODES.AUTH_INVALID_CREDENTIALS, 'wrong credentials');
    expect(r.success).toBe(false);
    expect(r.data).toBeNull();
    expect(r.message).toBe('wrong credentials');
    expect(r.errors).toHaveLength(1);
    expect(r.errors![0]!.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(r.errors![0]!.message).toBe('wrong credentials');
  });

  it('fail() includes field when provided', () => {
    const r = fail(ERROR_CODES.VALIDATION_ERROR, 'invalid email', 'email');
    expect(r.errors![0]!.field).toBe('email');
  });

  it('failMany() builds an envelope with multiple errors', () => {
    const r = failMany([
      { code: 'VALIDATION_ERROR', message: 'a', field: 'x' },
      { code: 'VALIDATION_ERROR', message: 'b', field: 'y' },
    ]);
    expect(r.success).toBe(false);
    expect(r.errors).toHaveLength(2);
  });

  it('ApiResponse<T> type accepts generic T', () => {
    const r: ApiResponse<{ items: number[] }> = ok({ items: [1, 2] });
    expect(r.data?.items).toEqual([1, 2]);
  });
});
