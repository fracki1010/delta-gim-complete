import type { Role } from '../auth/types';

/**
 * Roles an admin may hand out. `super_admin` is a bootstrap role and is
 * deliberately absent, mirroring the backend's invitation contract.
 */
export const INVITABLE_ROLES = ['member', 'reception', 'coach', 'admin'] as const;

export type InvitableRole = (typeof INVITABLE_ROLES)[number];

/** Narrow a persisted role to one an admin may grant from the directory. */
export function isInvitableRole(role: Role): role is InvitableRole {
  return (INVITABLE_ROLES as readonly Role[]).includes(role);
}

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

/** Tenant-scoped pre-approval returned by `GET /invitations`. */
export interface Invitation {
  id: string;
  email: string;
  /** Optional invitee name used to personalize the invitation card. */
  name?: string;
  tenantId: string;
  role: Role;
  status: InvitationStatus;
  expiresAt: string;
}

/** Body accepted by `POST /invitations`. */
export interface CreateInvitationInput {
  email: string;
  /** Optional invitee name; trimmed server-side and capped at 80 chars. */
  name?: string;
  role: InvitableRole;
  expiresInDays?: number;
}

/** Body accepted by `POST /registration-tokens`. */
export interface CreateRegistrationTokenInput {
  role: InvitableRole;
  /** Lifetime in days, server-capped to 1–30. Omitted means the 7-day default. */
  expiresInDays?: number;
  /** Members-only invitation that never expires. Overrides `expiresInDays`. */
  permanent?: boolean;
}

/** Signed role-registration token returned by `POST /registration-tokens`. */
export interface RegistrationToken {
  /** Signed token embedded in the shareable login link (`/login?reg=`). */
  token: string;
  /** ISO expiry, or `null` for a permanent member link. */
  expiresAt: string | null;
  role: InvitableRole;
}

/**
 * Admin-facing invite row from `GET /registration-tokens`. The raw token is
 * never returned because the backend stores only its hash.
 */
export interface RegistrationInvite {
  id: string;
  role: InvitableRole;
  createdBy: string;
  createdAt: string;
  /** ISO expiry, or `null` for a permanent invite. */
  expiresAt: string | null;
  uses: number;
  maxUses: number | null;
  /** ISO revocation instant, or `null` while the invite is live. */
  revokedAt: string | null;
  /** Whether the invite can still grant a role right now. */
  active: boolean;
}
