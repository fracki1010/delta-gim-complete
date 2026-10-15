import { apiFetch } from '../../lib/api-client';
import type { AuthUser } from './types';

/** Placeholder session endpoint; the real one lands with Google OAuth. */
export function getCurrentUser(): Promise<AuthUser> {
  return apiFetch<AuthUser>('/auth/me');
}
