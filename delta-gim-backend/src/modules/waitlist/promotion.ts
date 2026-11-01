import { Types } from 'mongoose';

import { logger } from '../../lib/logger.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { WaitlistEntryModel } from '../../models/waitlist-entry.js';
import { activateBooking } from '../bookings/booking-core.js';
import { releaseSeat, reserveSeat } from '../bookings/capacity.js';
import { chargeActivity, isNoCreditError } from '../bookings/credit-charge.js';
import { resolveActivityPricing } from '../bookings/credit-cost.js';
import type { NotificationPort } from '../bookings/ports.js';
import type { PassService } from '../passes/passes.service.js';

/** A single freed seat should promote one waiter; the cap bounds poisoned queues. */
export const MAX_PROMOTION_ATTEMPTS = 10;

export interface PromoteNextWaiterInput {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  /** Credit ledger shared with direct bookings so promotion charges the same way. */
  passService: PassService;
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
 * Return a claimed entry to the queue so a later freed seat retries it.
 *
 * A member without a usable pass keeps their FIFO position instead of losing
 * it; they are skipped by the current promotion pass but stay visible as
 * `waiting` to the desk until they hold a pass.
 */
async function requeueEntry(tenantId: Types.ObjectId, entryId: Types.ObjectId): Promise<void> {
  await WaitlistEntryModel.updateOne(
    { _id: entryId, tenantId, status: 'promoted' },
    { $set: { status: 'waiting' }, $unset: { promotedAt: 1 } },
  );
}

/** Requeue best-effort without masking the original promotion failure. */
async function requeueEntrySafely(
  tenantId: Types.ObjectId,
  entryId: Types.ObjectId,
): Promise<void> {
  try {
    await requeueEntry(tenantId, entryId);
  } catch (error) {
    logger.error(
      { err: error, entryId: String(entryId) },
      'Failed to requeue waitlist entry after a promotion attempt',
    );
  }
}

/**
 * Give back the credits consumed before the promoted booking row existed.
 * Returns whether the ledger actually credited the pass, so a rejected update
 * is never reported as a successful compensation.
 */
async function refundPromotedCredit(
  passService: PassService,
  tenantId: Types.ObjectId,
  passId: Types.ObjectId,
  userId: Types.ObjectId,
  credits: number,
): Promise<boolean> {
  try {
    const refunded = await passService.refundCredit(String(tenantId), passId, userId, credits);
    if (!refunded) {
      logger.error(
        { passId: String(passId), userId: String(userId), credits },
        'Pass rejected the promotion credit refund; nothing was credited',
      );
    }
    return refunded;
  } catch (error) {
    logger.error(
      { err: error, passId: String(passId), userId: String(userId) },
      'Failed to refund a promotion credit',
    );
    return false;
  }
}

/**
 * Promote the earliest bookable waiter after a seat is released.
 *
 * The entry is claimed atomically before any booking work, so two concurrent
 * cancellations can never promote the same waiter. A promoted booking costs
 * the activity's resolved credit amount exactly like a direct booking: credits
 * are consumed before the seat is reserved and refunded if either the
 * reservation or the booking row fails, so promotion can never grant a free
 * seat. A candidate without a usable pass is returned to `waiting` (keeping
 * their position) and skipped for this pass, leaving the seat for the next
 * waiter who can pay for it.
 *
 * Claimed candidates that cannot be booked for other reasons (already holding a
 * booking, duplicate row, or a failed reservation) are marked `expired` and the
 * next waiter is considered, bounded to {@link MAX_PROMOTION_ATTEMPTS}. A
 * successful promotion leaves the entry `promoted` with its booking and then
 * notifies through the port; notification failures are logged and never roll
 * the promotion back.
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

  // Promotion charges exactly what a direct booking of this activity would.
  const pricing = await resolveActivityPricing(input.tenantId, session.activityId);

  // Entries already skipped for missing credit stay `waiting`, so exclude them
  // from later attempts to avoid cycling on the same candidate.
  const skipped: Types.ObjectId[] = [];

  for (let attempt = 0; attempt < MAX_PROMOTION_ATTEMPTS; attempt += 1) {
    const filter: Record<string, unknown> = {
      tenantId: input.tenantId,
      sessionId: input.sessionId,
      status: 'waiting',
    };

    if (skipped.length > 0) {
      filter._id = { $nin: skipped };
    }

    const entry = await WaitlistEntryModel.findOneAndUpdate(
      filter,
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

    // A promoted booking costs credits exactly like a direct booking: charge
    // before claiming the seat. A candidate without a usable pass is requeued
    // and skipped so they are never promoted for free and the next waiter can
    // take the seat.
    let charge;
    try {
      charge = await chargeActivity({
        passService: input.passService,
        tenantId: input.tenantId,
        userId: entry.userId,
        pricing,
        now,
      });
    } catch (error) {
      if (isNoCreditError(error)) {
        await requeueEntrySafely(input.tenantId, entry._id);
        skipped.push(entry._id);
        continue;
      }
      await requeueEntrySafely(input.tenantId, entry._id);
      throw error;
    }

    // A throw from the reservation path must give the promotion credit back:
    // a waiter is never charged for a seat that was not secured.
    let reserved;
    try {
      reserved = await reserveSeat({
        tenantId: input.tenantId,
        sessionId: input.sessionId,
        now,
      });
    } catch (error) {
      await refundPromotedCredit(
        input.passService,
        input.tenantId,
        charge.credit.passId,
        entry.userId,
        charge.cost,
      );
      await requeueEntrySafely(input.tenantId, entry._id);
      throw error;
    }

    if (!reserved) {
      await refundPromotedCredit(
        input.passService,
        input.tenantId,
        charge.credit.passId,
        entry.userId,
        charge.cost,
      );
      await expireEntry(input.tenantId, entry._id, now);
      continue;
    }

    let booking;
    try {
      booking = await activateBooking({
        tenantId: input.tenantId,
        sessionId: input.sessionId,
        userId: entry.userId,
        passId: charge.credit.passId,
        creditsUsed: charge.cost,
        bookedAt: now,
      });
    } catch (error) {
      // Independent compensations: a failing seat release must not skip the
      // refund of the credit that was already consumed.
      await Promise.allSettled([
        releaseSeat({ tenantId: input.tenantId, sessionId: input.sessionId }),
        refundPromotedCredit(
          input.passService,
          input.tenantId,
          charge.credit.passId,
          entry.userId,
          charge.cost,
        ),
      ]);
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
