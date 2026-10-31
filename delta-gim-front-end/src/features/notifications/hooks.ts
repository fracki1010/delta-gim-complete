import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { SLOW_INTERVAL_MS } from '../../lib/live';
import { listMyNotifications, markAllNotificationsRead, markNotificationRead } from './api';

/** Inbox size the bell renders; the badge count comes from the same payload. */
const INBOX_LIMIT = 20;

/** Poll the member's inbox so the badge stays current without a socket. */
export function useMyNotifications() {
  return useQuery({
    queryKey: queryKeys.notifications.mine(),
    queryFn: () => listMyNotifications({ limit: INBOX_LIMIT }),
    refetchInterval: SLOW_INTERVAL_MS,
  });
}

/** Mark one notification read, then refresh the inbox and badge. */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.mine() });
    },
  });
}

/** Clear the badge and refresh the inbox list. */
export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.mine() });
    },
  });
}
