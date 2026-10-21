import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AUTH_EXPIRED_EVENT } from '../../lib/api-client';
import { getCurrentUser, loginWithGoogle, logoutSession } from './api';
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
   * the `/auth/me` bootstrap and starts from that value. When omitted, the
   * provider bootstraps the session from the server.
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

    getCurrentUser()
      .then((next) => {
        if (!cancelled) {
          setUser(next);
        }
      })
      .catch(() => {
        // A 401 bootstrap means guest; the API client already attempted refresh.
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
    const handleExpired = () => setUser(null);
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
  }, []);

  const login = useCallback(async (credential: string) => {
    const next = await loginWithGoogle(credential);
    setUser(next);
    return next;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } finally {
      // Local state must never outlive the server session.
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
