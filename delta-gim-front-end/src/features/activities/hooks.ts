import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { createActivity, deactivateActivity, getActivities, updateActivity } from './api';
import type { ActivityInput } from './types';

/** Catalog changes also invalidate sessions, which embed activity defaults. */
function useActivityInvalidation() {
  const queryClient = useQueryClient();

  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.activities.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all() });
  }, [queryClient]);
}

/** The activity catalog changes rarely, so it keeps a longer stale window. */
export function useActivities(includeInactive = false) {
  return useQuery({
    queryKey: queryKeys.activities.list(includeInactive),
    queryFn: () => getActivities({ includeInactive }),
    staleTime: 60_000,
  });
}

export function useCreateActivity() {
  const invalidate = useActivityInvalidation();
  return useMutation({ mutationFn: createActivity, onSuccess: invalidate });
}

export function useUpdateActivity() {
  const invalidate = useActivityInvalidation();
  return useMutation({
    mutationFn: ({ id, input }: { readonly id: string; readonly input: Partial<ActivityInput> }) =>
      updateActivity(id, input),
    onSuccess: invalidate,
  });
}

export function useDeactivateActivity() {
  const invalidate = useActivityInvalidation();
  return useMutation({ mutationFn: deactivateActivity, onSuccess: invalidate });
}
