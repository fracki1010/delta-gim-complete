import { apiFetch } from '../../lib/api-client';
import { clearTokens, getRefreshToken, setTokens } from './token-store';
import type { AuthUser } from './types';

/** The backend always wraps the public actor shape in `{ user }`. */
interface UserEnvelope {
  user: AuthUser;
}

/** Bearer session returned by login and refresh. */
export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

/** Read the current actor from the verified access token. `401` means guest. */
export async function getCurrentUser(): Promise<AuthUser> {
  const { user } = await apiFetch<UserEnvelope>('/auth/me');
  return user;
}

/**
 * Exchange a Google Identity Services credential for a bearer session. An
 * optional registration token binds the new account to the shared role grant
 * when the person arrived through a role-registration link.
 */
export async function loginWithGoogle(
  credential: string,
  registrationToken?: string,
): Promise<AuthSession> {
  return apiFetch<AuthSession>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({
      credential,
      ...(registrationToken ? { registrationToken } : {}),
    }),
  });
}

/** Trade a refresh token for a new pair. The backend rotates it on success. */
export async function refreshSession(refreshToken: string): Promise<AuthSession> {
  return apiFetch<AuthSession>('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
}

/** Revoke the refresh session server-side. Idempotent for missing sessions. */
export async function logoutSession(refreshToken: string | null): Promise<void> {
  const init: RequestInit = { method: 'POST' };

  if (refreshToken) {
    init.body = JSON.stringify({ refreshToken });
  }

  await apiFetch<void>('/auth/logout', init);
}

let bootstrapPromise: Promise<AuthUser | null> | null = null;

/**
 * Restore the session from the persisted refresh token. Returns `null` for
 * guests. Single-flight so React StrictMode's double effect cannot rotate the
 * same refresh token twice.
 */
export function bootstrapSession(): Promise<AuthUser | null> {
  bootstrapPromise ??= (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) {
      return null;
    }

    try {
      const session = await refreshSession(refreshToken);
      setTokens(session);
      return session.user;
    } catch {
      clearTokens();
      return null;
    }
  })().finally(() => {
    bootstrapPromise = null;
  });

  return bootstrapPromise;
}
