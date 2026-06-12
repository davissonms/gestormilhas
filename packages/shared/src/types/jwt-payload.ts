import { z } from 'zod';

/**
 * JWT payload shape (D-08).
 * Access token carries enough to enforce tenant isolation without DB lookup.
 */
export interface JwtPayload {
  user_id: string;
  tenant_id: string;
  role: 'admin' | 'operador';
  iat: number;
  exp: number;
}

export const jwtPayloadSchema = z.object({
  user_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  role: z.enum(['admin', 'operador']),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().nonnegative(),
});

export type JwtPayloadParsed = z.infer<typeof jwtPayloadSchema>;
