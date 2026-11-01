import { NotificationModel, NOTIFICATION_READ_RETENTION_DAYS } from '../../models/notification.js';

const DAY_MS = 86_400_000;

/** Cutoff for the default 90-day retention policy. */
export function notificationRetentionCutoff(now = new Date()): Date {
  return new Date(now.getTime() - NOTIFICATION_READ_RETENTION_DAYS * DAY_MS);
}

/**
 * Delete read notifications older than the retention window.
 *
 * A TTL index on `readAt` eventually does the same in production; this helper
 * is the deterministic path for operators (and tests) that cannot wait for the
 * TTL monitor. Unread rows are never in scope.
 */
export async function purgeReadNotifications(
  cutoff: Date = notificationRetentionCutoff(),
): Promise<number> {
  const result = await NotificationModel.deleteMany({
    readAt: { $ne: null, $lt: cutoff },
  });

  return result.deletedCount ?? 0;
}
