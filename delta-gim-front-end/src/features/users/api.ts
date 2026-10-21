import { apiFetch } from '../../lib/api-client';
import type { UserListFilters, UserSummary } from './types';

/** The backend wraps the directory page in `{ users }`. */
interface UsersEnvelope {
  users: UserSummary[];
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
