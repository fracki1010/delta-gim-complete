import { createContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { AuthContextValue, AuthUser } from './types';

export const AuthContext = createContext<AuthContextValue>({
  user: null,
  roles: [],
  isAuthenticated: false,
});

export interface AuthProviderProps {
  readonly children: ReactNode;
  /**
   * Placeholder session used until Google OAuth lands (extension point).
   * Tests inject a user to exercise role gating without a real backend.
   */
  readonly initialUser?: AuthUser | null;
}

export function AuthProvider({ children, initialUser = null }: AuthProviderProps) {
  const value = useMemo<AuthContextValue>(
    () => ({
      user: initialUser,
      roles: initialUser?.roles ?? [],
      isAuthenticated: initialUser !== null,
    }),
    [initialUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
