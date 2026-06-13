/**
 * Phase 3 — D-21. Seed list de programas para dropdown autocomplete no
 * frontend (form de criar conta_programa) e no onboarding (Fase 2).
 * Free text também é aceito para programas exóticos.
 */
export type TipoPrograma = 'aereo' | 'banco' | 'coalizao';

export interface SeedPrograma {
  nome: string;
  tipo: TipoPrograma;
}

export const SEED_PROGRAMAS: readonly SeedPrograma[] = [
  // Aéreos
  { nome: 'Smiles', tipo: 'aereo' },
  { nome: 'LATAM Pass', tipo: 'aereo' },
  { nome: 'TudoAzul', tipo: 'aereo' },
  { nome: 'TAP Miles&Go', tipo: 'aereo' },
  { nome: 'AAdvantage', tipo: 'aereo' },
  { nome: 'Connect Miles', tipo: 'aereo' },
  { nome: 'LifeMiles', tipo: 'aereo' },
  { nome: 'Iberia Plus', tipo: 'aereo' },
  { nome: 'Flying Blue', tipo: 'aereo' },
  // Bancos / carteiras
  { nome: 'Livelo', tipo: 'banco' },
  { nome: 'Esfera', tipo: 'banco' },
  { nome: 'MaxMilhas', tipo: 'banco' },
  { nome: 'Iupp', tipo: 'banco' },
  // Coalizão
  { nome: 'Dotz', tipo: 'coalizao' },
] as const;
