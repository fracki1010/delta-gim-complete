import type { Types } from 'mongoose';

import { logger } from '../../lib/logger.js';
import { BookingModel } from '../../models/booking.js';
import type { PassService } from '../passes/passes.service.js';

export interface RefundBookingCreditInput {
  tenantId: Types.ObjectId;
  bookingId: Types.ObjectId;
  passService: PassService;
  /** Set when a caller must only refund the pass it observed, not a newer one. */
  expectedPassId?: Types.ObjectId;
  /**
   * Set when a caller must only refund the activation it observed. A
   * cancel→rebook race reactivates the same row with a fresh `bookedAt`, so a
   * stale refund can never consume the new activation's credit.
   */
  expectedBookedAt?: Date;
  now?: Date;
}

/** A claim older than this is considered abandoned and may be retried. */
const REFUND_CLAIM_TIMEOUT_MS = 5 * 60_000;

/**
 * Refund the credit attached to a booking at most once.
 *
 * A claim (`creditRefundClaimedAt`) is taken atomically before touching the
 * pass so concurrent cancellations (member, staff, or session cascade) cannot
 * refund the same credit twice. The permanent `creditRefundedAt` marker is set
 * **only after** the pass actually received the credits, so a pass write that
 * returns `false` or throws leaves the booking retryable instead of reporting a
 * refund that never happened.
 *
 * A failed or rejected pass update releases the claim. An abandoned claim (for
 * example, a process crash between the claim and the pass write) is reclaimed
 * after {@link REFUND_CLAIM_TIMEOUT_MS}, which keeps the refund retryable
 * without a transaction.
 */
export async function refundBookingCredit(input: RefundBookingCreditInput): Promise<boolean> {
  const now = input.now ?? new Date();
  const staleBefore = new Date(now.getTime() - REFUND_CLAIM_TIMEOUT_MS);

  const filter: Record<string, unknown> = {
    _id: input.bookingId,
    tenantId: input.tenantId,
    passId: { $ne: null },
    creditRefundedAt: { $exists: false },
    $or: [
      { creditRefundClaimedAt: { $exists: false } },
      { creditRefundClaimedAt: { $lt: staleBefore } },
    ],
  };

  if (input.expectedPassId) {
    filter.passId = input.expectedPassId;
  }
  if (input.expectedBookedAt) {
    filter.bookedAt = input.expectedBookedAt;
  }

  let claimed;
  try {
    claimed = await BookingModel.findOneAndUpdate(
      filter,
      { $set: { creditRefundClaimedAt: now } },
      { returnDocument: 'after' },
    ).lean();
  } catch (error) {
    logger.error(
      { err: error, bookingId: String(input.bookingId) },
      'Failed to claim booking credit refund',
    );
    return false;
  }

  if (!claimed?.passId) return false;

  // Rows written before per-class pricing lack `creditsUsed`; those always
  // consumed exactly one credit, so the fallback keeps their refunds exact.
  const creditsUsed = claimed.creditsUsed ?? 1;

  let refunded = false;
  try {
    refunded = await input.passService.refundCredit(
      String(input.tenantId),
      claimed.passId,
      claimed.userId,
      creditsUsed,
    );
  } catch (error) {
    logger.error(
      { err: error, bookingId: String(input.bookingId), passId: String(claimed.passId) },
      'Failed to refund booking credit',
    );
  }

  if (!refunded) {
    // Nothing was credited: drop the claim so a later cancellation can retry.
    try {
      await BookingModel.updateOne(
        {
          _id: input.bookingId,
          tenantId: input.tenantId,
          creditRefundClaimedAt: now,
          creditRefundedAt: { $exists: false },
        },
        { $unset: { creditRefundClaimedAt: 1 } },
      );
    } catch (unsetError) {
      logger.error(
        { err: unsetError, bookingId: String(input.bookingId) },
        'Failed to release booking refund claim',
      );
    }
    return false;
  }

  // The pass was credited: now and only now is the refund permanently recorded.
  try {
    const marked = await BookingModel.updateOne(
      {
        _id: input.bookingId,
        tenantId: input.tenantId,
        creditRefundClaimedAt: now,
        creditRefundedAt: { $exists: false },
      },
      { $set: { creditRefundedAt: now }, $unset: { creditRefundClaimedAt: 1 } },
    );

    if (marked.modifiedCount === 0) {
      logger.error(
        { bookingId: String(input.bookingId), passId: String(claimed.passId) },
        'Refunded credit but could not persist the refund marker',
      );
    }
  } catch (error) {
    logger.error(
      { err: error, bookingId: String(input.bookingId), passId: String(claimed.passId) },
      'Refunded credit but failed to persist the refund marker',
    );
  }

  return true;
}
