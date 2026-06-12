/**
 * CPF utilities (D-10). Shared between API and Web.
 *
 * - `normalizarCPF(input)`: strip all non-digits.
 * - `validarCPF(input)`: validate the two check digits per Receita Federal algorithm.
 * - `formatCPF(input)`: format as "XXX.XXX.XXX-XX" if normalized length === 11, else null.
 *
 * Pure TS, no external deps; safe to run in browser + node.
 */

export function normalizarCPF(input: string | null | undefined): string {
  if (typeof input !== 'string') return '';
  return input.replace(/\D/g, '');
}

export function validarCPF(input: string | null | undefined): boolean {
  const cpf = normalizarCPF(input);
  if (cpf.length !== 11) return false;
  // Reject sequences of identical digits ("111.111.111-11", etc.) — they pass
  // the modulus check arithmetically but are well-known invalid documents.
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  // First check digit
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(cpf[i]) * (10 - i);
  }
  let d1 = (sum * 10) % 11;
  if (d1 === 10) d1 = 0;
  if (d1 !== Number(cpf[9])) return false;

  // Second check digit
  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(cpf[i]) * (11 - i);
  }
  let d2 = (sum * 10) % 11;
  if (d2 === 10) d2 = 0;
  if (d2 !== Number(cpf[10])) return false;

  return true;
}

export function formatCPF(input: string | null | undefined): string | null {
  const cpf = normalizarCPF(input);
  if (cpf.length !== 11) return null;
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9, 11)}`;
}
