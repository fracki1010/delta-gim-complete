import { apiFetch } from '../../lib/api-client';
import type { AuthUser } from './types';

/** The backend always wraps the public actor shape in `{ user }`. */
interface UserEnvelope {
  user: AuthUser;
}

/** Bootstrap the session from the verified access cookie. `401` means guest. */
export async function getCurrentUser(): Promise<AuthUser> {
  const { user } = await apiFetch<UserEnvelope>('/auth/me');
  return user;
}

/** Exchange a Google Identity Services credential for a cookie session. */
export async function loginWithGoogle(credential: string): Promise<AuthUser> {
  const { user } = await apiFetch<UserEnvelope>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
  return user;
}

/** Revoke the refresh session and clear the session cookies. */
export async function logoutSession(): Promise<void> {
  await apiFetch<void>('/auth/logout', { method: 'POST' });
}
