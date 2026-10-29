import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AUTH_EXPIRED_EVENT } from '../../lib/api-client';
import { bootstrapSession, loginWithGoogle, logoutSession } from './api';
import { clearTokens, getRefreshToken, setTokens } from './token-store';
import type { AuthContextValue, AuthUser } from './types';

export const AuthContext = createContext<AuthContextValue>({
  user: null,
  roles: [],
  isAuthenticated: false,
  isLoading: false,
  login: async () => {
    throw new Error('AuthProvider is not mounted');
  },
  logout: async () => {},
});

export interface AuthProviderProps {
  readonly children: ReactNode;
  /**
   * Test seam. When the prop is present (including `null`), the provider skips
   * the bootstrap refresh and starts from that value. When omitted, the
   * provider restores the session from the persisted refresh token.
   */
  readonly initialUser?: AuthUser | null;
}

export function AuthProvider({ children, initialUser }: AuthProviderProps) {
  const isSeeded = initialUser !== undefined;
  const [user, setUser] = useState<AuthUser | null>(initialUser ?? null);
  const [isLoading, setIsLoading] = useState(!isSeeded);

  useEffect(() => {
    if (isSeeded) {
      return;
    }

    let cancelled = false;

    bootstrapSession()
      .then((next) => {
        if (!cancelled) {
          setUser(next);
        }
      })
      .catch(() => {
        // A failed bootstrap means guest; tokens are already cleared.
        if (!cancelled) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isSeeded]);

  useEffect(() => {
    const handleExpired = () => {
      clearTokens();
      setUser(null);
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
  }, []);

  const login = useCallback(async (credential: string, registrationToken?: string) => {
    const session = registrationToken
      ? await loginWithGoogle(credential, registrationToken)
      : await loginWithGoogle(credential);
    setTokens(session);
    setUser(session.user);
    return session.user;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();

    try {
      await logoutSession(refreshToken);
    } finally {
      // Local state must never outlive the server session.
      clearTokens();
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      roles: user?.roles ?? [],
      isAuthenticated: user !== null,
      isLoading,
      login,
      logout,
    }),
    [user, isLoading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
