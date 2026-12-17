import { Schema, model, type Types } from 'mongoose';

/** Events that produce an in-app notification for a member. */
export const NOTIFICATION_TYPES = [
  'waitlist_promoted',
  'session_cancelled',
  'session_updated',
  'session_available',
  'removed_from_session',
  'pass_granted',
  'session_reminder',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** How long a read notification is kept before cleanup. */
export const NOTIFICATION_READ_RETENTION_DAYS = 90;

const DAY_SECONDS = 86_400;

/**
 * A tenant-scoped, member-addressed notification.
 *
 * `readAt` is `null` until the member marks it read; that single field powers
 * the unread badge and the "mark all as read" action. `data` carries the
 * domain ids and display bits the UI needs without another round-trip.
 */
export interface Notification {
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

const notificationSchema = new Schema<Notification>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: [...NOTIFICATION_TYPES], required: true },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    data: { type: Schema.Types.Mixed },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Member inbox (newest first); the tenant is always part of the key.
notificationSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });

// Unread badge and "mark all as read" scans.
notificationSchema.index({ tenantId: 1, userId: 1, readAt: 1, createdAt: -1 });

// Retention: a read notification is removed 90 days after it was read. TTL
// indexes ignore documents without a date, so unread rows are never touched.
notificationSchema.index(
  { readAt: 1 },
  { expireAfterSeconds: NOTIFICATION_READ_RETENTION_DAYS * DAY_SECONDS },
);

export const NotificationModel = model<Notification>('Notification', notificationSchema);
