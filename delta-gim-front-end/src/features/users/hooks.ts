import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { SLOW_INTERVAL_MS } from '../../lib/live';
import {
  getMyHealth,
  getMyQr,
  getUser,
  listUsers,
  listUsersPage,
  resolveUserByQr,
  rotateMyQr,
  saveHealthRecord,
  updateMedical,
  updateUser,
} from './api';
import type { SaveHealthRecordInput, UpdateUserInput, UserDetail, UserListFilters } from './types';

const DEFAULT_LIMIT = 20;

/**
 * Tenant directory page. `enabled` lets callers hold the request until a search
 * query is meaningful (for example, at least two characters).
 */
export function useUsers(filters: UserListFilters = {}, enabled = true) {
  const search = filters.search?.trim() ?? '';
  const roles = filters.roles ? [...filters.roles].sort() : [];
  const limit = filters.limit ?? DEFAULT_LIMIT;

  return useQuery({
    queryKey: queryKeys.users.list({ search: search || undefined, roles, limit }),
    queryFn: () => listUsers({ search: search || undefined, roles, limit }),
    staleTime: 60_000,
    refetchInterval: SLOW_INTERVAL_MS,
    enabled,
  });
}

/**
 * Paginated directory read. Keeps the previous page on screen while the next
 * one loads so pagination never flashes an empty list.
 */
export function useUsersPage(filters: UserListFilters = {}, enabled = true) {
  const search = filters.search?.trim() ?? '';
  const roles = filters.roles ? [...filters.roles].sort() : [];
  const limit = filters.limit ?? DEFAULT_LIMIT;
  const page = filters.page ?? 1;

  return useQuery({
    queryKey: queryKeys.users.list({ search: search || undefined, roles, limit, page }),
    queryFn: () => listUsersPage({ search: search || undefined, roles, limit, page }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    refetchInterval: SLOW_INTERVAL_MS,
    enabled,
  });
}

/** One member's full profile, including the derived medical state. */
export function useUser(id: string | null) {
  return useQuery<UserDetail>({
    queryKey: queryKeys.users.detail(id ?? ''),
    queryFn: () => getUser(id as string),
    enabled: Boolean(id),
    refetchInterval: SLOW_INTERVAL_MS,
  });
}

/** Edit a directory user; any cached directory page is refreshed on success. */
export function useUpdateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateUserInput }) => updateUser(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.all() });
    },
  });
}

/** Set or clear a medical certificate expiry from the desk. */
export function useUpdateMedical() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, expiresAt }: { id: string; expiresAt: string | null }) =>
      updateMedical(id, expiresAt),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.all() });
    },
  });
}

/** Save a member's structured medical record from the desk. */
export function useSaveHealthRecord(userId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: SaveHealthRecordInput) => saveHealthRecord(userId as string, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(userId ?? '') });
      // Rosters read the derived alert, so every cached roster is stale now.
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.rosterAll() });
    },
  });
}

/** The signed-in member's own read-only medical record. */
export function useMyHealthRecord(enabled = true) {
  return useQuery({
    queryKey: queryKeys.users.myHealth(),
    queryFn: getMyHealth,
    staleTime: 60_000,
    enabled,
  });
}

/** The signed-in actor's QR identity; `enabled` holds it until the dialog opens. */
export function useMyQr(enabled = true) {
  return useQuery({
    queryKey: queryKeys.users.myQr(),
    queryFn: getMyQr,
    staleTime: 5 * 60_000,
    enabled,
  });
}

/** Rotate the QR token in place so the open dialog re-renders with the new code. */
export function useRotateMyQr() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: rotateMyQr,
    onSuccess: (token) => {
      queryClient.setQueryData(queryKeys.users.myQr(), token);
    },
  });
}

/** Resolve a scanned or pasted token to the member behind it. */
export function useResolveUserByQr() {
  return useMutation({ mutationFn: resolveUserByQr });
}
