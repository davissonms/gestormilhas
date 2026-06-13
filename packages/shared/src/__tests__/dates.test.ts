import { describe, it, expect } from 'vitest';
import { addMonths } from '../dates.js';

function utc(y: number, m: number, d: number, h = 0, mi = 0, s = 0, ms = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, h, mi, s, ms));
}

describe('addMonths — clamp de fim de mês (Mi-#3 plan-check 03-04)', () => {
  it('31 jan + 1 mês em ano não-bissexto → 28 fev', () => {
    expect(addMonths(utc(2026, 1, 31), 1).toISOString()).toBe(
      utc(2026, 2, 28).toISOString(),
    );
  });

  it('31 jan + 1 mês em ano bissexto → 29 fev', () => {
    expect(addMonths(utc(2024, 1, 31), 1).toISOString()).toBe(
      utc(2024, 2, 29).toISOString(),
    );
  });

  it('31 mar + 1 mês → 30 abr (clamp para abril)', () => {
    expect(addMonths(utc(2026, 3, 31), 1).toISOString()).toBe(
      utc(2026, 4, 30).toISOString(),
    );
  });

  it('30 dez + 1 mês → 30 jan (sem clamp)', () => {
    expect(addMonths(utc(2026, 12, 30), 1).toISOString()).toBe(
      utc(2027, 1, 30).toISOString(),
    );
  });

  it('31 dez + 1 mês → 31 jan (próximo ano, sem clamp)', () => {
    expect(addMonths(utc(2026, 12, 31), 1).toISOString()).toBe(
      utc(2027, 1, 31).toISOString(),
    );
  });

  it('15 jan + 1 mês → 15 fev (sem clamp, dia válido)', () => {
    expect(addMonths(utc(2026, 1, 15), 1).toISOString()).toBe(
      utc(2026, 2, 15).toISOString(),
    );
  });

  it('preserva hora/min/seg em UTC (sem DST drift)', () => {
    const out = addMonths(utc(2026, 1, 15, 13, 45, 7, 123), 1);
    expect(out.getUTCHours()).toBe(13);
    expect(out.getUTCMinutes()).toBe(45);
    expect(out.getUTCSeconds()).toBe(7);
    expect(out.getUTCMilliseconds()).toBe(123);
  });

  it('aceita n negativo (subtração) com clamp', () => {
    // 31 mar - 1 mês → 28 fev (2026 não-bissexto).
    expect(addMonths(utc(2026, 3, 31), -1).toISOString()).toBe(
      utc(2026, 2, 28).toISOString(),
    );
  });

  it('overflow de ano (15 jan + 12 meses) → 15 jan ano seguinte', () => {
    expect(addMonths(utc(2026, 1, 15), 12).toISOString()).toBe(
      utc(2027, 1, 15).toISOString(),
    );
  });
});
