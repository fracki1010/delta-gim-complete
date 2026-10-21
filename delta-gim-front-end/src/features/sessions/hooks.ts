import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { getAgenda, type AgendaFilters } from './api';

export interface AgendaOptions extends AgendaFilters {
  /** Hold the request until the actor (for example a coach id) is known. */
  readonly enabled?: boolean;
}

/**
 * One query per visible range. Date-only keys keep the cache stable across
 * re-renders, and `keepPreviousData` keeps the last range visible while the next
 * one loads.
 */
export function useAgenda(from: string, to: string, options: AgendaOptions = {}) {
  const { coachId, includeCancelled, enabled = true } = options;

  return useQuery({
    queryKey: queryKeys.sessions.agenda(from, to, { coachId, includeCancelled }),
    queryFn: () => getAgenda(from, to, { coachId, includeCancelled }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    enabled,
  });
}
