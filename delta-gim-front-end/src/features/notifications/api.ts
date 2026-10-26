import { apiFetch } from '../../lib/api-client';
import type { AppNotification, NotificationsResult } from './types';

/** The inbox endpoint answers `{ notifications, unreadCount }`. */
interface NotificationsEnvelope {
  notifications?: AppNotification[];
  unreadCount?: number;
}

export interface ListNotificationsOptions {
  readonly limit?: number;
  readonly unreadOnly?: boolean;
}

/**
 * Read the signed-in member's inbox. A partial envelope is normalized so a
 * transient backend change never crashes the badge.
 */
export async function listMyNotifications(
  options: ListNotificationsOptions = {},
): Promise<NotificationsResult> {
  const search = new URLSearchParams();
  if (options.limit !== undefined) search.set('limit', String(options.limit));
  if (options.unreadOnly) search.set('unreadOnly', 'true');

  const query = search.toString();
  const envelope = await apiFetch<NotificationsEnvelope>(
    `/notifications/me${query.length > 0 ? `?${query}` : ''}`,
  );

  return {
    notifications: envelope.notifications ?? [],
    unreadCount: envelope.unreadCount ?? 0,
  };
}

/** Mark one own notification as read. */
export async function markNotificationRead(id: string): Promise<void> {
  await apiFetch<void>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
}

/** Mark every unread notification of the signed-in member as read. */
export async function markAllNotificationsRead(): Promise<void> {
  await apiFetch<void>('/notifications/read-all', { method: 'PATCH' });
}
