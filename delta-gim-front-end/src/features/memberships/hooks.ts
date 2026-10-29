import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { grantMembership, listMyMemberships, listUserMemberships } from './api';
import type { GrantMembershipInput } from './types';

/** The signed-in member's own periods plus the plan covering right now. */
export function useMyMemberships() {
  return useQuery({
    queryKey: queryKeys.memberships.mine(),
    queryFn: listMyMemberships,
  });
}

/** Staff view of a selected member's history; held until a member is chosen. */
export function useUserMemberships(userId: string | null) {
  return useQuery({
    queryKey: queryKeys.memberships.user(userId ?? ''),
    queryFn: () => listUserMemberships(userId as string),
    enabled: userId !== null,
  });
}

/**
 * A grant changes the member's history and the access plan derived on their
 * profile, so refresh both the membership caches and the member detail row.
 */
export function useGrantMembership() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: GrantMembershipInput) => grantMembership(input),
    onSuccess: (membership) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.memberships.user(membership.userId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.memberships.mine() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(membership.userId) });
    },
  });
}
