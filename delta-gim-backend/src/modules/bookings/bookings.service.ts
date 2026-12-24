import { Types } from 'mongoose';

import type { Role } from '../../auth/roles.js';
import { AppError } from '../../errors/app-error.js';
import { logger } from '../../lib/logger.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { UserModel } from '../../models/user.js';
import { attendanceClosesAt, attendanceOpensAt } from './attendance-window.js';
import { assertBookingOpen, isLateCancel, assertWithinBookingWindow } from './booking-cutoff.js';
import { assertDailyLimit, localDayBounds } from './daily-limit.js';
import { releaseBookingSeat, releaseSeat, reserveSeat } from './capacity.js';
import { activateBooking } from './booking-core.js';
import { chargeActivity } from './credit-charge.js';
import { resolveActivityPricing } from './credit-cost.js';
import { refundBookingCredit } from './credit.js';
import {
  listCancelledUpcomingSessions,
  restoreCancelledSession,
  type CancelledSessionItem,
  type RestoreResult,
} from './session-restore.js';
import {
  toBookingView,
  type BookingView,
  type BookingsPage,
  type ListMyBookingsQuery,
} from './bookings.schemas.js';
import { noopNotificationPort, type NotificationPort } from './ports.js';
import { createPassService, type PassService } from '../passes/passes.service.js';
import { createSettingsService, type SettingsService } from '../settings/settings.service.js';
import { resolveRosterMembers } from '../users/member-lookup.js';
import { promoteNextWaiter } from '../waitlist/promotion.js';
import type { SessionLike } from '../sessions/sessions.schemas.js';

export interface BookingServiceDeps {
  notificationPort?: NotificationPort;
  passService?: PassService;
  /** Resolves the tenant's check-in grace minutes for the attendance window. */
  settingsService?: SettingsService;
}

