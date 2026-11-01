import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import {
  createInvitation,
  createRegistrationToken,
  listInvitations,
  listRegistrationInvites,
  revokeInvitation,
  revokeRegistrationInvite,
} from './api';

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

/**
 * Persisted registration invites. Minting or revoking one changes the list, so
 * both mutations refresh it; the raw link itself is still shown from the mint
 * response because only the token hash is stored server-side.
 */
export function useRegistrationInvites(enabled = true) {
  return useQuery({
    queryKey: queryKeys.registrationInvites.all(),
    queryFn: listRegistrationInvites,
    staleTime: 15_000,
    enabled,
  });
}

function useRegistrationInviteInvalidation() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.registrationInvites.all() });
  };
}

export function useCreateRegistrationToken() {
  const invalidate = useRegistrationInviteInvalidation();
  return useMutation({ mutationFn: createRegistrationToken, onSuccess: invalidate });
}

export function useRevokeRegistrationInvite() {
  const invalidate = useRegistrationInviteInvalidation();
  return useMutation({ mutationFn: revokeRegistrationInvite, onSuccess: invalidate });
}
