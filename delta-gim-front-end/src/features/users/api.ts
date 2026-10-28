import { apiFetch } from '../../lib/api-client';
import type { UpdateUserInput, UserListFilters, UserSummary } from './types';

/** The backend wraps the directory page in `{ users }`. */
interface UsersEnvelope {
  users: UserSummary[];
}

/** The backend wraps a single user in `{ user }`. */
interface UserEnvelope {
  user: UserSummary;
}

/** Search tenant members by name or email; the tenant comes from the session. */
export async function listUsers(filters: UserListFilters = {}): Promise<UserSummary[]> {
  const params = new URLSearchParams();
  const search = filters.search?.trim();
  if (search) {
    params.set('search', search);
  }

  if (filters.roles && filters.roles.length > 0) {
    // Stable order keeps the query key and the request URL identical.
    params.set('roles', [...filters.roles].sort().join(','));
  }

  if (filters.limit !== undefined) {
    params.set('limit', String(filters.limit));
  }

  const query = params.toString();
  const { users } = await apiFetch<UsersEnvelope>(`/users${query ? `?${query}` : ''}`);
  return users;
}

/** Replace the target user's roles and/or lifecycle status. */
export async function updateUser(id: string, input: UpdateUserInput): Promise<UserSummary> {
  const { user } = await apiFetch<UserEnvelope>(`/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return user;
}

/** Record a fee payment and return the refreshed directory row. */
export async function payMembership(id: string): Promise<UserSummary> {
  const { user } = await apiFetch<UserEnvelope>(`/users/${id}/membership/pay`, {
    method: 'POST',
  });
  return user;
}

/** Set or clear the medical certificate expiry; `null` removes it. */
export async function updateMedical(id: string, expiresAt: string | null): Promise<UserSummary> {
  const { user } = await apiFetch<UserEnvelope>(`/users/${id}/medical`, {
    method: 'PATCH',
    body: JSON.stringify({ expiresAt }),
  });
  return user;
}
