import type { Types } from 'mongoose';

import { logger } from '../../lib/logger.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { claimPoolSeat, ensurePool, releasePoolSeat } from '../sessions/session-pool.js';

export interface SeatTarget {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  /** Reservation clock; defaults to the current instant. */
  now?: Date;
}

/** A concrete booking whose claimed seat must be released at most once. */
export interface BookingSeatTarget extends Omit<SeatTarget, 'now'> {
  bookingId: Types.ObjectId;
}

/**
 * Atomically claim one seat from the shared slot pool.
 *
 * The pool for the session's exact window is resolved (and its capacity
 * refreshed from the member sessions) first. The hard limit lives on the pool,
 * so sibling sessions starting and ending at the same instant draw from the
 * same seats: a 4-seat and a 2-seat class share six. If the pool is full the
 * claim returns `null`. Then the session's own `bookedCount` is incremented for
 * display; if that second write fails or throws the pool seat is compensated
 * back so a failed display update can never leak capacity.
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

  try {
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
  } catch (error) {
    // The claim is already durable at this point: give it back before the
    // caller sees the failure, otherwise a thrown display write leaks a seat.
    try {
      await releasePoolSeat(target.tenantId, session.startAt, session.endAt);
    } catch (releaseError) {
      logger.error(
        { err: releaseError, sessionId: String(target.sessionId) },
        'Failed to compensate a pool seat after a failed reservation',
      );
    }
    throw error;
  }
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

/**
 * Release the seat held by one concrete booking exactly once.
 *
 * The booking row carries a `seatReleasedAt` identity that is claimed with a
 * guarded update before touching the pool. A session cancellation cascade and a
 * concurrent member cancellation therefore cannot decrement the shared pool
 * twice for the same seat. If the pool decrement fails or throws, the claim is
 * removed again so a later attempt can retry instead of losing the release.
 */
export async function releaseBookingSeat(target: BookingSeatTarget): Promise<boolean> {
  let claimed;
  try {
    claimed = await BookingModel.findOneAndUpdate(
      {
        _id: target.bookingId,
        tenantId: target.tenantId,
        seatReleasedAt: { $exists: false },
      },
      { $set: { seatReleasedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
  } catch (error) {
    logger.error(
      { err: error, bookingId: String(target.bookingId) },
      'Failed to claim booking seat release',
    );
    return false;
  }

  // Another cancellation (or the session cascade) already released this seat.
  if (!claimed) return false;

  try {
    await releaseSeat({ tenantId: target.tenantId, sessionId: target.sessionId });
    return true;
  } catch (error) {
    logger.error(
      { err: error, bookingId: String(target.bookingId) },
      'Failed to release a booking seat; restoring the release claim for a retry',
    );
    try {
      await BookingModel.updateOne(
        {
          _id: target.bookingId,
          tenantId: target.tenantId,
          seatReleasedAt: claimed.seatReleasedAt,
        },
        { $unset: { seatReleasedAt: 1 } },
      );
    } catch (unsetError) {
      logger.error(
        { err: unsetError, bookingId: String(target.bookingId) },
        'Failed to restore booking seat release claim',
      );
    }
    return false;
  }
}
