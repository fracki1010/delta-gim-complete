import type { Role, UserStatus } from '../auth/types';
import type { InvitableRole } from '../team/types';

/** Identity resolved into staff rosters and waitlists by the backend. */
export interface MemberSummary {
  id: string;
  name: string;
  email: string;
}

/** Directory row returned by the staff-only `GET /users` lookup. */
export interface UserSummary extends MemberSummary {
  roles: Role[];
  status: UserStatus;
}

/** Directory filters. `limit` is capped server-side at 50. */
export interface UserListFilters {
  readonly search?: string;
  readonly roles?: readonly Role[];
  readonly limit?: number;
}

/** Statuses an admin may set from the directory; `pending` is provisioning-only. */
export type EditableUserStatus = Extract<UserStatus, 'active' | 'disabled'>;

/** Body accepted by `PATCH /users/:id`. At least one field is required. */
export interface UpdateUserInput {
  /** Replacement role set; `super_admin` is never grantable here. */
  roles?: InvitableRole[];
  status?: EditableUserStatus;
}
