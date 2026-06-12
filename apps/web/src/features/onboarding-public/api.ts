/**
 * Public onboarding API wrappers — consumed only by the public form (no auth).
 * All calls go through `publicApiClient` so the gestor refresh cookie is NEVER
 * sent (T-02-32 mitigation).
 */
import { publicApiClient } from '../../lib/api-client.js';
import type {
  OnboardingPublicSchemaResponse,
  SubmitOnboardingInput,
} from '@gestormilhas/shared';

export type PublicOnboardingForm = OnboardingPublicSchemaResponse;

export function getPublicForm(token: string): Promise<PublicOnboardingForm> {
  return publicApiClient.get<PublicOnboardingForm>(`/public/onboarding/${token}`);
}

export function submitPublicForm(
  token: string,
  payload: SubmitOnboardingInput,
): Promise<{ ok: true; form_id: string }> {
  return publicApiClient.post(`/public/onboarding/${token}`, payload);
}
