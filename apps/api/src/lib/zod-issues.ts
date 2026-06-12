/**
 * Convert Zod issues to the canonical envelope error array.
 * Maps known `params.code` (set via `.refine(...)`/`.superRefine(...)`) to
 * domain-specific codes (INVALID_CPF, FUTURE_BIRTHDATE, ...). Falls back to
 * VALIDATION_ERROR.
 */
import type { z } from 'zod';
import type { ApiError } from '@gestormilhas/shared';

export function zodIssuesToApiErrors(err: z.ZodError): ApiError[] {
  return err.issues.map((issue) => {
    const code =
      ((issue as any).params?.code as string | undefined) ?? 'VALIDATION_ERROR';
    const field = issue.path.length > 0 ? issue.path.join('.') : undefined;
    const apiErr: ApiError = field
      ? { code, message: issue.message, field }
      : { code, message: issue.message };
    return apiErr;
  });
}
