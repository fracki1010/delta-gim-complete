import { Types } from 'mongoose';

import { ActivityModel } from '../../models/activity.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import type { NotificationPort, PromotionNotification } from '../bookings/ports.js';
import type { NotificationService } from './notifications.service.js';

function formatStart(startAt: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(startAt);
  } catch {
    return new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeStyle: 'short' }).format(
      startAt,
    );
  }
}

/**
 * Real `NotificationPort` adapter for waitlist promotions.
 *
 * The promotion flow already treats this port as best-effort, so a lookup or
 * insert failure is logged there and never rolls the promoted booking back.
 * The notification carries the activity, session, and start instant so the
 * inbox can render a useful message without extra reads.
 */
export function createNotificationPort(service: NotificationService): NotificationPort {
  return {
    async waitlistPromoted(payload: PromotionNotification) {
      const tenantId = new Types.ObjectId(payload.tenantId);
      const session = await ScheduledSessionModel.findOne({
        _id: new Types.ObjectId(payload.sessionId),
        tenantId,
      })
        .select('activityId startAt timezone')
        .lean();

      const activity = session
        ? await ActivityModel.findOne({ _id: session.activityId, tenantId }).select('name').lean()
        : null;

      const activityName = activity?.name ?? 'tu clase';
      const startLabel = session ? formatStart(session.startAt, session.timezone) : null;

      await service.create({
        tenantId: payload.tenantId,
        userId: payload.userId,
        type: 'waitlist_promoted',
        title: '¡Se liberó un cupo!',
        body: startLabel
          ? `Se liberó un cupo para ${activityName}. Te promovimos y tu lugar quedó reservado para el ${startLabel}.`
          : 'Se liberó un cupo y te promovimos. Revisa tus reservas para confirmar el horario.',
        data: {
          ...(activity ? { activityId: String(activity._id), activityName: activity.name } : {}),
          sessionId: payload.sessionId,
          ...(session ? { startAt: session.startAt.toISOString() } : {}),
          bookingId: payload.bookingId,
        },
      });
    },
  };
}
