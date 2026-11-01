import type { Types } from 'mongoose';

import { BookingModel, type BookingCancelledBy, type BookingStatus } from '../../models/booking.js';

export interface ActivateBookingInput {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  userId: Types.ObjectId;
  /** Pass consumed by this activation; omitted for capacity-only bookings. */
  passId?: Types.ObjectId;
  /** Credits consumed by this activation. */
  creditsUsed?: number;
  /** Reset on every activation; a reactivated row gets a fresh timestamp. */
  bookedAt?: Date;
}

/** Structural shape shared by lean reads and hydrated documents. */
export interface BookingRecord {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  userId: Types.ObjectId;
  status: BookingStatus;
  bookedAt: Date;
  cancelledAt?: Date;
  cancelledBy?: BookingCancelledBy;
  attendedAt?: Date;
  passId?: Types.ObjectId | null;
  creditsUsed?: number;
  creditRefundedAt?: Date;
  creditRefundClaimedAt?: Date;
  seatReleasedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Activate the member's booking row for a session.
 *
 * A previously cancelled row is reactivated in place (preserving the
 * `(sessionId, userId)` single-row invariant). When no row exists a plain
 * insert is attempted, so concurrent activations collide on the unique index
 * instead of silently updating each other — the caller releases the extra
 * seat and maps the duplicate to `ALREADY_BOOKED`.
 */
export async function activateBooking(input: ActivateBookingInput): Promise<BookingRecord> {
  const bookedAt = input.bookedAt ?? new Date();
  // Every activation spends credits, so the amount taken is persisted here.
  const creditsUsed = input.creditsUsed ?? 0;

  const reactivated = await BookingModel.findOneAndUpdate(
    {
      tenantId: input.tenantId,
      sessionId: input.sessionId,
      userId: input.userId,
      status: 'cancelled',
    },
    {
      $set: {
        status: 'booked',
        bookedAt,
        // Re-decided on every activation: a reactivated seat must not keep a
        // stale pass, or a later cancellation could refund a credit that was
        // never consumed.
        passId: input.passId ?? null,
        creditsUsed,
      },
      // A reactivation is a new booking, so prior refund and release markers
      // must not suppress the compensation owed for the credit and seat this
      // activation just took.
      $unset: {
        cancelledAt: 1,
        cancelledBy: 1,
        attendedAt: 1,
        creditRefundedAt: 1,
        creditRefundClaimedAt: 1,
        seatReleasedAt: 1,
      },
    },
    { returnDocument: 'after' },
  ).lean();

  if (reactivated) return reactivated as BookingRecord;

  const created = await BookingModel.create({
    tenantId: input.tenantId,
    sessionId: input.sessionId,
    userId: input.userId,
    status: 'booked',
    bookedAt,
    ...(input.passId ? { passId: input.passId } : {}),
    creditsUsed,
  });

  return created;
}
