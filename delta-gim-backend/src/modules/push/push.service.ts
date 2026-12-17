import { sendNotification, setVapidDetails } from 'web-push';
import { Types } from 'mongoose';

import { env } from '../../config/env.js';
import { logger, type Logger } from '../../lib/logger.js';
import { PushSubscriptionModel } from '../../models/push-subscription.js';

export interface PushPayload {
  title: string;
  body: string;
  /** In-app route to open when the member taps the notification. */
  url: string;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface PushSender {
  /** Null when no VAPID key pair is configured; push is then a no-op. */
  readonly publicKey: string | null;
  /** Fire-and-forget delivery to every device of the given members. Never throws. */
  sendToUsers(tenantId: string, userIds: readonly string[], payload: PushPayload): Promise<void>;
}

export interface PushSenderDeps {
  vapid?: VapidConfig | null;
  log?: Logger;
}

/** Endpoints the push service reports as gone are removed, not retried. */
const GONE_STATUS_CODES = new Set([404, 410]);

/** Builds the sender. Without VAPID keys every method degrades to a no-op. */
export function createPushSender(deps: PushSenderDeps = {}): PushSender {
  const vapid = deps.vapid ?? null;
  const log = deps.log ?? logger;

  if (vapid) {
    setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  }

  return {
    publicKey: vapid?.publicKey ?? null,

    async sendToUsers(tenantId, userIds, payload) {
      if (!vapid || userIds.length === 0) return;

      try {
        const subscriptions = await PushSubscriptionModel.find({
          tenantId: new Types.ObjectId(tenantId),
          userId: { $in: userIds.map((id) => new Types.ObjectId(id)) },
        }).lean();

        await Promise.all(
          subscriptions.map(async (subscription) => {
            try {
              await sendNotification(
                { endpoint: subscription.endpoint, keys: subscription.keys },
                JSON.stringify(payload),
                { TTL: 60 * 60 },
              );
            } catch (error) {
              const statusCode = (error as { statusCode?: number }).statusCode;
              if (statusCode !== undefined && GONE_STATUS_CODES.has(statusCode)) {
                await PushSubscriptionModel.deleteOne({ _id: subscription._id });
                return;
              }
              log.warn({ err: error, statusCode }, 'Push delivery failed');
            }
          }),
        );
      } catch (error) {
        log.warn({ err: error }, 'Push fan-out failed');
      }
    },
  };
}

/** Process-wide sender built from the validated environment. */
export const pushSender: PushSender = createPushSender({
  vapid:
    env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
      ? {
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY,
          subject: env.VAPID_SUBJECT,
        }
      : null,
});
