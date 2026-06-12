/**
 * Idade derived helper (D-03, CLI-02).
 *
 * Age is NEVER persisted — always computed from `data_nascimento` at read time.
 * Used by both API serializers (apps/api) and Web display (apps/web).
 *
 * Algorithm: `floor((now - dob) / 365.25 days)` — simple, monotonic, off-by-one
 * on leap years is acceptable for our use case (display-only).
 */
export function idade(
  dob: Date | string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (dob === null || dob === undefined) return null;
  const d = typeof dob === 'string' ? new Date(dob) : dob;
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  const ms = now.getTime() - d.getTime();
  if (ms < 0) return 0;
  return Math.floor(ms / (365.25 * 24 * 60 * 60 * 1000));
}
