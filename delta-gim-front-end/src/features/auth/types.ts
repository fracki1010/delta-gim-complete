/**
 * Role contract. Re-declared on the frontend until a shared package lands.
 * Ordered from least to most privileged, matching the backend vocabulary.
 */
export type Role = 'member' | 'reception' | 'coach' | 'admin' | 'super_admin';

/** Account lifecycle state reported by `GET /auth/me`. */
export type UserStatus = 'active' | 'pending' | 'disabled';

/** Public actor shape returned by the backend. Never contains tokens. */
export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  roles: Role[];
  tenantId: string | null;
  status: UserStatus;
  memberNumber?: number | null;
}

export interface AuthContextValue {
  user: AuthUser | null;
  roles: Role[];
  isAuthenticated: boolean;
  /** True while the session restores from the persisted refresh token. */
  isLoading: boolean;
  /**
   * True when the last restore failed for a transient reason (offline, timeout,
   * 5xx). The refresh token is kept, so reloading or retrying can recover the
   * session without signing in again.
   */
  isOffline: boolean;
  /**
   * Submit a Google Identity Services credential and start a session. An
   * optional registration token applies the role grant from a shared link.
   */
  login: (credential: string, registrationToken?: string) => Promise<AuthUser>;
  /** End the session server-side and clear local auth state. */
  logout: () => Promise<void>;
}
