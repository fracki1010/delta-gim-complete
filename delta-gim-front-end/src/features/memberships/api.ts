import { apiFetch } from '../../lib/api-client';
import type { GrantMembershipInput, MembershipView, MyMemberships } from './types';

/** A member's history read answers `{ memberships }`. */
interface UserMembershipsEnvelope {
  memberships?: MembershipView[];
}

/** The self read answers `{ memberships, active }`. */
interface MyMembershipsEnvelope extends UserMembershipsEnvelope {
  active?: MembershipView | null;
}

/** A successful grant is wrapped in `{ membership }`. */
interface MembershipEnvelope {
  membership: MembershipView;
}

/**
 * Read the signed-in member's own periods, newest first, plus the plan that
 * covers the current instant. Partial fallbacks keep an older envelope safe.
 */
export async function listMyMemberships(): Promise<MyMemberships> {
  const envelope = await apiFetch<MyMembershipsEnvelope>('/memberships/me');
  return {
    memberships: envelope.memberships ?? [],
    active: envelope.active ?? null,
  };
}

/** Staff view of one member's history, newest first. */
export async function listUserMemberships(userId: string): Promise<MembershipView[]> {
  const { memberships } = await apiFetch<UserMembershipsEnvelope>(
    `/users/${encodeURIComponent(userId)}/memberships`,
  );
  return memberships ?? [];
}

/** Record a membership period for a member and return the new row. */
export async function grantMembership(input: GrantMembershipInput): Promise<MembershipView> {
  const { membership } = await apiFetch<MembershipEnvelope>('/memberships', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return membership;
}
