import { env } from '../../config/env.js';
import { logger, type Logger } from '../../lib/logger.js';
import { ActivityModel } from '../../models/activity.js';
import { BookingModel } from '../../models/booking.js';
import { ReminderLogModel } from '../../models/reminder-log.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import type { CreateNotificationInput } from '../notifications/notifications.schemas.js';
import { createSettingsService, type SettingsService } from '../settings/settings.service.js';

/** Widest lead a tenant may configure (24 hours); the scan window is bounded by it. */
export const MAX_REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;

/** How often the worker scans for classes entering the window. */
export const REMINDER_INTERVAL_MS = 5 * 60 * 1000;

const MONGO_DUPLICATE_KEY = 11000;

export interface ClassReminderDeps {
  /** Writes the in-app notifications; the push fan-out happens inside. */
  notify: (inputs: readonly CreateNotificationInput[]) => Promise<void>;
  now?: () => Date;
  /** Per-gym lead time source. Defaults to the tenant settings. */
  settingsService?: SettingsService;
}

function formatClock(startAt: Date, timezone: string): string {
  return new Intl.DateTimeFormat('es-AR', { timeStyle: 'short', timeZone: timezone }).format(
    startAt,
  );
}

/**
 * One reminder pass. A booking is reminded at most once: the `ReminderLog`
 * unique key decides who wins when two passes overlap.
 * Returns the number of reminders created.
 */
export async function sendClassReminders(deps: ClassReminderDeps): Promise<number> {
  const now = deps.now?.() ?? new Date();
  const settingsService = deps.settingsService ?? createSettingsService();
  const sessions = await ScheduledSessionModel.find({
    status: 'scheduled',
    startAt: { $gt: now, $lte: new Date(now.getTime() + MAX_REMINDER_LEAD_MS) },
  }).lean();
  if (sessions.length === 0) return 0;

  // Each gym decides its own lead; resolve it once per tenant in this pass.
  const leadByTenant = new Map<string, number>();
  const leadFor = async (tenantId: string): Promise<number> => {
    let lead = leadByTenant.get(tenantId);
    if (lead === undefined) {
      lead = (await settingsService.getSettings(tenantId)).reminderLeadMinutes * 60 * 1000;
      leadByTenant.set(tenantId, lead);
    }
    return lead;
  };

  const activities = await ActivityModel.find({
    _id: { $in: [...new Set(sessions.map((session) => String(session.activityId)))] },
  })
    .select('name')
    .lean();
  const activityNames = new Map(
    activities.map((activity) => [String(activity._id), activity.name]),
  );

  const inputs: CreateNotificationInput[] = [];
  for (const session of sessions) {
    const lead = await leadFor(String(session.tenantId));
    if (session.startAt.getTime() > now.getTime() + lead) continue;

    const bookings = await BookingModel.find({ sessionId: session._id, status: 'booked' }).lean();
    for (const booking of bookings) {
      try {
        // Claim first: the unique key makes a second pass skip this booking.
        await ReminderLogModel.create({ tenantId: booking.tenantId, bookingId: booking._id });
      } catch (error) {
        if ((error as { code?: number }).code === MONGO_DUPLICATE_KEY) continue;
        throw error;
      }

      const activityName = activityNames.get(String(session.activityId)) ?? 'Tu clase';
      inputs.push({
        tenantId: String(booking.tenantId),
        userId: String(booking.userId),
        type: 'session_reminder',
        title: 'Tu clase empieza pronto',
        body: `${activityName} a las ${formatClock(session.startAt, session.timezone)}`,
        data: { sessionId: String(session._id) },
      });
    }
  }

  if (inputs.length > 0) await deps.notify(inputs);
  return inputs.length;
}

export interface ClassReminderWorker {
  readonly enabled: boolean;
  start(): void;
  stop(): void;
}

export interface ClassReminderWorkerOptions extends ClassReminderDeps {
  enabled?: boolean;
  intervalMs?: number;
  logger?: Logger;
}

/** Interval worker; disabled under tests unless explicitly enabled. */
export function createClassReminderWorker(
  options: ClassReminderWorkerOptions,
): ClassReminderWorker {
  const enabled = options.enabled ?? env.NODE_ENV !== 'test';
  const log = options.logger ?? logger;
  let timer: NodeJS.Timeout | undefined;

  return {
    enabled,
    start() {
      if (!enabled || timer) return;
      timer = setInterval(() => {
        sendClassReminders(options).catch((error: unknown) =>
          log.warn({ err: error }, 'Class reminder pass failed'),
        );
      }, options.intervalMs ?? REMINDER_INTERVAL_MS);
      timer.unref();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = undefined;
    },
  };
}