export interface BookingService {
  book(tenantId: string, actorId: string, sessionId: string): Promise<BookingView>;
  bookOnBehalf(tenantId: string, targetUserId: string, sessionId: string): Promise<BookingView>;
  cancel(
    tenantId: string,
    actorId: string,
    roles: readonly Role[],
    bookingId: string,
  ): Promise<void>;
  /**
   * Remove one member from a session roster. Idempotent: an already cancelled
   * booking returns without repeating the refund or the notification.
   */
  removeFromSession(
    tenantId: string,
    actorId: string,
    roles: readonly Role[],
    sessionId: string,
    bookingId: string,
  ): Promise<void>;
  listMine(tenantId: string, actorId: string, query: ListMyBookingsQuery): Promise<BookingsPage>;
  listForSession(
    tenantId: string,
    actorId: string,
    roles: readonly Role[],
    sessionId: string,
  ): Promise<BookingView[]>;
  markAttendance(
    tenantId: string,
    actorId: string,
    roles: readonly Role[],
    sessionId: string,
    bookingId: string,
    status: 'attended' | 'no_show',
  ): Promise<BookingView>;
  /** Upcoming cancelled classes that staff can reopen. Admin only (route gate). */
  listCancelledSessions(tenantId: string): Promise<CancelledSessionItem[]>;
  /** Reopen a cancelled class and put back its members. Admin only (route gate). */
  restoreSession(tenantId: string, sessionId: string): Promise<RestoreResult>;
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

/**
 * Coaches only see and check in their own sessions; reception and admin keep
 * the tenant-wide desk view. The RBAC middleware already rejected members, so
 * this guard only narrows the coach role.
 */
function assertSessionScope(session: SessionLike, actorId: string, roles: readonly Role[]): void {
  if (roles.some((role) => STAFF_ROLES.has(role))) return;
  if (!roles.includes('coach')) return;

  if (session.coachId && String(session.coachId) === actorId) return;

  throw new AppError(403, 'FORBIDDEN', 'Solo puedes gestionar tus propias sesiones');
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
 * A pass credit is consumed before capacity is reserved, then the seat is
 * claimed before the booking row is written. Every downstream failure releases
 * both the seat and the credit, so the only possible leak is an under-capacity
 * counter — never an oversold session or a silently spent credit. Self-booking
 * derives the member from the verified token; staff on-behalf booking resolves
 * the target through a tenant-scoped lookup and always books that member, never
 * the acting staff user.
 */
export function createBookingService(deps: BookingServiceDeps = {}): BookingService {
  const notificationPort = deps.notificationPort ?? noopNotificationPort;
  const passService = deps.passService ?? createPassService();
  const settingsService = deps.settingsService ?? createSettingsService();

  /**
   * Give back a credit that was consumed before a booking row existed. Failures
   * are logged instead of masking the original booking error; a real outage
   * still surfaces through the pass service on the next attempt. The boolean
   * return distinguishes a real refund from a pass update the ledger rejected.
   */
  async function refundOrphanCredit(
    passId: Types.ObjectId,
    userId: Types.ObjectId,
    tenantId: Types.ObjectId,
    credits: number,
  ): Promise<boolean> {
    try {
      const refunded = await passService.refundCredit(String(tenantId), passId, userId, credits);
      if (!refunded) {
        logger.error(
          { passId: String(passId), userId: String(userId), credits },
          'Pass rejected the unconsumed booking credit refund; nothing was credited',
        );
      }
      return refunded;
    } catch (error) {
      logger.error(
        { err: error, passId: String(passId), userId: String(userId) },
        'Failed to refund an unconsumed booking credit',
      );
      return false;
    }
  }

  /**
   * Book a seat for one concrete member inside a tenant.
   *
   * Self-booking and staff on-behalf booking share this pipeline so both enforce
   * the same invariants: one row per `(sessionId, userId)`, the activity's
   * resolved credit cost per seat, and a full compensation of every partially
   * applied step.
   */
  /**
   * Member self-booking only: counts the actor's held seats on the session's
   * gym-local day, excluding this session so re-booking reports ALREADY_BOOKED.
   */
  async function enforceDailyLimit(
    tenantId: string,
    userId: string,
    sessionId: string,
  ): Promise<void> {
    const { memberDailyBookingLimit, timezone } = await settingsService.getSettings(tenantId);
    if (memberDailyBookingLimit === null) return;

    const tenant = new Types.ObjectId(tenantId);
    const sessionObjectId = new Types.ObjectId(sessionId);
    const session = await ScheduledSessionModel.findOne({
      _id: sessionObjectId,
      tenantId: tenant,
    })
      .select('startAt')
      .lean();
    // A missing session is reported by the booking pipeline itself.
    if (!session) return;

    const { start, endExclusive } = localDayBounds(session.startAt, timezone);
    const sameDay = await ScheduledSessionModel.find({
      tenantId: tenant,
      startAt: { $gte: start, $lt: endExclusive },
      _id: { $ne: sessionObjectId },
    })
      .select('_id')
      .lean();
    const held = await BookingModel.countDocuments({
      tenantId: tenant,
      userId: new Types.ObjectId(userId),
      status: { $in: ['booked', 'attended'] },
      sessionId: { $in: sameDay.map((row) => row._id) },
    });
    assertDailyLimit(held, memberDailyBookingLimit);
  }

  async function bookForUser(
    tenantId: string,
    userId: string,
    sessionId: string,
  ): Promise<BookingView> {
    const tenant = new Types.ObjectId(tenantId);
    const user = new Types.ObjectId(userId);
    const sessionObjectId = new Types.ObjectId(sessionId);
    const now = new Date();

    const session = await loadSession(tenant, sessionObjectId);
    if (session.status !== 'scheduled') {
      throw new AppError(409, 'SESSION_CANCELLED', 'La sesión está cancelada');
    }
    const { bookingCutoffMinutes, bookingWindowDays } = await settingsService.getSettings(tenantId);
    assertBookingOpen(session, bookingCutoffMinutes, now);
    assertWithinBookingWindow(session, bookingWindowDays, now);

    // The activity decides the credit family; the tenant supplies fallbacks.
    const pricing = await resolveActivityPricing(tenant, session.activityId);

    const existing = await BookingModel.findOne({
      tenantId: tenant,
      sessionId: sessionObjectId,
      userId: user,
    }).lean();

    if (existing && existing.status !== 'cancelled') {
      throw new AppError(409, 'ALREADY_BOOKED', 'Ya tienes una reserva para esta sesión');
    }

    // A seat always costs credits. Take them before claiming a seat; if the
    // seat or the booking row cannot be secured, the orphan credits are
    // released below. The reverse order could seat a member without charging.
    const charge = await chargeActivity({
      passService,
      tenantId: tenant,
      userId: user,
      pricing,
      now,
    });

    // A throw from the reservation path (not just a `null` full-pool result)
    // must return the already-spent credit: the seat was never secured, so the
    // member cannot be charged for it.
    let reserved;
    try {
      reserved = await reserveSeat({ tenantId: tenant, sessionId: sessionObjectId, now });
    } catch (error) {
      await refundOrphanCredit(charge.credit.passId, user, tenant, charge.cost);
      throw error;
    }

    if (!reserved) {
      await refundOrphanCredit(charge.credit.passId, user, tenant, charge.cost);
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
        passId: charge.credit.passId,
        // Persisting the amount here is what lets a later refund return exactly
        // what this booking took, even if pricing changes in between.
        creditsUsed: charge.cost,
        bookedAt: now,
      });
    } catch (error) {
      // The seat release and the credit refund are independent compensations:
      // one failing must never skip the other.
      await Promise.allSettled([
        releaseSeat({ tenantId: tenant, sessionId: sessionObjectId }),
        refundOrphanCredit(charge.credit.passId, user, tenant, charge.cost),
      ]);
      if (isDuplicateKeyError(error)) {
        throw new AppError(409, 'ALREADY_BOOKED', 'Ya tienes una reserva para esta sesión');
      }
      throw error;
    }

    // The session may have been cancelled between the preload and the insert.
    // Cancel the in-flight row, release the seat, and fail the request. The
    // marker-based refund is safe even if the cascade already cancelled it.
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
      // The calendar cascade may already have released this seat and refunded
      // this credit. Both helpers are identity-guarded, so whichever path wins
      // performs each compensation exactly once.
      await Promise.allSettled([
        releaseBookingSeat({
          tenantId: tenant,
          sessionId: sessionObjectId,
          bookingId: booking._id,
        }),
        refundBookingCredit({
          tenantId: tenant,
          bookingId: booking._id,
          expectedPassId: charge.credit.passId,
          expectedBookedAt: booking.bookedAt,
          passService,
        }),
      ]);
      throw new AppError(409, 'SESSION_CANCELLED', 'La sesión fue cancelada');
    }

