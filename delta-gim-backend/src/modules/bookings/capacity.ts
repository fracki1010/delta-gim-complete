import type { Types } from 'mongoose';

import { ScheduledSessionModel } from '../../models/scheduled-session.js';

export interface SeatTarget {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  /** Reservation clock; defaults to the current instant. */
  now?: Date;
}

/**
 * Atomically claim one seat.
 *
 * The predicate (`scheduled`, not started, `bookedCount < capacity`) and the
 * `$inc` are a single-document update, so concurrent callers can never push
 * `bookedCount` above `capacity`. Returns the updated session, or `null` when
 * the seat could not be claimed for any reason.
 */
export async function reserveSeat(target: SeatTarget) {
  const now = target.now ?? new Date();

  return ScheduledSessionModel.findOneAndUpdate(
    {
      _id: target.sessionId,
      tenantId: target.tenantId,
      status: 'scheduled',
      startAt: { $gt: now },
      $expr: { $lt: ['$bookedCount', '$capacity'] },
    },
    { $inc: { bookedCount: 1 } },
    { returnDocument: 'after' },
  ).lean();
}

/**
 * Atomically release one seat, guarded so the counter can never go negative.
 * Releasing a session already reset to zero is a no-op.
 */
export async function releaseSeat(target: Omit<SeatTarget, 'now'>) {
  return ScheduledSessionModel.findOneAndUpdate(
    {
      _id: target.sessionId,
      tenantId: target.tenantId,
      bookedCount: { $gt: 0 },
    },
    { $inc: { bookedCount: -1 } },
    { returnDocument: 'after' },
  ).lean();
}
