import type { Role, UserStatus } from '../auth/types';
import type { AccessPlan } from '../memberships/types';
import type { InvitableRole } from '../team/types';

/** Identity resolved into staff rosters and waitlists by the backend. */
export interface MemberSummary {
  id: string;
  name: string;
  email: string;
}

/** Membership state derived by the backend from the paid period. */
export type MembershipStatus = 'none' | 'active' | 'expired';

/** Medical certificate state derived by the backend from its expiry. */
export type MedicalStatus = 'none' | 'valid' | 'expired';

/** Fee period exposed on the directory row. */
export interface MembershipState {
  status: MembershipStatus;
  dueDate: string | null;
  paidAt: string | null;
}

/** Medical certificate exposed on the directory row. */
export interface MedicalState {
  status: MedicalStatus;
  expiresAt: string | null;
}

/** Directory row returned by the staff-only `GET /users` lookup. */
export interface UserSummary extends MemberSummary {
  /** Profile picture taken from the Google identity; `null` when missing. */
  avatarUrl?: string | null;
  roles: Role[];
  status: UserStatus;
  memberNumber: number | null;
  membership: MembershipState;
  medical: MedicalState;
}

/**
 * Full member profile returned by `GET /users/:id`. It carries the directory
 * row plus the derived access plan; the directory list never sends the plan.
 */
export interface UserDetail extends UserSummary {
  accessPlan: AccessPlan;
}

/** One recorded membership fee, as exposed by `GET /users/:id/payments`. */
export interface FeePayment {
  readonly id: string;
  readonly userId: string;
  readonly amount: number;
  /** Billing month in `YYYY-MM`, derived from the covered period. */
  readonly period: string;
  readonly paidAt: string;
  readonly receivedBy?: string | null;
  readonly note?: string | null;
}

/** Optional fee details captured when reception records a payment. */
export interface PayMembershipInput {
  readonly amount?: number;
  readonly note?: string;
}

/** Directory filters. `limit` is capped server-side at 50; `page` is 1-based. */
export interface UserListFilters {
  readonly search?: string;
  readonly roles?: readonly Role[];
  readonly limit?: number;
  readonly page?: number;
}

/** One directory page plus the slicing metadata the list needs. */
export interface UserPage {
  readonly users: UserSummary[];
  readonly page: number;
  readonly limit: number;
  readonly total: number;
}

/** Statuses an admin may set from the directory; `pending` is provisioning-only. */
export type EditableUserStatus = Extract<UserStatus, 'active' | 'disabled'>;

/** Self-service QR identity returned by `GET /users/me/qr`. */
export interface MemberQr {
  readonly token: string;
}

/** Body accepted by `PATCH /users/:id`. At least one field is required. */
export interface UpdateUserInput {
  /** Replacement role set; `super_admin` is never grantable here. */
  roles?: InvitableRole[];
  status?: EditableUserStatus;
}
