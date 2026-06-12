import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api-client.js';

/**
 * Shared TanStack Query client.
 * - 30s staleTime keeps the empty /clientes page from refetching aggressively.
 * - Retry only on server errors (>= 500); never retry 4xx (auth/validation surfaces).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 500 && failureCount < 1) return true;
        return false;
      },
    },
    mutations: {
      retry: false,
    },
  },
});
