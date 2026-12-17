import { Types } from 'mongoose';

import type { Role } from '../../auth/roles.js';
import { AppError } from '../../errors/app-error.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { WaitlistEntryModel } from '../../models/waitlist-entry.js';
import { assertBookingOpen, assertWithinBookingWindow } from '../bookings/booking-cutoff.js';
import { createSettingsService, type SettingsService } from '../settings/settings.service.js';
import type { SessionLike } from '../sessions/sessions.schemas.js';
import { ensurePool } from '../sessions/session-pool.js';
import { resolveMembers } from '../users/member-lookup.js';
import { toWaitlistEntryView, type WaitlistEntryView } from './waitlist.schemas.js';

export interface WaitlistService {
  join(
    tenantId: string,
    actorId: string,
    sessionId: string,
  ): Promise<{ waitlistEntry: WaitlistEntryView; position: number }>;
  leave(tenantId: string, actorId: string, roles: readonly Role[], entryId: string): Promise<void>;
  listMine(tenantId: string, actorId: string): Promise<WaitlistEntryView[]>;
  listForSession(tenantId: string, sessionId: string): Promise<WaitlistEntryView[]>;
}

const STAFF_ROLES: ReadonlySet<Role> = new Set(['reception', 'admin', 'super_admin']);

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
 * Derive a joining member's FIFO position.
 *
 * `_id` breaks ties when two entries share a `joinedAt` timestamp. The count
 * includes the new row itself, so position 1 means next in line.
 */
async function positionOf(
  tenantId: Types.ObjectId,
  sessionId: Types.ObjectId,
  joinedAt: Date,
  entryId: Types.ObjectId,
): Promise<number> {
  const count = await WaitlistEntryModel.countDocuments({
    tenantId,
    sessionId,
    status: 'waiting',
    $or: [{ joinedAt: { $lt: joinedAt } }, { joinedAt, _id: { $lte: entryId } }],
  });

  return Math.max(count, 1);
}

/**
 * Tenant-scoped FIFO waitlist.
 *
 * Joining is only possible for a full, not-started session and never changes
 * `bookedCount`. Leaving frees the queue slot without promoting anyone;
 * promotion only runs through the cancellation path.
 */
export interface WaitlistServiceDeps {
  settingsService?: SettingsService;
}

export function createWaitlistService(deps: WaitlistServiceDeps = {}): WaitlistService {
  const settingsService = deps.settingsService ?? createSettingsService();
  return {
    async join(tenantId, actorId, sessionId) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(actorId);
      const sessionObjectId = new Types.ObjectId(sessionId);
      const now = new Date();

      const session = await loadSession(tenant, sessionObjectId);

      if (session.status !== 'scheduled') {
        throw new AppError(409, 'SESSION_CANCELLED', 'La sesión está cancelada');
      }
      const { bookingCutoffMinutes, bookingWindowDays } =
        await settingsService.getSettings(tenantId);
      assertBookingOpen(session, bookingCutoffMinutes, now);
      assertWithinBookingWindow(session, bookingWindowDays, now);

      const activeBooking = await BookingModel.exists({
        tenantId: tenant,
        sessionId: sessionObjectId,
        userId: user,
        status: { $ne: 'cancelled' },
      });
      if (activeBooking) {
        throw new AppError(409, 'ALREADY_BOOKED', 'Ya tienes una reserva para esta sesión');
      }

      const existing = await WaitlistEntryModel.exists({
        tenantId: tenant,
        sessionId: sessionObjectId,
        userId: user,
        status: 'waiting',
      });
      if (existing) {
        throw new AppError(409, 'ALREADY_WAITLISTED', 'Ya estás en la lista de espera');
      }

      // "Sold out" is a property of the shared slot pool, not the nominal cap:
      // a session can show free seats while its sibling class filled the pool.
      const pool = await ensurePool(tenant, session.startAt, session.endAt);
      const remaining = pool
        ? pool.capacity - pool.bookedCount
        : session.capacity - session.bookedCount;

      if (remaining > 0) {
        throw new AppError(409, 'SESSION_AVAILABLE', 'La sesión aún tiene lugares disponibles');
      }

      let entry;
      try {
        entry = await WaitlistEntryModel.create({
          tenantId: tenant,
          sessionId: sessionObjectId,
          userId: user,
          status: 'waiting',
          joinedAt: now,
        });
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          throw new AppError(409, 'ALREADY_WAITLISTED', 'Ya estás en la lista de espera');
        }
        throw error;
      }

      const position = await positionOf(tenant, sessionObjectId, entry.joinedAt, entry._id);

      return { waitlistEntry: toWaitlistEntryView(entry, position), position };
    },

    async leave(tenantId, actorId, roles, entryId) {
      const tenant = new Types.ObjectId(tenantId);
      const entry = await WaitlistEntryModel.findOne({
        _id: new Types.ObjectId(entryId),
        tenantId: tenant,
      }).lean();

      if (!entry) {
        throw new AppError(
          404,
          'WAITLIST_ENTRY_NOT_FOUND',
          'Entrada de lista de espera no encontrada',
        );
      }

      if (!isStaff(roles) && String(entry.userId) !== actorId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Solo puedes salir de tu propia entrada de lista de espera',
        );
      }

      const now = new Date();
      // Already left/promoted entries are treated as a no-op; leaving never
      // promotes anyone.
      await WaitlistEntryModel.updateOne(
        { _id: entry._id, tenantId: tenant, status: 'waiting' },
        { $set: { status: 'cancelled', cancelledAt: now } },
      );
    },

    async listMine(tenantId, actorId) {
      const entries = await WaitlistEntryModel.find({
        tenantId: new Types.ObjectId(tenantId),
        userId: new Types.ObjectId(actorId),
      })
        .sort({ createdAt: -1, _id: -1 })
        .lean();

      return entries.map((entry) => toWaitlistEntryView(entry));
    },

    async listForSession(tenantId, sessionId) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionObjectId = new Types.ObjectId(sessionId);
      await loadSession(tenant, sessionObjectId);

      const entries = await WaitlistEntryModel.find({
        tenantId: tenant,
        sessionId: sessionObjectId,
        status: 'waiting',
      })
        .sort({ joinedAt: 1, _id: 1 })
        .lean();

      // Resolve identities after sorting so FIFO positions stay untouched.
      const members = await resolveMembers(
        tenant,
        entries.map((entry) => entry.userId),
      );

      return entries.map((entry, index) =>
        toWaitlistEntryView(entry, index + 1, members.get(String(entry.userId)) ?? null),
      );
    },
  };
}