    return toBookingView(booking);
  }

  return {
    async book(tenantId, actorId, sessionId) {
      await enforceDailyLimit(tenantId, actorId, sessionId);
      return bookForUser(tenantId, actorId, sessionId);
    },

    async bookOnBehalf(tenantId, targetUserId, sessionId) {
      const tenant = new Types.ObjectId(tenantId);
      const target = new Types.ObjectId(targetUserId);

      // A foreign-tenant target is indistinguishable from an unknown id, so
      // staff can never book (or probe) another tenant's members.
      const exists = await UserModel.exists({ _id: target, tenantId: tenant });
      if (!exists) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      return bookForUser(tenantId, targetUserId, sessionId);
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
      // A member cancelling after the cutoff frees the seat but forfeits the credit.
      const forfeitCredit =
        !staff &&
        isLateCancel(
          session,
          (await settingsService.getSettings(tenantId)).memberCancelCutoffMinutes,
          now,
        );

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

      // Seat release and credit refund are independent compensations: a pool
      // write failure must never swallow the refund, and vice versa. The
      // booking-scoped identities keep both side effects at exactly once even
      // when the session cancellation cascade races this request. The snapshot
      // pass id and activation instant stop a cancel→rebook race from refunding
      // the replacement booking.
      await Promise.allSettled([
        releaseBookingSeat({
          tenantId: tenant,
          sessionId: booking.sessionId,
          bookingId: cancelled._id,
        }),
        booking.passId && !forfeitCredit
          ? refundBookingCredit({
              tenantId: tenant,
              bookingId: cancelled._id,
              expectedPassId: booking.passId,
              expectedBookedAt: booking.bookedAt,
              passService,
              now,
            })
          : Promise.resolve(false),
      ]);

      if (session.status === 'scheduled') {
        await promoteNextWaiter({
          tenantId: tenant,
          sessionId: booking.sessionId,
          passService,
          now,
          notification: notificationPort,
        });
      }
    },

    async removeFromSession(tenantId, actorId, roles, sessionId, bookingId) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionObjectId = new Types.ObjectId(sessionId);
      const bookingObjectId = new Types.ObjectId(bookingId);

      // The session resolves first so a foreign or unknown id stays a 404 and
      // a coach can only act on their own roster.
      const session = await loadSession(tenant, sessionObjectId);
      assertSessionScope(session, actorId, roles);

      const booking = await BookingModel.findOne({
        _id: bookingObjectId,
        tenantId: tenant,
        sessionId: sessionObjectId,
      }).lean();

      if (!booking) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Reserva no encontrada');
      }

      // Repeating a successful removal is a no-op, not a conflict, so the desk
      // can retry safely without refunding twice or duplicating the message.
      if (booking.status === 'cancelled') return;

      if (booking.status !== 'booked') {
        throw new AppError(
          409,
          'BOOKING_NOT_BOOKED',
          'La reserva no se puede cancelar en su estado actual',
        );
      }

      const now = new Date();
      const cancelled = await BookingModel.findOneAndUpdate(
        {
          _id: bookingObjectId,
          tenantId: tenant,
          sessionId: sessionObjectId,
          status: 'booked',
        },
        { $set: { status: 'cancelled', cancelledAt: now, cancelledBy: 'staff' } },
        { returnDocument: 'after' },
      ).lean();

      // A concurrent removal won the atomic transition; it owns the cascade.
      if (!cancelled) return;

      // Seat release and credit refund are independent compensations. The
      // booking-scoped identities keep each side effect at exactly once even if
      // the session cancellation cascade races this request.
      await Promise.allSettled([
        releaseBookingSeat({
          tenantId: tenant,
          sessionId: sessionObjectId,
          bookingId: cancelled._id,
        }),
        booking.passId
          ? refundBookingCredit({
              tenantId: tenant,
              bookingId: cancelled._id,
              expectedPassId: booking.passId,
              expectedBookedAt: booking.bookedAt,
              passService,
              now,
            })
          : Promise.resolve(false),
      ]);

      if (session.status === 'scheduled') {
        await promoteNextWaiter({
          tenantId: tenant,
          sessionId: sessionObjectId,
          passService,
          now,
          notification: notificationPort,
        });
      }

      // Rows written before per-class pricing lack `creditsUsed`; those always
      // consumed one credit. Capacity-only rows returned nothing.
      const credits = booking.passId ? (booking.creditsUsed ?? 1) : 0;
      try {
        await notificationPort.memberRemoved({
          tenantId,
          sessionId,
          userId: String(booking.userId),
          bookingId: String(cancelled._id),
          credits,
        });
      } catch (error) {
        logger.error(
          { err: error, bookingId: String(cancelled._id) },
          'Member removal notification failed',
        );
      }
    },

    async listCancelledSessions(tenantId) {
      return listCancelledUpcomingSessions(tenantId, new Date());
    },

    async restoreSession(tenantId, sessionId) {
      return restoreCancelledSession({ tenantId, sessionId, passService, now: new Date() });
    },

    async listMine(tenantId, actorId, query) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(actorId);
      const filter: Record<string, unknown> = {
        tenantId: tenant,
        userId: user,
      };

      if (query.status) filter.status = query.status;
      if (query.from || query.to) {
        filter.bookedAt = {
          ...(query.from ? { $gte: query.from } : {}),
          ...(query.to ? { $lte: query.to } : {}),
        };
      }

      if (query.before) {
        // The cursor is one of the member's own rows, so it can never leak or
        // be used to probe another member's history.
        const cursor = await BookingModel.findOne({
          _id: new Types.ObjectId(query.before),
          tenantId: tenant,
          userId: user,
        }).lean();

        if (!cursor) {
          throw new AppError(400, 'INVALID_CURSOR', 'Cursor no válido');
        }

        filter.$or = [
          { bookedAt: { $lt: cursor.bookedAt } },
          { bookedAt: cursor.bookedAt, _id: { $lt: cursor._id } },
        ];
      }

      // Fetch one extra row to know whether another page exists without a
      // second count query.
      const rows = await BookingModel.find(filter)
        .sort({ bookedAt: -1, _id: -1 })
        .limit(query.limit + 1)
        .lean();

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;

      return {
        bookings: page.map((booking) => toBookingView(booking)),
        nextCursor: hasMore ? String(page[page.length - 1]?._id) : null,
      } satisfies BookingsPage;
    },

    async listForSession(tenantId, actorId, roles, sessionId) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionObjectId = new Types.ObjectId(sessionId);
      const session = await loadSession(tenant, sessionObjectId);
      assertSessionScope(session, actorId, roles);

      // Cancelled rows are history; the roster shows seats that were held.
      const bookings = await BookingModel.find({
        tenantId: tenant,
        sessionId: sessionObjectId,
        status: { $in: [...BOOKABLE_STATUSES] },
      })
        .sort({ createdAt: 1, _id: 1 })
        .lean();

      // Resolve identities after sorting so enrichment cannot reorder the roster.
      const members = await resolveRosterMembers(
        tenant,
        bookings.map((booking) => booking.userId),
      );

      return bookings.map((booking) => {
        const resolved = members.get(String(booking.userId));
        return toBookingView(booking, resolved?.member ?? null, resolved?.medicalAlert ?? false);
      });
    },

    async markAttendance(tenantId, actorId, roles, sessionId, bookingId, status) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionObjectId = new Types.ObjectId(sessionId);
      const bookingObjectId = new Types.ObjectId(bookingId);

      const session = await loadSession(tenant, sessionObjectId);
      assertSessionScope(session, actorId, roles);
      const now = new Date();

      // Check-in opens exactly at the start and stays open through the end plus
      // the tenant's configured grace. Both bounds are inclusive.
      const opensAt = attendanceOpensAt(session.startAt);
      if (now.getTime() < opensAt.getTime()) {
        throw new AppError(409, 'SESSION_NOT_STARTED', 'La clase todavía no empezó.');
      }

      const { checkInGraceMinutes } = await settingsService.getSettings(tenantId);
      const closesAt = attendanceClosesAt(session.endAt, checkInGraceMinutes);
      if (now.getTime() > closesAt.getTime()) {
        throw new AppError(409, 'CHECK_IN_CLOSED', 'El check-in ya cerró.');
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
