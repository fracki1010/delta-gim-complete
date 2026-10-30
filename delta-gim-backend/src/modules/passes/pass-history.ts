import type { Types } from 'mongoose';

import type { BookingStatus } from '../../models/booking.js';
import type {
  BookingMovementView,
  CreditMovementView,
  GrantMovementView,
  PassLike,
} from './passes.schemas.js';

/** Lean booking fields the merged credit timeline needs. */
export interface HistoryBookingLike {
  _id: Types.ObjectId;
  sessionId: Types.ObjectId;
  status: BookingStatus;
  bookedAt: Date;
  passId?: Types.ObjectId | null;
  creditsUsed?: number;
  creditRefundedAt?: Date;
}

/** Lean session fields used to enrich a booking movement. */
export interface HistorySessionLike {
  _id: Types.ObjectId;
  activityId: Types.ObjectId;
  startAt: Date;
}

/**
 * One grant movement per bundle.
 *
 * `granted` is the immutable total handed out (the schema requires it and the
 * ledger never mutates it), so it doubles as the original grant amount for
 * legacy rows. `remaining` would drift as credits are consumed and refunded.
 */
export function toGrantMovement(pass: PassLike): GrantMovementView {
  return {
    id: `pass:${String(pass._id)}`,
    type: 'grant',
    at: pass.createdAt.toISOString(),
    credits: pass.granted,
    expiresAt: pass.expiresAt.toISOString(),
    passId: String(pass._id),
  };
}

/**
 * A booking always produced a consume event; when the credit was returned it
 * also produced a refund event at the instant it was marked refunded.
 */
export function toBookingMovements(
  booking: HistoryBookingLike,
  session: HistorySessionLike | undefined,
  activityName: string | null,
): BookingMovementView[] {
  const bookingId = String(booking._id);
  const sessionId = String(booking.sessionId);
  const startsAt = session ? session.startAt.toISOString() : null;

  const base = {
    // Rows written before per-class pricing took exactly one credit.
    credits: booking.creditsUsed ?? 1,
    bookingId,
    sessionId,
    activityName: activityName ?? null,
    startsAt,
    status: booking.status,
  } as const;

  const movements: BookingMovementView[] = [
    {
      ...base,
      id: `consume:${bookingId}`,
      type: 'consume',
      at: booking.bookedAt.toISOString(),
    },
  ];

  if (booking.creditRefundedAt) {
    movements.push({
      ...base,
      id: `refund:${bookingId}`,
      type: 'refund',
      at: booking.creditRefundedAt.toISOString(),
    });
  }

  return movements;
}

/** Newest first; `id` breaks ties so equal instants stay deterministic. */
export function sortMovements(movements: readonly CreditMovementView[]): CreditMovementView[] {
  return [...movements].sort((a, b) => {
    const delta = Date.parse(b.at) - Date.parse(a.at);
    return delta !== 0 ? delta : b.id.localeCompare(a.id);
  });
}

/** Merge every source, sort once, then cap the response at `limit` rows. */
export function limitMovements(
  movements: readonly CreditMovementView[],
  limit: number,
): CreditMovementView[] {
  return sortMovements(movements).slice(0, limit);
}
