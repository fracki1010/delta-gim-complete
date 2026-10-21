import { apiFetch } from '../../lib/api-client';
import type { CreateInvitationInput, Invitation } from './types';

interface InvitationsEnvelope {
  invitations: Invitation[];
}

interface InvitationEnvelope {
  invitation: Invitation;
}

export async function listInvitations(): Promise<Invitation[]> {
  const { invitations } = await apiFetch<InvitationsEnvelope>('/invitations');
  return invitations;
}

export async function createInvitation(input: CreateInvitationInput): Promise<Invitation> {
  const { invitation } = await apiFetch<InvitationEnvelope>('/invitations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return invitation;
}

/** Revoking keeps the record but flips its status so it can no longer grant access. */
export async function revokeInvitation(id: string): Promise<void> {
  await apiFetch<void>(`/invitations/${id}`, { method: 'DELETE' });
}
