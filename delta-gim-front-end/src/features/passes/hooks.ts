import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { grantPass, listMyPasses, listUserPasses } from './api';
import type { GrantPassInput } from './types';

/** The member's own credits, used by the greeting pill and the member view. */
export function useMyPasses() {
  return useQuery({
    queryKey: queryKeys.passes.mine(),
    queryFn: listMyPasses,
  });
}

/** Staff view of a selected member's passes; held until a member is chosen. */
export function useUserPasses(userId: string | null) {
  return useQuery({
    queryKey: queryKeys.passes.user(userId ?? ''),
    queryFn: () => listUserPasses(userId as string),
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
    },
  });
}
