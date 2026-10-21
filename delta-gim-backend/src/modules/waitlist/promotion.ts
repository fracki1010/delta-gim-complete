import type { Types } from 'mongoose';

import { logger } from '../../lib/logger.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { WaitlistEntryModel } from '../../models/waitlist-entry.js';
import { activateBooking } from '../bookings/booking-core.js';
import { releaseSeat, reserveSeat } from '../bookings/capacity.js';
import type { NotificationPort } from '../bookings/ports.js';

/** A single freed seat should promote one waiter; the cap bounds poisoned queues. */
export const MAX_PROMOTION_ATTEMPTS = 10;

export interface PromoteNextWaiterInput {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  now?: Date;
  notification: NotificationPort;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

async function expireEntry(
  tenantId: Types.ObjectId,
  entryId: Types.ObjectId,
  now: Date,
): Promise<void> {
  await WaitlistEntryModel.updateOne(
    { _id: entryId, tenantId, status: 'promoted' },
    { $set: { status: 'expired', expiredAt: now } },
  );
}

/**
 * Promote the earliest bookable waiter after a seat is released.
 *
 * The entry is claimed atomically before any booking work, so two concurrent
 * cancellations can never promote the same waiter. Claimed candidates that
 * cannot be booked (already holding a booking, duplicate row, or a failed
 * reservation) are marked `expired` and the next waiter is considered, bounded
 * to {@link MAX_PROMOTION_ATTEMPTS}. A successful promotion leaves the entry
 * `promoted` with its booking and then notifies through the port; notification
 * failures are logged and never roll the promotion back.
 */
export async function promoteNextWaiter(input: PromoteNextWaiterInput): Promise<void> {
  const now = input.now ?? new Date();

  const session = await ScheduledSessionModel.findOne({
    _id: input.sessionId,
    tenantId: input.tenantId,
  }).lean();

  // Only future, still-scheduled sessions can seat a promotion.
  if (!session || session.status !== 'scheduled' || session.startAt.getTime() <= now.getTime()) {
    return;
  }

  for (let attempt = 0; attempt < MAX_PROMOTION_ATTEMPTS; attempt += 1) {
    const entry = await WaitlistEntryModel.findOneAndUpdate(
      { tenantId: input.tenantId, sessionId: input.sessionId, status: 'waiting' },
      { $set: { status: 'promoted', promotedAt: now } },
      { sort: { joinedAt: 1, _id: 1 }, returnDocument: 'after' },
    ).lean();

    if (!entry) return;

    const activeBooking = await BookingModel.exists({
      tenantId: input.tenantId,
      sessionId: input.sessionId,
      userId: entry.userId,
      status: { $ne: 'cancelled' },
    });

    if (activeBooking) {
      await expireEntry(input.tenantId, entry._id, now);
      continue;
    }

    const reserved = await reserveSeat({
      tenantId: input.tenantId,
      sessionId: input.sessionId,
      now,
    });

    if (!reserved) {
      await expireEntry(input.tenantId, entry._id, now);
      continue;
    }

    let booking;
    try {
      booking = await activateBooking({
        tenantId: input.tenantId,
        sessionId: input.sessionId,
        userId: entry.userId,
        bookedAt: now,
      });
    } catch (error) {
      await releaseSeat({ tenantId: input.tenantId, sessionId: input.sessionId });
      if (isDuplicateKeyError(error)) {
        await expireEntry(input.tenantId, entry._id, now);
        continue;
      }
      throw error;
    }

    try {
      await input.notification.waitlistPromoted({
        tenantId: String(input.tenantId),
        sessionId: String(input.sessionId),
        userId: String(entry.userId),
        bookingId: String(booking._id),
      });
    } catch (error) {
      logger.warn(
        { err: error, sessionId: String(input.sessionId), userId: String(entry.userId) },
        'Waitlist promotion notification failed',
      );
    }

    // One released seat promotes exactly one waiter; later callers handle the
    // remaining queue.
    return;
  }
}
