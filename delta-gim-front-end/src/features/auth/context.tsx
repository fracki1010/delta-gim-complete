import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AUTH_EXPIRED_EVENT } from '../../lib/api-client';
import { queryClient } from '../../lib/query-client';
import { SessionUnavailableError, bootstrapSession, loginWithGoogle, logoutSession } from './api';
import { clearTokens, getRefreshToken, setTokens } from './token-store';
import type { AuthContextValue, AuthUser } from './types';

export const AuthContext = createContext<AuthContextValue>({
  user: null,
  roles: [],
  isAuthenticated: false,
  isLoading: false,
  isOffline: false,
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
  const [isOffline, setIsOffline] = useState(false);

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
      .catch((error: unknown) => {
        // A rejected refresh token already cleared the tokens; a transient
        // failure kept them and needs an offline state instead of a logout.
        if (!cancelled) {
          setUser(null);
          setIsOffline(error instanceof SessionUnavailableError);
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
      // The session may belong to a different actor after re-authentication;
      // never let the expired actor's cached queries survive.
      queryClient.clear();
      setUser(null);
      setIsOffline(false);
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
  }, []);

  const login = useCallback(async (credential: string, registrationToken?: string) => {
    const session = registrationToken
      ? await loginWithGoogle(credential, registrationToken)
      : await loginWithGoogle(credential);
    // Persist the new pair BEFORE clearing the cache: `clear()` re-subscribes
    // active queries, and their first refetch must already carry the new
    // bearer. Otherwise a post-login request races ahead without a token and
    // the API answers 401.
    setTokens(session);
    // Signing in may switch the actor: drop every query cached for the previous
    // session before the new identity starts reading.
    queryClient.clear();
    setUser(session.user);
    setIsOffline(false);
    return session.user;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();

    try {
      await logoutSession(refreshToken);
    } finally {
      // Local state must never outlive the server session.
      clearTokens();
      // Logout ends the actor's session; their cached queries must not be
      // readable by whoever signs in next.
      queryClient.clear();
      setUser(null);
      setIsOffline(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      roles: user?.roles ?? [],
      isAuthenticated: user !== null,
      isLoading,
      isOffline,
      login,
      logout,
    }),
    [user, isLoading, isOffline, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
