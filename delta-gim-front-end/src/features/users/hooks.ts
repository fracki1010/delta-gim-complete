import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import {
  getMyQr,
  getUser,
  getUserPayments,
  listUsers,
  listUsersPage,
  payMembership,
  resolveUserByQr,
  rotateMyQr,
  updateMedical,
  updateUser,
} from './api';
import type { PayMembershipInput, UpdateUserInput, UserDetail, UserListFilters } from './types';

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
    enabled,
  });
}

/** One member's full profile, including the derived access plan. */
export function useUser(id: string | null) {
  return useQuery<UserDetail>({
    queryKey: queryKeys.users.detail(id ?? ''),
    queryFn: () => getUser(id as string),
    enabled: Boolean(id),
  });
}

/** One member's fee-payment history; held until a member id is in the route. */
export function useUserPayments(id: string | null) {
  return useQuery({
    queryKey: queryKeys.users.payments(id ?? ''),
    queryFn: () => getUserPayments(id as string),
    enabled: Boolean(id),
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

/**
 * Record a fee payment; the refreshed directory row replaces the stale copy,
 * the member's fee and membership histories reload, and the admin cash register
 * is invalidated.
 */
export function usePayMembership() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input?: PayMembershipInput }) =>
      payMembership(id, input),
    onSuccess: (_user, { id }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.payments(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.memberships.user(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.cash.all() });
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
