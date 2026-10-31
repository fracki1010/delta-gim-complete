import type { Types } from 'mongoose';

import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { claimPoolSeat, ensurePool, releasePoolSeat } from '../sessions/session-pool.js';

export interface SeatTarget {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  /** Reservation clock; defaults to the current instant. */
  now?: Date;
}

/**
 * Atomically claim one seat from the shared slot pool.
 *
 * The pool for the session's exact window is resolved (and its capacity
 * refreshed from the member sessions) first. The hard limit lives on the pool,
 * so sibling sessions starting and ending at the same instant draw from the
 * same seats: a 4-seat and a 2-seat class share six. If the pool is full the
 * claim returns `null`. Then the session's own `bookedCount` is incremented for
 * display; if that second write fails the pool seat is compensated back so a
 * failed display update can never leak capacity.
 */
export async function reserveSeat(target: SeatTarget) {
  const now = target.now ?? new Date();

  const session = await ScheduledSessionModel.findOne({
    _id: target.sessionId,
    tenantId: target.tenantId,
    status: 'scheduled',
    startAt: { $gt: now },
  }).lean();

  if (!session) return null;

  await ensurePool(target.tenantId, session.startAt, session.endAt);

  const claimed = await claimPoolSeat(target.tenantId, session.startAt, session.endAt);
  if (!claimed) return null;

  const updated = await ScheduledSessionModel.findOneAndUpdate(
    {
      _id: target.sessionId,
      tenantId: target.tenantId,
      status: 'scheduled',
      startAt: { $gt: now },
    },
    { $inc: { bookedCount: 1 } },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    await releasePoolSeat(target.tenantId, session.startAt, session.endAt);
    return null;
  }

  return updated;
}

/**
 * Release one seat from the shared pool and the session's display counter.
 *
 * Both decrements are guarded at zero, so releasing a seat that was already
 * reset (for example by the session cancellation cascade) is a no-op.
 */
export async function releaseSeat(target: Omit<SeatTarget, 'now'>): Promise<void> {
  const session = await ScheduledSessionModel.findOne({
    _id: target.sessionId,
    tenantId: target.tenantId,
  }).lean();

  const releaseDisplay = ScheduledSessionModel.updateOne(
    {
      _id: target.sessionId,
      tenantId: target.tenantId,
      bookedCount: { $gt: 0 },
    },
    { $inc: { bookedCount: -1 } },
  );

  if (!session) {
    await releaseDisplay;
    return;
  }

  await Promise.all([
    releaseDisplay,
    releasePoolSeat(target.tenantId, session.startAt, session.endAt),
  ]);
}
