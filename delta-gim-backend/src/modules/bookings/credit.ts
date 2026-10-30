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
  now?: Date;
}

/**
 * Refund the credit attached to a booking at most once.
 *
 * The `creditRefundedAt` marker is claimed atomically before touching the pass,
 * so concurrent cancellations (member, staff, or session cascade) cannot refund
 * the same credit twice. If the pass update fails, the marker is released so a
 * later attempt can retry instead of losing the credit permanently.
 */
export async function refundBookingCredit(input: RefundBookingCreditInput): Promise<boolean> {
  const filter: Record<string, unknown> = {
    _id: input.bookingId,
    tenantId: input.tenantId,
    passId: { $ne: null },
    creditRefundedAt: { $exists: false },
  };

  if (input.expectedPassId) {
    filter.passId = input.expectedPassId;
  }

  let claimed;
  try {
    claimed = await BookingModel.findOneAndUpdate(
      filter,
      { $set: { creditRefundedAt: input.now ?? new Date() } },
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

  try {
    await input.passService.refundCredit(
      String(input.tenantId),
      claimed.passId,
      claimed.userId,
      creditsUsed,
    );
    return true;
  } catch (error) {
    logger.error(
      { err: error, bookingId: String(input.bookingId), passId: String(claimed.passId) },
      'Failed to refund booking credit',
    );

    try {
      await BookingModel.updateOne(
        {
          _id: input.bookingId,
          tenantId: input.tenantId,
          creditRefundedAt: claimed.creditRefundedAt,
        },
        { $unset: { creditRefundedAt: 1 } },
      );
    } catch (unsetError) {
      logger.error(
        { err: unsetError, bookingId: String(input.bookingId) },
        'Failed to release booking refund claim',
      );
    }

    return false;
  }
}
