import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { SLOW_INTERVAL_MS } from '../../lib/live';
import { getAnalyticsOverview } from './api';

/** Tenant-wide admin metrics for the selected window. */
export function useAnalyticsOverview(from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.analytics.overview(from, to),
    queryFn: () => getAnalyticsOverview(from, to),
    // Switching presets back and forth should not refetch a window we just read.
    staleTime: 60_000,
    refetchInterval: SLOW_INTERVAL_MS,
  });
}
