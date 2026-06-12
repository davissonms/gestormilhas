/**
 * Onboarding response types — shapes the routes serialize back.
 */
import type { OnboardingStatusValue } from '../schemas/onboarding.js';

export interface OnboardingLinkResponse {
  id: string;
  token: string;
  url: string;
  qr_code_base64: string;
  status: OnboardingStatusValue;
}

export interface OnboardingPublicSchemaResponse {
  tenant_nome: string;
  status: 'enviado' | 'respondido';
  schema: unknown;
}

export interface OnboardingResumoItem {
  id: string;
  token: string;
  status: OnboardingStatusValue;
  created_at: string;
  lgpd_aceite_em: string | null;
  cliente_id: string | null;
  resumo: {
    nome: string | null;
    cpf_masked: string | null;
    passageiros_count: number;
    programas_count: number;
  };
}

export interface OnboardingImportResult {
  form_id: string;
  cliente_id: string;
  created: boolean;
  passageiros_count: number;
  programas_declarados_count: number;
}
