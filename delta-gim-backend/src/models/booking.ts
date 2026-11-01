import { Schema, model, type Types } from 'mongoose';

/** A booking is one member's seat on one session occurrence. */
export const BOOKING_STATUSES = ['booked', 'cancelled', 'attended', 'no_show'] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Who caused a cancellation; kept for staff audits and cascade traces. */
export const BOOKING_CANCELLED_BY = ['member', 'staff', 'session_cancelled'] as const;

export type BookingCancelledBy = (typeof BOOKING_CANCELLED_BY)[number];

/**
 * A tenant-scoped reservation row.
 *
 * `(sessionId, userId)` is unique so a member can only ever hold one row per
 * session: re-booking reactivates the cancelled row instead of inserting a
 * second one. `bookedAt` is reset on reactivation; `attendedAt` records when
 * staff marked attendance.
 */
export interface Booking {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  userId: Types.ObjectId;
  status: BookingStatus;
  bookedAt: Date;
  cancelledAt?: Date;
  cancelledBy?: BookingCancelledBy;
  attendedAt?: Date;
  /** Pass the booking consumed; `null` for capacity-only rows. */
  passId?: Types.ObjectId | null;
  /**
   * Credits this booking actually took from its pass. Persisted so a refund
   * returns exactly that amount instead of re-deriving today's pricing.
   */
  creditsUsed?: number;
  /** Set once the consumed credit has been refunded, making refunds idempotent. */
  creditRefundedAt?: Date;
  /** In-flight refund claim; prevents concurrent cancellations from refunding twice. */
  creditRefundClaimedAt?: Date;
  /** Set once this booking's pooled seat has been released, so it releases once. */
  seatReleasedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<Booking>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ScheduledSession', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: [...BOOKING_STATUSES], required: true, default: 'booked' },
    bookedAt: { type: Date, required: true, default: Date.now },
    cancelledAt: { type: Date },
    cancelledBy: { type: String, enum: [...BOOKING_CANCELLED_BY] },
    attendedAt: { type: Date },
    passId: { type: Schema.Types.ObjectId, ref: 'Pass', default: null },
    creditsUsed: {
      type: Number,
      min: 0,
      validate: { validator: Number.isInteger, message: 'creditsUsed must be an integer' },
    },
    creditRefundedAt: { type: Date },
    creditRefundClaimedAt: { type: Date },
    seatReleasedAt: { type: Date },
  },
  { timestamps: true },
);

// One row per session/member; reactivation keeps the single-row invariant.
bookingSchema.index({ sessionId: 1, userId: 1 }, { unique: true });

// Member history (newest first) and roster reads.
bookingSchema.index({ tenantId: 1, userId: 1, status: 1, createdAt: -1 });
bookingSchema.index({ tenantId: 1, sessionId: 1, status: 1 });
bookingSchema.index({ tenantId: 1, sessionId: 1, status: 1, userId: 1 });
// Analytics: credit consumption and booking volume over a date range.
bookingSchema.index({ tenantId: 1, status: 1, bookedAt: 1 });

export const BookingModel = model<Booking>('Booking', bookingSchema);
