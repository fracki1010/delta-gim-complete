import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { createInvitation, listInvitations, revokeInvitation } from './api';

export function useInvitations() {
  return useQuery({
    queryKey: queryKeys.invitations.all(),
    queryFn: listInvitations,
    staleTime: 30_000,
  });
}

function useInvitationInvalidation() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.invitations.all() });
  };
}

export function useCreateInvitation() {
  const invalidate = useInvitationInvalidation();
  return useMutation({ mutationFn: createInvitation, onSuccess: invalidate });
}

export function useRevokeInvitation() {
  const invalidate = useInvitationInvalidation();
  return useMutation({ mutationFn: revokeInvitation, onSuccess: invalidate });
}
