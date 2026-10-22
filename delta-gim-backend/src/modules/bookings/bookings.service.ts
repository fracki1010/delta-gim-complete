import { Types } from 'mongoose';

import type { Role } from '../../auth/roles.js';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/app-error.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { attendanceOpensAt } from './attendance-window.js';
import { releaseSeat, reserveSeat } from './capacity.js';
import { activateBooking } from './booking-core.js';
import { toBookingView, type BookingView, type ListMyBookingsQuery } from './bookings.schemas.js';
import {
  noopNotificationPort,
  noopEntitlementPort,
  type EntitlementPort,
  type NotificationPort,
} from './ports.js';
import { resolveMembers } from '../users/member-lookup.js';
import { promoteNextWaiter } from '../waitlist/promotion.js';
import type { SessionLike } from '../sessions/sessions.schemas.js';

export interface BookingServiceDeps {
  notificationPort?: NotificationPort;
  entitlementPort?: EntitlementPort;
  /** Overrides the validated runtime window; tests inject `0` for legacy rules. */
  attendanceWindowMinutes?: number;
}

export interface BookingService {
  book(tenantId: string, actorId: string, sessionId: string): Promise<BookingView>;
  cancel(
    tenantId: string,
    actorId: string,
    roles: readonly Role[],
    bookingId: string,
  ): Promise<void>;
  listMine(tenantId: string, actorId: string, query: ListMyBookingsQuery): Promise<BookingView[]>;
  listForSession(tenantId: string, sessionId: string): Promise<BookingView[]>;
  markAttendance(
    tenantId: string,
    sessionId: string,
    bookingId: string,
    status: 'attended' | 'no_show',
  ): Promise<BookingView>;
}

const STAFF_ROLES: ReadonlySet<Role> = new Set(['reception', 'admin', 'super_admin']);

const BOOKABLE_STATUSES = ['booked', 'attended', 'no_show'] as const;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

function isStaff(roles: readonly Role[]): boolean {
  return roles.some((role) => STAFF_ROLES.has(role));
}

async function loadSession(
  tenantId: Types.ObjectId,
  sessionId: Types.ObjectId,
): Promise<SessionLike> {
  const session = await ScheduledSessionModel.findOne({
    _id: sessionId,
    tenantId,
  }).lean();

  if (!session) throw new AppError(404, 'SESSION_NOT_FOUND', 'Sesión no encontrada');
  return session;
}

/**
 * Translate a failed atomic reservation into the most precise domain error.
 * A missing/foreign session stays `404` to avoid enumeration.
 */
function reservationError(session: SessionLike | null, now: Date): AppError {
  if (!session) {
    return new AppError(404, 'SESSION_NOT_FOUND', 'Sesión no encontrada');
  }
  if (session.status !== 'scheduled') {
    return new AppError(409, 'SESSION_CANCELLED', 'La sesión está cancelada');
  }
  if (session.startAt.getTime() <= now.getTime()) {
    return new AppError(409, 'SESSION_STARTED', 'La sesión ya comenzó');
  }
  return new AppError(409, 'SESSION_FULL', 'La sesión está llena');
}

/**
 * Tenant-scoped booking service.
 *
 * Capacity is reserved before the booking row is written and released on any
 * downstream failure, so the only possible leak is an under-capacity counter —
 * never an oversold session. The acting user always comes from the verified
 * token; no method reads an identity from the request body.
 */
