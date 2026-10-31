import type { Role, UserStatus } from '../auth/types';
import type { InvitableRole } from '../team/types';

/** Identity resolved into staff rosters and waitlists by the backend. */
export interface MemberSummary {
  id: string;
  name: string;
  email: string;
}

/** Medical certificate state derived by the backend from its expiry. */
export type MedicalStatus = 'none' | 'valid' | 'expired';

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
  medical: MedicalState;
}

/**
 * Full member profile returned by `GET /users/:id`. Every booking now consumes
 * credits, so the profile is the same directory row with no extra plan.
 */
export type UserDetail = UserSummary;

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
