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

export const listMyBookingsQuery = z
  .object({
    status: z.enum(BOOKING_STATUSES).optional(),
    from: isoInstant.optional(),
    to: isoInstant.optional(),
  })
  .refine(
    (value) =>
      value.from === undefined ||
      value.to === undefined ||
      value.to.getTime() >= value.from.getTime(),
    { message: '`to` debe ser igual o posterior a `from`', path: ['to'] },
  );

export type ListMyBookingsQuery = z.infer<typeof listMyBookingsQuery>;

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
  /** Membership that covered the seat instead of a credit; `null` otherwise. */
  membershipId?: string | null;
  /** Resolved roster identity; `null` when missing or owned by another tenant. */
  member: MemberSummary | null;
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
  membershipId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toBookingView(
  booking: BookingLike,
  member: MemberSummary | null = null,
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
    membershipId: booking.membershipId ? String(booking.membershipId) : null,
    member,
    createdAt: booking.createdAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  };
}
