import { z } from 'zod';

/**
 * Standard pagination request shape.
 * `coerce` allows usage directly with Fastify querystring (which arrives as strings).
 */
export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});

export type PaginationInput = z.infer<typeof paginationSchema>;
