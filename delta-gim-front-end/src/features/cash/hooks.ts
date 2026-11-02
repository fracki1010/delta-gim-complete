import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { SLOW_INTERVAL_MS } from '../../lib/live';
import { createCashMovement, deleteCashMovement, getCash } from './api';
import type { CashRange, CreateCashMovementInput } from './types';

/** Admin cash register for one window; the window is part of the cache key. */
export function useCash(range: CashRange) {
  return useQuery({
    queryKey: queryKeys.cash.register(range.from ?? '', range.to ?? ''),
    queryFn: () => getCash(range),
    refetchInterval: SLOW_INTERVAL_MS,
  });
}

/**
 * A movement changes the register totals and line list, so every cached window
 * of the same tenant is invalidated after a successful write.
 */
export function useCreateCashMovement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateCashMovementInput) => createCashMovement(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.cash.all() });
    },
  });
}

export function useDeleteCashMovement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteCashMovement(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.cash.all() });
    },
  });
}
