import type { Role, UserStatus } from '../auth/types';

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
