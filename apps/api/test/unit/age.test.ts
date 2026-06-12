import { describe, it, expect } from 'vitest';
import { idade } from '../../src/lib/age.js';

describe('idade()', () => {
  const fixedNow = new Date('2026-06-12T12:00:00.000Z');

  it('returns null for null/undefined input', () => {
    expect(idade(null, fixedNow)).toBeNull();
    expect(idade(undefined, fixedNow)).toBeNull();
  });

  it('returns null for invalid string', () => {
    expect(idade('not-a-date', fixedNow)).toBeNull();
  });

  it('computes age from a Date instance', () => {
    expect(idade(new Date('1990-01-01T00:00:00.000Z'), fixedNow)).toBe(36);
  });

  it('computes age from an ISO string', () => {
    expect(idade('1990-06-12', fixedNow)).toBe(36);
  });

  it('returns 0 for future birthdates (no negatives)', () => {
    expect(idade('2030-01-01', fixedNow)).toBe(0);
  });

  it('returns 0 for a newborn (today)', () => {
    expect(idade(fixedNow, fixedNow)).toBe(0);
  });

  it('handles a 1-year-old correctly', () => {
    // 2025-06-13 → 364 days before 2026-06-12T12:00Z → still 0
    expect(idade('2025-06-13', fixedNow)).toBe(0);
    // 2025-06-11 → 366.5 days before → floor(366.5/365.25)=1
    expect(idade('2025-06-11', fixedNow)).toBe(1);
  });
});
