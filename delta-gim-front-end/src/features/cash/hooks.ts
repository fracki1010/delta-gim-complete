import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { SLOW_INTERVAL_MS } from '../../lib/live';
import { getCash } from './api';
import type { CashRange } from './types';

/** Admin cash register for one window; the window is part of the cache key. */
export function useCash(range: CashRange) {
  return useQuery({
    queryKey: queryKeys.cash.register(range.from ?? '', range.to ?? ''),
    queryFn: () => getCash(range),
    refetchInterval: SLOW_INTERVAL_MS,
  });
}
