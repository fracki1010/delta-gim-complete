import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { NotificationModel } from '../../models/notification.js';
import { pushSender as defaultPushSender, type PushSender } from '../push/push.service.js';
import {
  DEFAULT_NOTIFICATION_LIMIT,
  toNotificationView,
  type CreateNotificationInput,
  type ListMyNotificationsOptions,
  type NotificationLike,
  type NotificationView,
} from './notifications.schemas.js';

export interface NotificationInbox {
  notifications: NotificationView[];
  unreadCount: number;
}

export interface NotificationService {
  create(input: CreateNotificationInput): Promise<NotificationView>;
  /** Batch write used by cascades; never inserts an empty batch. */
  createMany(inputs: readonly CreateNotificationInput[]): Promise<void>;
  listMine(
    tenantId: string,
    userId: string,
    options?: ListMyNotificationsOptions,
  ): Promise<NotificationInbox>;
  markRead(tenantId: string, userId: string, id: string): Promise<void>;
  markAllRead(tenantId: string, userId: string): Promise<void>;
}

function notificationNotFound(): AppError {
  return new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notificación no encontrada');
}

function toDocument(input: CreateNotificationInput) {
  return {
    tenantId: new Types.ObjectId(input.tenantId),
    userId: new Types.ObjectId(input.userId),
    type: input.type,
    title: input.title,
    body: input.body,
    ...(input.data !== undefined ? { data: input.data } : {}),
  };
}

/**
 * Tenant-scoped, self-addressed notification inbox.
 *
 * Every read and write filters by both the tenant and the acting user from the
 * verified token, so a member can never see or touch another member's inbox.
 * Creation is intentionally side-effect free beyond the insert: callers own the
 * best-effort policy so a notification failure never rolls back core work.
 */
export interface NotificationServiceDeps {
  push?: PushSender;
}

/** Best-effort device push for a freshly stored notification. Never awaited. */
function pushInBackground(push: PushSender, input: CreateNotificationInput): void {
  void push.sendToUsers(input.tenantId, [input.userId], {
    title: input.title,
    body: input.body,
    url: '/',
  });
}

export function createNotificationService(deps: NotificationServiceDeps = {}): NotificationService {
  const push = deps.push ?? defaultPushSender;

  return {
    async create(input) {
      const notification = await NotificationModel.create(toDocument(input));
      pushInBackground(push, input);
      return toNotificationView(notification);
    },

    async createMany(inputs) {
      if (inputs.length === 0) return;

      await NotificationModel.insertMany(inputs.map(toDocument), { ordered: false });
      for (const input of inputs) pushInBackground(push, input);
    },

    async listMine(tenantId, userId, options = {}) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);
      const limit = options.limit ?? DEFAULT_NOTIFICATION_LIMIT;

      const unreadFilter = { tenantId: tenant, userId: user, readAt: null };
      const filter = options.unreadOnly ? unreadFilter : { tenantId: tenant, userId: user };

      const [notifications, unreadCount] = await Promise.all([
        NotificationModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean(),
        NotificationModel.countDocuments(unreadFilter),
      ]);

      return {
        notifications: notifications.map((notification) =>
          toNotificationView(notification as NotificationLike),
        ),
        unreadCount,
      };
    },

    async markRead(tenantId, userId, id) {
      const updated = await NotificationModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(tenantId),
          userId: new Types.ObjectId(userId),
        },
        { $set: { readAt: new Date() } },
        { returnDocument: 'after' },
      ).lean();

      if (!updated) throw notificationNotFound();
    },

    async markAllRead(tenantId, userId) {
      await NotificationModel.updateMany(
        {
          tenantId: new Types.ObjectId(tenantId),
          userId: new Types.ObjectId(userId),
          readAt: null,
        },
        { $set: { readAt: new Date() } },
      );
    },
  };
}
