import type { Types } from 'mongoose';
import { z } from 'zod';

import {
  BOOKING_STATUSES,
  type BookingCancelledBy,
  type BookingStatus,
} from '../../models/booking.js';
import type { MemberSummary } from '../users/users.schemas.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const objectId = z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo');

function isInstant(value: string): boolean {
  return INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

const isoInstant = z
  .string()
  .refine(isInstant, 'debe ser un instante ISO-8601 con zona horaria explícita')
  .transform((value) => new Date(value));

/** Session-scoped booking actions use the session id from the path. */
export const bookingSessionParams = z.object({ sessionId: objectId });

/**
 * Staff booking a member on their behalf carries the target identity in the
 * body; the acting identity still comes from the verified token.
 */
export const bookingOnBehalfBody = z.object({ userId: objectId });

export type BookingOnBehalfBody = z.infer<typeof bookingOnBehalfBody>;

/** Rosters are addressed by the session id. */
export const sessionRosterParams = z.object({ id: objectId });

/** A single booking row is addressed by its own id. */
export const bookingIdParams = z.object({ id: objectId });

export const attendanceParams = z.object({
  sessionId: objectId,
  bookingId: objectId,
});

export const attendanceBody = z.object({
  status: z.enum(['attended', 'no_show']),
});

export type AttendanceBody = z.infer<typeof attendanceBody>;

/**
 * Member booking history query.
 *
 * `before` is an opaque cursor: the id of the last row already seen. The page
 * walks `(bookedAt, _id)` descending, so a booking id is a stable boundary even
 * when several rows share an instant. `limit` defaults to 50 and is capped at
 * 200, which keeps the current UI (no cursor) on a single default page.
 */
export const listMyBookingsQuery = z
  .object({
    status: z.enum(BOOKING_STATUSES).optional(),
    from: isoInstant.optional(),
    to: isoInstant.optional(),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .default(50)
      .transform((value) => Math.min(value, 200)),
    before: z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo').optional(),
  })
  .refine(
    (value) =>
      value.from === undefined ||
      value.to === undefined ||
      value.to.getTime() >= value.from.getTime(),
    { message: '`to` debe ser igual o posterior a `from`', path: ['to'] },
  );

export type ListMyBookingsQuery = z.infer<typeof listMyBookingsQuery>;

/** One page of member bookings plus the cursor for the next older page. */
export interface BookingsPage {
  bookings: BookingView[];
  /** Booking id to pass as `before`, or `null` when the page is the last one. */
  nextCursor: string | null;
}

/** Public booking shape: ids are strings, instants are ISO-8601. */
export interface BookingView {
  id: string;
  tenantId: string;
  sessionId: string;
  userId: string;
  status: BookingStatus;
  bookedAt: string;
  cancelledAt?: string;
  cancelledBy?: BookingCancelledBy;
  attendedAt?: string;
  /** Credits this booking consumed; lets staff show the exact refund. */
  creditsUsed?: number;
  /** Resolved roster identity; `null` when missing or owned by another tenant. */
  member: MemberSummary | null;
  /** Derived from the member record; lets staff spot risk without the details. */
  medicalAlert: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BookingLike {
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
  createdAt: Date;
  updatedAt: Date;
}

export function toBookingView(
  booking: BookingLike,
  member: MemberSummary | null = null,
  medicalAlert = false,
): BookingView {
  return {
    id: String(booking._id),
    tenantId: String(booking.tenantId),
    sessionId: String(booking.sessionId),
    userId: String(booking.userId),
    status: booking.status,
    bookedAt: booking.bookedAt.toISOString(),
    ...(booking.cancelledAt ? { cancelledAt: booking.cancelledAt.toISOString() } : {}),
    ...(booking.cancelledBy ? { cancelledBy: booking.cancelledBy } : {}),
    ...(booking.attendedAt ? { attendedAt: booking.attendedAt.toISOString() } : {}),
    ...(booking.creditsUsed !== undefined ? { creditsUsed: booking.creditsUsed } : {}),
    member,
    medicalAlert,
    createdAt: booking.createdAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  };
}
