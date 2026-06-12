/**
 * Generate a 64-character URL-safe random token for FormularioOnboarding (D-15).
 *
 * Uses crypto.randomBytes(48) → base64url (66 chars) trimmed to 64. That is
 * roughly 384 bits of entropy — well beyond brute-force enumeration in any
 * realistic attacker budget (T-02-21 disposition: accepted).
 */
import { randomBytes } from 'node:crypto';

export function generateOnboardingToken(): string {
  return randomBytes(48).toString('base64url').slice(0, 64);
}
