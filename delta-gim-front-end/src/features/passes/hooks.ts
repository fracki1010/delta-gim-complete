import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { SLOW_INTERVAL_MS } from '../../lib/live';
import {
  grantPass,
  listMyPassHistory,
  listMyPasses,
  listUserPassHistory,
  listUserPasses,
} from './api';
import type { GrantPassInput } from './types';

/** The member's own credits, used by the greeting pill and the member view. */
export function useMyPasses() {
  return useQuery({
    queryKey: queryKeys.passes.mine(),
    queryFn: listMyPasses,
    refetchInterval: SLOW_INTERVAL_MS,
  });
}

/** Staff view of a selected member's passes; held until a member is chosen. */
export function useUserPasses(userId: string | null) {
  return useQuery({
    queryKey: queryKeys.passes.user(userId ?? ''),
    queryFn: () => listUserPasses(userId as string),
    enabled: userId !== null,
    refetchInterval: SLOW_INTERVAL_MS,
  });
}

/** The signed-in member's grant/consume/refund timeline; held until requested. */
export function useMyPassHistory(enabled = true) {
  return useQuery({
    queryKey: queryKeys.passes.history(),
    queryFn: () => listMyPassHistory(),
    enabled,
  });
}

/** Staff timeline for a selected member; held until a member is chosen. */
export function useUserPassHistory(userId: string | null) {
  return useQuery({
    queryKey: queryKeys.passes.userHistory(userId ?? ''),
    queryFn: () => listUserPassHistory(userId as string),
    enabled: userId !== null,
  });
}

/**
 * A grant changes both the member's balance and the staff list, so refresh the
 * member's own cache and every staff view for that member.
 */
export function useGrantPass() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: GrantPassInput) => grantPass(input),
    onSuccess: (pass) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.passes.mine() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.passes.user(pass.userId) });
      // A grant is itself a movement; refresh both timelines that could show it.
      void queryClient.invalidateQueries({ queryKey: queryKeys.passes.history() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.passes.userHistory(pass.userId) });
    },
  });
}
