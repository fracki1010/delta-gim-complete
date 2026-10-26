import type { Types } from 'mongoose';
import { z } from 'zod';

import type { NotificationType } from '../../models/notification.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

const objectId = z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo');

/**
 * Inbox read options. Query strings arrive as text, so the boolean is restricted
 * to the two literal values instead of `coerce.boolean()` (which treats any
 * non-empty string as true).
 */
export const notificationListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export type NotificationListQuery = z.infer<typeof notificationListQuery>;

/** A single notification is addressed by its own id. */
export const notificationIdParams = z.object({ id: objectId });

/** Public notification shape; ids are strings and instants are ISO-8601. */
export interface NotificationView {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationLike {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  readAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toNotificationView(notification: NotificationLike): NotificationView {
  return {
    id: String(notification._id),
    type: notification.type,
    title: notification.title,
    body: notification.body,
    data: notification.data ?? {},
    readAt: notification.readAt ? notification.readAt.toISOString() : null,
    createdAt: notification.createdAt.toISOString(),
    updatedAt: notification.updatedAt.toISOString(),
  };
}

/** Everything the caller must supply to persist one notification. */
export interface CreateNotificationInput {
  tenantId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/** Options for the member inbox read. */
export interface ListMyNotificationsOptions {
  limit?: number;
  unreadOnly?: boolean;
}

/** Default inbox page when the client does not ask for a size. */
export const DEFAULT_NOTIFICATION_LIMIT = 20;
