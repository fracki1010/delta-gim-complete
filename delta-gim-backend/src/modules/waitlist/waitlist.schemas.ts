import type { Types } from 'mongoose';
import { z } from 'zod';

import type { WaitlistStatus } from '../../models/waitlist-entry.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

const objectId = z.string().regex(OBJECT_ID_PATTERN, 'must be a Mongo ObjectId');

/** Session-scoped waitlist actions use the session id from the path. */
export const waitlistSessionParams = z.object({ sessionId: objectId });

/** A session roster is addressed by the session id. */
export const sessionWaitlistParams = z.object({ id: objectId });

/** A single waitlist row is addressed by its own id. */
export const waitlistEntryParams = z.object({ id: objectId });

/** Public waitlist shape; `position` is derived for waiting entries only. */
export interface WaitlistEntryView {
  id: string;
  tenantId: string;
  sessionId: string;
  userId: string;
  status: WaitlistStatus;
  joinedAt: string;
  promotedAt?: string;
  cancelledAt?: string;
  expiredAt?: string;
  position?: number;
  createdAt: string;
  updatedAt: string;
}

export interface WaitlistEntryLike {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  userId: Types.ObjectId;
  status: WaitlistStatus;
  joinedAt: Date;
  promotedAt?: Date;
  cancelledAt?: Date;
  expiredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export function toWaitlistEntryView(
  entry: WaitlistEntryLike,
  position?: number,
): WaitlistEntryView {
  return {
    id: String(entry._id),
    tenantId: String(entry.tenantId),
    sessionId: String(entry.sessionId),
    userId: String(entry.userId),
    status: entry.status,
    joinedAt: entry.joinedAt.toISOString(),
    ...(entry.promotedAt ? { promotedAt: entry.promotedAt.toISOString() } : {}),
    ...(entry.cancelledAt ? { cancelledAt: entry.cancelledAt.toISOString() } : {}),
    ...(entry.expiredAt ? { expiredAt: entry.expiredAt.toISOString() } : {}),
    ...(position !== undefined ? { position } : {}),
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}
