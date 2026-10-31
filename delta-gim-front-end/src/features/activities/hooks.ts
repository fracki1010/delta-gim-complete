import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import {
  createActivity,
  deactivateActivity,
  getActivities,
  getActivitySchedule,
  updateActivity,
} from './api';
import type { ActivityInput } from './types';

/** Default upcoming horizon for an activity schedule, matching the backend. */
export const ACTIVITY_SCHEDULE_DAYS = 28;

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

/**
 * One activity's upcoming sessions. The schedule carries pool-aware seats, so
 * booking mutations also invalidate this key to keep the counts honest.
 */
export function useActivitySchedule(id: string, days = ACTIVITY_SCHEDULE_DAYS) {
  return useQuery({
    queryKey: queryKeys.activities.schedule(id, days),
    queryFn: () => getActivitySchedule(id, days),
    staleTime: 30_000,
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
