/**
 * Authenticated Onboarding API wrappers — consumed by gestor pages
 * (Plan 02-06): generate link, list submissions, review, import, discard.
 */
import { apiClient } from '../../lib/api-client.js';
import type {
  OnboardingImportResult,
  OnboardingLinkResponse,
  OnboardingResumoItem,
  OnboardingStatusValue,
} from '@gestormilhas/shared';

export type {
  OnboardingImportResult,
  OnboardingLinkResponse,
  OnboardingResumoItem,
  OnboardingStatusValue,
};

export interface ListOnboardingResumoResponse {
  items: OnboardingResumoItem[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ListOnboardingParams {
  status?: OnboardingStatusValue;
  page?: number;
  pageSize?: number;
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export function createOnboardingLink(): Promise<OnboardingLinkResponse> {
  return apiClient.post<OnboardingLinkResponse>('/onboarding/links');
}

export function listOnboarding(
  p: ListOnboardingParams = {},
): Promise<ListOnboardingResumoResponse> {
  const qs = buildQuery({
    status: p.status,
    page: p.page ?? 1,
    pageSize: p.pageSize ?? 25,
  });
  return apiClient.get<ListOnboardingResumoResponse>(`/onboarding/respostas${qs}`);
}

export interface OnboardingDetailResponse {
  form: {
    id: string;
    token: string;
    status: OnboardingStatusValue;
    respostas: unknown;
    lgpd_aceite_em: string | null;
    lgpd_aceite_ip: string | null;
    lgpd_aceite_user_agent: string | null;
    cliente_id: string | null;
    created_at: string;
    updated_at: string;
  };
}

export function getOnboardingDetail(id: string): Promise<OnboardingDetailResponse> {
  return apiClient.get<OnboardingDetailResponse>(`/onboarding/respostas/${id}`);
}

export function importOnboarding(id: string): Promise<OnboardingImportResult> {
  return apiClient.post<OnboardingImportResult>(`/onboarding/${id}/importar`);
}

export function discardOnboarding(id: string): Promise<{ ok: true }> {
  return apiClient.post<{ ok: true }>(`/onboarding/${id}/descartar`);
}
