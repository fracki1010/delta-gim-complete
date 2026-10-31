import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { FAST_INTERVAL_MS } from '../../lib/live';
import { getSessionWaitlist, joinWaitlist, leaveWaitlist, listMyWaitlist } from './api';

/** Staff roster of one session queue; positions are server-derived. */
export function useSessionWaitlist(sessionId: string) {
  return useQuery({
    queryKey: queryKeys.waitlist.roster(sessionId),
    queryFn: () => getSessionWaitlist(sessionId),
    staleTime: 15_000,
    refetchInterval: FAST_INTERVAL_MS,
  });
}

/** The member's waitlist history; drives Mis Clases. */
export function useMyWaitlist() {
  return useQuery({
    queryKey: queryKeys.waitlist.mine(),
    queryFn: listMyWaitlist,
    staleTime: 30_000,
    refetchInterval: FAST_INTERVAL_MS,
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
        // The schedule badge reflects the queue depth on sold-out sessions.
        queryClient.invalidateQueries({ queryKey: queryKeys.activities.scheduleAll() }),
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
