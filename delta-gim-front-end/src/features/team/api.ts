import { apiFetch } from '../../lib/api-client';
import type {
  CreateInvitationInput,
  CreateRegistrationTokenInput,
  Invitation,
  RegistrationInvite,
  RegistrationToken,
} from './types';

interface InvitationsEnvelope {
  invitations: Invitation[];
}

interface InvitationEnvelope {
  invitation: Invitation;
}

interface RegistrationInvitesEnvelope {
  invites: RegistrationInvite[];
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

/**
 * Mint a signed role-registration token. The tenant comes from the caller's
 * session, so an admin can share the resulting link/QR for self-registration
 * with a fixed role instead of an email invitation.
 */
export async function createRegistrationToken(
  input: CreateRegistrationTokenInput,
): Promise<RegistrationToken> {
  return apiFetch<RegistrationToken>('/registration-tokens', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** List the tenant's persisted registration invites (admin only). */
export async function listRegistrationInvites(): Promise<RegistrationInvite[]> {
  const { invites } = await apiFetch<RegistrationInvitesEnvelope>('/registration-tokens');
  return invites;
}

/** Revoke an invite so its QR/link can no longer register anyone. */
export async function revokeRegistrationInvite(id: string): Promise<void> {
  await apiFetch<void>(`/registration-tokens/${id}`, { method: 'DELETE' });
}
