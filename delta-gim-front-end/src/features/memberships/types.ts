/** Lifecycle state of a recorded membership period, mirroring the backend. */
export type MembershipRecordStatus = 'active' | 'cancelled';

/** One membership period owned by a member. Instants are ISO-8601 strings. */
export interface MembershipView {
  id: string;
  tenantId: string;
  userId: string;
  plan: string;
  status: MembershipRecordStatus;
  startsAt: string;
  endsAt: string;
  grantedBy: string | null;
  note: string | null;
  /** Whether the plan covers the instant the view was built. */
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Derived access plan shown on a member profile or the member's own view.
 * `expired` means a period exists but no longer covers the current instant.
 */
export interface AccessPlan {
  status: 'active' | 'expired' | 'none';
  plan: string | null;
  endsAt: string | null;
}

/** The signed-in member's own history plus the plan covering right now. */
export interface MyMemberships {
  memberships: MembershipView[];
  active: MembershipView | null;
}

/** Staff grant payload; the tenant and actor come from the verified session. */
export interface GrantMembershipInput {
  userId: string;
  plan?: string;
  /** ISO-8601 instant with an explicit timezone. */
  endsAt: string;
  /** ISO-8601 instant with an explicit timezone; defaults to now server-side. */
  startsAt?: string;
  note?: string;
}
