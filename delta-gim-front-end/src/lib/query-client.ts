import { QueryClient } from '@tanstack/react-query';

/**
 * Explicit, reviewable TanStack Query defaults for the application.
 *
 * Focus and reconnect refetches only fire for stale data, so `staleTime`
 * still protects recently read screens from redundant requests.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: 1,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

export const queryClient = createQueryClient();
