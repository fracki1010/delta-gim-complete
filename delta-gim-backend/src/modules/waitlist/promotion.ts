import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { logger } from '../../lib/logger.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { WaitlistEntryModel } from '../../models/waitlist-entry.js';
import { activateBooking } from '../bookings/booking-core.js';
import { releaseSeat, reserveSeat } from '../bookings/capacity.js';
import { resolveCreditCost } from '../bookings/credit-cost.js';
import type { NotificationPort } from '../bookings/ports.js';
import {
  createMembershipService,
  type MembershipService,
} from '../memberships/membership.service.js';
import type { ConsumedCredit, PassService } from '../passes/passes.service.js';

/** A single freed seat should promote one waiter; the cap bounds poisoned queues. */
export const MAX_PROMOTION_ATTEMPTS = 10;

/** Domain codes that mean the candidate simply has no credit to spend. */
const NO_CREDIT_CODES: ReadonlySet<string> = new Set([
  'NO_ACTIVE_PASS',
  'PASS_EXPIRED',
  'PASS_EXHAUSTED',
]);

export interface PromoteNextWaiterInput {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  /** Credit ledger shared with direct bookings so promotion charges the same way. */
  passService: PassService;
  /** Membership ledger shared with direct bookings so promotion covers seats the same way. */
  membershipService?: MembershipService;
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

function isNoCreditError(error: unknown): boolean {
  return error instanceof AppError && NO_CREDIT_CODES.has(error.code);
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

/** Give back the credits consumed before the promoted booking row existed. */
async function refundPromotedCredit(
  passService: PassService,
  tenantId: Types.ObjectId,
  passId: Types.ObjectId,
  userId: Types.ObjectId,
  credits: number,
): Promise<void> {
  try {
    await passService.refundCredit(String(tenantId), passId, userId, credits);
  } catch (error) {
    logger.error(
      { err: error, passId: String(passId), userId: String(userId) },
      'Failed to refund a promotion credit',
    );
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
  const membershipService = input.membershipService ?? createMembershipService();

  const session = await ScheduledSessionModel.findOne({
    _id: input.sessionId,
    tenantId: input.tenantId,
  }).lean();

  // Only future, still-scheduled sessions can seat a promotion.
  if (!session || session.status !== 'scheduled' || session.startAt.getTime() <= now.getTime()) {
    return;
  }

  // Promotion charges exactly what a direct booking of this activity would.
  const cost = await resolveCreditCost(input.tenantId, session.activityId);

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

    // A promoted member covered by an active membership takes the seat for
    // free. Otherwise charge before claiming the seat, mirroring a direct
    // booking: a candidate without a usable pass is requeued and skipped so
    // they are never promoted for free and the next waiter can take the seat.
    const membership = await membershipService.findActive(
      String(input.tenantId),
      String(entry.userId),
      now,
    );
    let credit: ConsumedCredit | null = null;
    let membershipId: Types.ObjectId | null = null;

    if (membership) {
      membershipId = new Types.ObjectId(membership.id);
    } else {
      try {
        credit = await input.passService.consumeCredit(
          String(input.tenantId),
          String(entry.userId),
          now,
          cost,
        );
      } catch (error) {
        if (isNoCreditError(error)) {
          await requeueEntrySafely(input.tenantId, entry._id);
          skipped.push(entry._id);
          continue;
        }
        await requeueEntrySafely(input.tenantId, entry._id);
        throw error;
      }
    }

    const reserved = await reserveSeat({
      tenantId: input.tenantId,
      sessionId: input.sessionId,
      now,
    });

    if (!reserved) {
      if (credit) {
        await refundPromotedCredit(
          input.passService,
          input.tenantId,
          credit.passId,
          entry.userId,
          cost,
        );
      }
      await expireEntry(input.tenantId, entry._id, now);
      continue;
    }

    let booking;
    try {
      booking = await activateBooking({
        tenantId: input.tenantId,
        sessionId: input.sessionId,
        userId: entry.userId,
        ...(credit ? { passId: credit.passId } : {}),
        ...(membershipId ? { membershipId } : {}),
        creditsUsed: credit ? cost : 0,
        bookedAt: now,
      });
    } catch (error) {
      await releaseSeat({ tenantId: input.tenantId, sessionId: input.sessionId });
      if (credit) {
        await refundPromotedCredit(
          input.passService,
          input.tenantId,
          credit.passId,
          entry.userId,
          cost,
        );
      }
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
