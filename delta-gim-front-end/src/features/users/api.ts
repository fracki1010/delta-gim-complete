import { apiFetch } from '../../lib/api-client';
import type {
  HealthRecord,
  HealthSummary,
  MedicalState,
  MemberQr,
  MyHealth,
  SaveHealthRecordInput,
  UpdateUserInput,
  UserDetail,
  UserListFilters,
  UserPage,
  UserSummary,
} from './types';

/** The backend wraps a directory page in `{ users, page, limit, total }`. */
interface UsersEnvelope {
  users: UserSummary[];
  page?: number;
  limit?: number;
  total?: number;
}

/** The detail endpoint answers `{ user }`. */
interface UserDetailEnvelope {
  user: UserDetail;
}

/** Mutation endpoints wrap the refreshed directory row in `{ user }`. */
interface UserEnvelope {
  user: UserSummary;
}

/** The backend wraps the self-service QR in `{ qr }`. */
interface QrEnvelope {
  qr: MemberQr;
}

/** The self-health endpoint returns the record, its summary and the certificate. */
interface MyHealthEnvelope {
  healthRecord?: HealthRecord | null;
  healthSummary?: HealthSummary;
  medical?: MedicalState;
}

/**
 * Search tenant members by name or email; the tenant comes from the session.
 * Returns one page plus the total so a paginated list can size its controls.
 */
export async function listUsersPage(filters: UserListFilters = {}): Promise<UserPage> {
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

  if (filters.page !== undefined) {
    params.set('page', String(filters.page));
  }

  const query = params.toString();
  const envelope = await apiFetch<UsersEnvelope>(`/users${query ? `?${query}` : ''}`);
  const users = envelope.users;
  const limit = envelope.limit ?? filters.limit ?? users.length;

  // Tolerate older or partial envelopes while the backend rolls out pagination.
  return {
    users,
    page: envelope.page ?? filters.page ?? 1,
    limit,
    total: envelope.total ?? users.length,
  };
}

/**
 * Search tenant members by name or email; the tenant comes from the session.
 * Array-only callers (pickers, coaches) keep the flat list and ignore paging.
 */
export async function listUsers(filters: UserListFilters = {}): Promise<UserSummary[]> {
  const page = await listUsersPage(filters);
  return page.users;
}

/** Read one tenant member by id, including the derived medical state. */
export async function getUser(id: string): Promise<UserDetail> {
  const { user } = await apiFetch<UserDetailEnvelope>(`/users/${encodeURIComponent(id)}`);
  return user;
}

/** Replace the target user's roles and/or lifecycle status. */
export async function updateUser(id: string, input: UpdateUserInput): Promise<UserSummary> {
  const { user } = await apiFetch<UserEnvelope>(`/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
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

/** Save the structured medical record from reception or administration. */
export async function saveHealthRecord(
  id: string,
  input: SaveHealthRecordInput,
): Promise<UserDetail> {
  const { user } = await apiFetch<UserDetailEnvelope>(`/users/${encodeURIComponent(id)}/health`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return user;
}

/** Read the signed-in member's own record; normalizes a partial envelope. */
export async function getMyHealth(): Promise<MyHealth> {
  const envelope = await apiFetch<MyHealthEnvelope>('/users/me/health');

  return {
    healthRecord: envelope.healthRecord ?? null,
    healthSummary: envelope.healthSummary ?? {
      alert: false,
      conditions: [],
      allergies: false,
      restrictions: false,
    },
    medical: envelope.medical ?? { status: 'none', expiresAt: null },
  };
}

/** Read the signed-in actor's QR identity; the token is generated on first use. */
export async function getMyQr(): Promise<string> {
  const { qr } = await apiFetch<QrEnvelope>('/users/me/qr');
  return qr.token;
}

/** Replace the signed-in actor's QR token, invalidating the previous code. */
export async function rotateMyQr(): Promise<string> {
  const { qr } = await apiFetch<QrEnvelope>('/users/me/qr/rotate', { method: 'POST' });
  return qr.token;
}

/** Resolve a scanned or pasted token to a directory row (reception/admin only). */
export async function resolveUserByQr(token: string): Promise<UserSummary> {
  const { user } = await apiFetch<UserEnvelope>(`/users/by-qr/${encodeURIComponent(token)}`);
  return user;
}
