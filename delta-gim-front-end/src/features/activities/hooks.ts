import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { getActivities } from './api';

/** The activity catalog changes rarely, so it keeps a longer stale window. */
export function useActivities() {
  return useQuery({
    queryKey: queryKeys.activities.all(),
    queryFn: getActivities,
    staleTime: 300_000,
  });
}
