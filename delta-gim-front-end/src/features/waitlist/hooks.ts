import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { joinWaitlist, leaveWaitlist, listMyWaitlist } from './api';

/** The member's waitlist history; drives Mis Clases. */
export function useMyWaitlist() {
  return useQuery({
    queryKey: queryKeys.waitlist.mine(),
    queryFn: listMyWaitlist,
    staleTime: 30_000,
  });
}

/**
 * Join the queue. `position` is server-derived, so the UI never guesses: the
 * waitlist and agenda refetch, then the caller reads the returned position.
 */
export function useJoinWaitlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: joinWaitlist,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.waitlist.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.sessions.agendaAll() }),
      ]);
    },
  });
}

/** Leaving frees the queue slot; nothing else in the cache changes. */
export function useLeaveWaitlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: leaveWaitlist,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.waitlist.mine() }),
  });
}
