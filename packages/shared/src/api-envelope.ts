/**
 * Canonical API response envelope (D-26).
 *
 * Every `/api/v1/*` endpoint MUST wrap its payload in this shape.
 * Stable contract — referenced by both API handlers and Web fetch layer.
 */

export interface ApiError {
  code: string;
  field?: string;
  message: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T | null;
  message: string | null;
  timestamp: string; // ISO 8601
  errors: ApiError[] | null;
}

/** Build a success envelope. */
export function ok<T>(data: T, message: string | null = null): ApiResponse<T> {
  return {
    success: true,
    data,
    message,
    timestamp: new Date().toISOString(),
    errors: null,
  };
}

/** Build a single-error failure envelope. */
export function fail(code: string, message: string, field?: string): ApiResponse<null> {
  const err: ApiError = field ? { code, message, field } : { code, message };
  return {
    success: false,
    data: null,
    message,
    timestamp: new Date().toISOString(),
    errors: [err],
  };
}

/** Build a multi-error failure envelope (e.g. Zod validation issues). */
export function failMany(errors: ApiError[], message: string | null = null): ApiResponse<null> {
  return {
    success: false,
    data: null,
    message,
    timestamp: new Date().toISOString(),
    errors,
  };
}