export function createBookingService(deps: BookingServiceDeps = {}): BookingService {
  const notificationPort = deps.notificationPort ?? noopNotificationPort;
  const entitlementPort = deps.entitlementPort ?? noopEntitlementPort;
  const attendanceWindowMinutes = deps.attendanceWindowMinutes ?? env.ATTENDANCE_WINDOW_MINUTES;

  // The entitlement seam exists for later slices; capacity-only booking never
  // consumes a pass, so the no-op port is intentionally not consulted here.
  void entitlementPort;

  return {
    async book(tenantId, actorId, sessionId) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(actorId);
      const sessionObjectId = new Types.ObjectId(sessionId);
      const now = new Date();

      const session = await loadSession(tenant, sessionObjectId);
      if (session.status !== 'scheduled') {
        throw new AppError(409, 'SESSION_CANCELLED', 'La sesión está cancelada');
      }
      if (session.startAt.getTime() <= now.getTime()) {
        throw new AppError(409, 'SESSION_STARTED', 'La sesión ya comenzó');
      }

      const existing = await BookingModel.findOne({
        tenantId: tenant,
        sessionId: sessionObjectId,
        userId: user,
      }).lean();

      if (existing && existing.status !== 'cancelled') {
        throw new AppError(409, 'ALREADY_BOOKED', 'Ya tienes una reserva para esta sesión');
      }

      const reserved = await reserveSeat({ tenantId: tenant, sessionId: sessionObjectId, now });
      if (!reserved) {
        const latest = await ScheduledSessionModel.findOne({
          _id: sessionObjectId,
          tenantId: tenant,
        }).lean();
        throw reservationError(latest, now);
      }

      let booking;
      try {
        booking = await activateBooking({
          tenantId: tenant,
          sessionId: sessionObjectId,
          userId: user,
          bookedAt: now,
        });
      } catch (error) {
        await releaseSeat({ tenantId: tenant, sessionId: sessionObjectId });
        if (isDuplicateKeyError(error)) {
          throw new AppError(409, 'ALREADY_BOOKED', 'Ya tienes una reserva para esta sesión');
        }
        throw error;
      }

      // The session may have been cancelled between the preload and the insert.
      // Cancel the in-flight row, release the seat, and fail the request.
      const fresh = await ScheduledSessionModel.findOne({
        _id: sessionObjectId,
        tenantId: tenant,
      }).lean();

      if (!fresh || fresh.status !== 'scheduled') {
        await BookingModel.updateOne(
          { _id: booking._id, tenantId: tenant, status: 'booked' },
          {
            $set: {
              status: 'cancelled',
              cancelledAt: new Date(),
              cancelledBy: 'session_cancelled',
            },
          },
        );
        await releaseSeat({ tenantId: tenant, sessionId: sessionObjectId });
        throw new AppError(409, 'SESSION_CANCELLED', 'La sesión fue cancelada');
      }

      return toBookingView(booking);
    },

    async cancel(tenantId, actorId, roles, bookingId) {
      const tenant = new Types.ObjectId(tenantId);
      const booking = await BookingModel.findOne({
        _id: new Types.ObjectId(bookingId),
        tenantId: tenant,
      }).lean();

      if (!booking) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Reserva no encontrada');
      }

      const staff = isStaff(roles);
      if (!staff && String(booking.userId) !== actorId) {
        throw new AppError(403, 'FORBIDDEN', 'Solo puedes cancelar tu propia reserva');
      }
      if (booking.status !== 'booked') {
        throw new AppError(
          409,
          'BOOKING_NOT_BOOKED',
          'La reserva no se puede cancelar en su estado actual',
        );
      }

      const session = await ScheduledSessionModel.findOne({
        _id: booking.sessionId,
        tenantId: tenant,
      }).lean();

      if (!session) {
        throw new AppError(404, 'SESSION_NOT_FOUND', 'Sesión no encontrada');
      }

      const now = new Date();
      if (!staff && session.startAt.getTime() <= now.getTime()) {
        throw new AppError(409, 'SESSION_STARTED', 'La sesión ya comenzó');
      }

      const cancelled = await BookingModel.findOneAndUpdate(
        { _id: booking._id, tenantId: tenant, status: 'booked' },
        {
          $set: {
            status: 'cancelled',
            cancelledAt: now,
            cancelledBy: staff ? 'staff' : 'member',
          },
        },
        { returnDocument: 'after' },
      ).lean();

      if (!cancelled) {
        throw new AppError(
          409,
          'BOOKING_NOT_BOOKED',
          'La reserva no se puede cancelar en su estado actual',
        );
      }

      await releaseSeat({ tenantId: tenant, sessionId: booking.sessionId });

      if (session.status === 'scheduled') {
        await promoteNextWaiter({
          tenantId: tenant,
          sessionId: booking.sessionId,
          now,
          notification: notificationPort,
        });
      }
    },

    async listMine(tenantId, actorId, query) {
      const filter: Record<string, unknown> = {
        tenantId: new Types.ObjectId(tenantId),
        userId: new Types.ObjectId(actorId),
      };

      if (query.status) filter.status = query.status;
      if (query.from || query.to) {
        filter.bookedAt = {
          ...(query.from ? { $gte: query.from } : {}),
          ...(query.to ? { $lte: query.to } : {}),
        };
      }

      const bookings = await BookingModel.find(filter).sort({ bookedAt: -1, _id: -1 }).lean();

      return bookings.map((booking) => toBookingView(booking));
    },

    async listForSession(tenantId, sessionId) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionObjectId = new Types.ObjectId(sessionId);
      await loadSession(tenant, sessionObjectId);

      // Cancelled rows are history; the roster shows seats that were held.
      const bookings = await BookingModel.find({
        tenantId: tenant,
        sessionId: sessionObjectId,
        status: { $in: [...BOOKABLE_STATUSES] },
      })
        .sort({ createdAt: 1, _id: 1 })
        .lean();

      // Resolve identities after sorting so enrichment cannot reorder the roster.
      const members = await resolveMembers(
        tenant,
        bookings.map((booking) => booking.userId),
      );

      return bookings.map((booking) =>
        toBookingView(booking, members.get(String(booking.userId)) ?? null),
      );
    },

    async markAttendance(tenantId, sessionId, bookingId, status) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionObjectId = new Types.ObjectId(sessionId);
      const bookingObjectId = new Types.ObjectId(bookingId);

      const session = await loadSession(tenant, sessionObjectId);
      const now = new Date();

      // Attendance opens `attendanceWindowMinutes` before the start; `0` keeps
      // the legacy post-start rule.
      const opensAt = attendanceOpensAt(session.startAt, attendanceWindowMinutes);
      if (now.getTime() < opensAt.getTime()) {
        throw new AppError(409, 'SESSION_NOT_STARTED', 'La sesión aún no ha comenzado');
      }

      const exists = await BookingModel.exists({
        _id: bookingObjectId,
        tenantId: tenant,
        sessionId: sessionObjectId,
      });
      if (!exists) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Reserva no encontrada');
      }

      const updated = await BookingModel.findOneAndUpdate(
        {
          _id: bookingObjectId,
          tenantId: tenant,
          sessionId: sessionObjectId,
          status: 'booked',
        },
        { $set: { status, attendedAt: now } },
        { returnDocument: 'after' },
      ).lean();

      if (!updated) {
        throw new AppError(
          409,
          'BOOKING_NOT_BOOKED',
          'La reserva no permite esta acción en su estado actual',
        );
      }

      return toBookingView(updated);
    },
  };
}
