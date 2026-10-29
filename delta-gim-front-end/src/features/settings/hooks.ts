import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { getSettings, updateSettings } from './api';

/** Support contact details change rarely; keep one cached copy for the app. */
export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings.detail(),
    queryFn: getSettings,
    staleTime: 60_000,
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateSettings,
    onSuccess: (settings) => {
      // The PATCH already returns the canonical value; seed it before the
      // invalidation so every consumer re-renders without an extra read.
      queryClient.setQueryData(queryKeys.settings.detail(), settings);
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.all() });
    },
  });
}
