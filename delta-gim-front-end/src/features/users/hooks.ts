import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { listUsers, updateUser } from './api';
import type { UpdateUserInput, UserListFilters } from './types';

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
