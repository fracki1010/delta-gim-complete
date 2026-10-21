import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { getAgenda } from './api';

/**
 * One query per visible week. Date-only keys keep the cache stable across
 * re-renders, and `keepPreviousData` keeps the last week visible while the next
 * week loads.
 */
export function useAgenda(from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.sessions.agenda(from, to),
    queryFn: () => getAgenda(from, to),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}
