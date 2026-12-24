import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { logger } from '../../lib/logger.js';
import { ActivityModel } from '../../models/activity.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import type { PassService } from '../passes/passes.service.js';
import { releaseSeat, reserveSeat } from './capacity.js';
import { activateBooking } from './booking-core.js';
import { chargeActivity, type ChargeResult } from './credit-charge.js';
import { resolveActivityPricing } from './credit-cost.js';

/** A cancelled upcoming class the staff can review and reopen. */
export interface CancelledSessionItem {
  id: string;
  activityName: string;
  startAt: Date;
  endAt: Date;
  cancelledAt: Date | null;
  /** Members whose booking the cancellation cascade removed. */
  restorableBookings: number;
}

export interface RestoreFailure {
  bookingId: string;
  userId: string;
  /** Domain code explaining why this member could not be put back. */
  code: string;
}

export interface RestoreResult {
  sessionId: string;
  restored: number;
  failed: RestoreFailure[];
}

/**
 * Upcoming sessions currently cancelled, with how many member bookings the
 * cascade removed. Past sessions are history and are never offered.
 */
export async function listCancelledUpcomingSessions(
  tenantId: string,
  now: Date,
): Promise<CancelledSessionItem[]> {
  const tenant = new Types.ObjectId(tenantId);
  const sessions = await ScheduledSessionModel.find({
    tenantId: tenant,
    status: 'cancelled',
    startAt: { $gt: now },
  })
    .sort({ startAt: 1 })
    .limit(200)
    .select('_id activityId startAt endAt cancelledAt')
    .lean();

  if (sessions.length === 0) return [];

  const sessionIds = sessions.map((session) => session._id);
  const [counts, activities] = await Promise.all([
    BookingModel.aggregate<{ _id: Types.ObjectId; n: number }>([
      {
        $match: {
          tenantId: tenant,
          sessionId: { $in: sessionIds },
          status: 'cancelled',
          cancelledBy: 'session_cancelled',
        },
      },
      { $group: { _id: '$sessionId', n: { $sum: 1 } } },
    ]),
    ActivityModel.find({
      tenantId: tenant,
      _id: { $in: sessions.map((session) => session.activityId) },
    })
      .select('name')
      .lean(),
  ]);

  const countBySession = new Map(counts.map((row) => [String(row._id), row.n]));
  const nameByActivity = new Map(
    activities.map((activity) => [String(activity._id), activity.name]),
  );

  return sessions.map((session) => ({
    id: String(session._id),
    activityName: nameByActivity.get(String(session.activityId)) ?? '',
    startAt: session.startAt,
    endAt: session.endAt,
    cancelledAt: session.cancelledAt ?? null,
    restorableBookings: countBySession.get(String(session._id)) ?? 0,
  }));
}

/**
 * Reopen a cancelled upcoming class and put back every member the cascade
 * removed. Each member is charged again through the normal credit path and
 * takes a seat through the normal pool path, so capacity and credits stay
 * consistent. A member who cannot pay or does not fit is reported and left
 * cancelled; nothing is refunded twice. Members are not notified.
 */
export async function restoreCancelledSession(input: {
  tenantId: string;
  sessionId: string;
  passService: PassService;
  now: Date;
}): Promise<RestoreResult> {
  const { tenantId, sessionId, passService, now } = input;
  const tenant = new Types.ObjectId(tenantId);
  const sid = new Types.ObjectId(sessionId);

  const session = await ScheduledSessionModel.findOne({ _id: sid, tenantId: tenant })
    .select('status startAt activityId')
    .lean();
  if (!session) throw new AppError(404, 'SESSION_NOT_FOUND', 'Sesión no encontrada');
  if (session.status !== 'cancelled') {
    throw new AppError(409, 'SESSION_NOT_CANCELLED', 'La sesión no está cancelada');
  }
  if (session.startAt <= now) {
    throw new AppError(409, 'SESSION_STARTED', 'La sesión ya comenzó o terminó');
  }

  // Reopen first: reserveSeat only claims seats on a scheduled session.
  const reopened = await ScheduledSessionModel.updateOne(
    { _id: sid, tenantId: tenant, status: 'cancelled' },
    {
      $set: { status: 'scheduled', bookedCount: 0 },
      $unset: { cancelledAt: 1, cancellationReason: 1 },
    },
  );
  if (reopened.matchedCount === 0) {
    throw new AppError(409, 'SESSION_NOT_CANCELLED', 'La sesión no está cancelada');
  }

  const pricing = await resolveActivityPricing(tenant, session.activityId);
  const bookings = await BookingModel.find({
    tenantId: tenant,
    sessionId: sid,
    status: 'cancelled',
    cancelledBy: 'session_cancelled',
  })
    .select('_id userId')
    .lean();

  const failed: RestoreFailure[] = [];
  let restored = 0;

  for (const booking of bookings) {
    const bookingId = String(booking._id);
    const userId = booking.userId;
    const fail = (code: string) => failed.push({ bookingId, userId: String(userId), code });

    let charge: ChargeResult;
    try {
      charge = await chargeActivity({ passService, tenantId: tenant, userId, pricing, now });
    } catch (error) {
      fail(error instanceof AppError ? error.code : 'RESTORE_FAILED');
      continue;
    }

    const giveBack = () =>
      passService
        .refundCredit(String(tenant), charge.credit.passId, userId, charge.cost)
        .catch((refundError: unknown) =>
          logger.error(
            { err: refundError, bookingId, userId: String(userId) },
            'Failed to return a credit after a restore could not seat the member',
          ),
        );

    let reserved;
    try {
      reserved = await reserveSeat({ tenantId: tenant, sessionId: sid, now });
    } catch {
      await giveBack();
      fail('RESTORE_FAILED');
      continue;
    }
    if (!reserved) {
      await giveBack();
      fail('SESSION_FULL');
      continue;
    }

    try {
      await activateBooking({
        tenantId: tenant,
        sessionId: sid,
        userId,
        passId: charge.credit.passId,
        creditsUsed: charge.cost,
        bookedAt: now,
      });
      restored += 1;
    } catch {
      await Promise.allSettled([releaseSeat({ tenantId: tenant, sessionId: sid }), giveBack()]);
      fail('RESTORE_FAILED');
    }
  }

  return { sessionId, restored, failed };
}
