/**
 * Role contract. Re-declared on the frontend until a shared package lands.
 */
export type Role = 'member' | 'reception' | 'coach' | 'admin';

export interface AuthUser {
  id: string;
  displayName: string;
  roles: Role[];
}

export interface AuthContextValue {
  user: AuthUser | null;
  roles: Role[];
  isAuthenticated: boolean;
}
