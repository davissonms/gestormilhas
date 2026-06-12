import { z } from 'zod';

/**
 * Auth request schemas (D-06, D-08).
 * Shared between Fastify (via fastify-type-provider-zod) and Web forms.
 */

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;

/** Refresh token travels in httpOnly cookie — body is empty. */
export const refreshSchema = z.object({});
export type RefreshInput = z.infer<typeof refreshSchema>;
