import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { logger } from '../../lib/logger.js';
import { ActivityModel } from '../../models/activity.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { SessionRuleModel } from '../../models/session-rule.js';
import { UserModel } from '../../models/user.js';
import { WaitlistEntryModel } from '../../models/waitlist-entry.js';
import { releaseBookingSeat } from '../bookings/capacity.js';
import { refundBookingCredit } from '../bookings/credit.js';
import type { NotificationPort } from '../bookings/ports.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import { createPassService, type PassService } from '../passes/passes.service.js';
import { resolveCoaches } from '../users/coach-lookup.js';
import { expandAgendaWindow, resolveTenantTimeZone, type AgendaWindow } from './agenda-window.js';
import { generateOccurrences } from './recurrence.js';
import { readWindowState, resolvePools, syncPools, windowKey } from './session-pool.js';
import {
  addUtcDays,
  dateOnlyToUtcDate,
  endOfNextUtcMonth,
  endOfUtcMonth,
  ensureInfiniteRules,
  materializeRuleOccurrences,
  maxDate,
  startOfUtcDay,
  toSessionRuleView,
  upsertSessionRule,
  utcDateToDateOnly,
  type SessionRuleRecord,
  type SessionRuleView,
} from './session-rules.js';
import {
  toSessionView,
  type CreateSessionBody,
  type DeleteRuleResult,
  type GenerateSessionsBody,
  type GenerationResult,
  type ListSessionsQuery,
  type SessionActivitySummary,
  type SessionLike,
  type SessionView,
  type SuspendSessionsBody,
  type SuspendSessionsResult,
  type UpdateSessionBody,
} from './sessions.schemas.js';

/** Longest agenda window accepted in one read. */
export const MAX_AGENDA_DAYS = 92;

/** Grouped count of `waiting` entries for a batch of sessions (one query, no N+1). */
async function countWaitingBySession(
  tenantId: Types.ObjectId,
  sessionIds: readonly Types.ObjectId[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (sessionIds.length === 0) return counts;

  const rows = await WaitlistEntryModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { tenantId, sessionId: { $in: sessionIds }, status: 'waiting' } },
    { $group: { _id: '$sessionId', count: { $sum: 1 } } },
  ]);

  for (const row of rows) {
    counts.set(String(row._id), row.count);
  }
  return counts;
}

/**
 * Resolve the activity identity of a batch of sessions inside one tenant.
 *
 * Active and inactive templates are both included: a deactivated activity must
 * keep naming its historical occurrences. One indexed `$in` query replaces the
 * per-session lookup, so a full agenda costs a single extra read.
 */
async function resolveActivitySummaries(
  tenantId: Types.ObjectId,
  activityIds: readonly Types.ObjectId[],
): Promise<Map<string, SessionActivitySummary>> {
  const summaries = new Map<string, SessionActivitySummary>();
  const unique = [...new Set(activityIds.map((id) => String(id)))];
  if (unique.length === 0) return summaries;

  const activities = await ActivityModel.find({
    _id: { $in: unique.map((id) => new Types.ObjectId(id)) },
    tenantId,
  })
    .select('name category color icon')
    .lean();

  for (const activity of activities) {
    summaries.set(String(activity._id), {
      id: String(activity._id),
      name: activity.name,
      category: activity.category,
      ...(activity.color !== undefined ? { color: activity.color } : {}),
      ...(activity.icon !== undefined ? { icon: activity.icon } : {}),
    });
  }
  return summaries;
}

/**
 * Resolve each session's availability from its shared slot pool.
 *
 * Sessions sharing an exact start/end draw from one pool, so both cards show
 * the same remaining seats; a single-session slot resolves to its own capacity
 * and stays identical to the per-session view. Missing pools are materialised
 * from their member sessions first, so pre-pool data keeps working.
 */
async function resolveAvailability(
  tenant: Types.ObjectId,
  sessions: readonly SessionLike[],
): Promise<Map<string, number>> {
  const availability = new Map<string, number>();
  if (sessions.length === 0) return availability;

  const pools = await resolvePools(
    tenant,
    sessions.map((session) => ({ startsAt: session.startAt, endsAt: session.endAt })),
  );

  for (const session of sessions) {
    const pool = pools.get(windowKey(session.startAt, session.endAt));
    availability.set(
      String(session._id),
      pool
        ? Math.max(pool.capacity - pool.bookedCount, 0)
        : Math.max(session.capacity - session.bookedCount, 0),
    );
  }

  return availability;
}

/**
 * Attach coach identity, waitlist depth, and shared availability to a batch of
 * sessions.
 *
 * All three lookups are batched, so a full week of agenda rows costs a handful
 * of queries instead of one per session. The tenant passed by the caller keeps
 * every lookup scoped to the verified token.
 */
async function enrichSessionViews(
  tenantId: string,
  sessions: readonly SessionLike[],
): Promise<SessionView[]> {
  if (sessions.length === 0) return [];

  const tenant = new Types.ObjectId(tenantId);
  const coachIds = sessions
    .map((session) => session.coachId)
    .filter((coachId): coachId is Types.ObjectId => coachId !== null && coachId !== undefined);

  const [coaches, activities, waitingCounts, availability] = await Promise.all([
    resolveCoaches(tenant, coachIds),
    resolveActivitySummaries(
      tenant,
      sessions.map((session) => session.activityId),
    ),
    countWaitingBySession(
      tenant,
      sessions.map((session) => session._id),
    ),
    resolveAvailability(tenant, sessions),
  ]);

  return sessions.map((session) =>
    toSessionView(session, {
      coach: session.coachId ? (coaches.get(String(session.coachId)) ?? null) : null,
      activity: activities.get(String(session.activityId)) ?? null,
      waitingCount: waitingCounts.get(String(session._id)) ?? 0,
      availableSpots: availability.get(String(session._id)),
    }),
  );
}

async function enrichSessionView(tenantId: string, session: SessionLike): Promise<SessionView> {
  const [view] = await enrichSessionViews(tenantId, [session]);
  if (!view) throw sessionNotFound();
  return view;
}

export interface SessionService {
  list(tenantId: string, query: ListSessionsQuery): Promise<SessionView[]>;
  get(tenantId: string, id: string): Promise<SessionView>;
  create(tenantId: string, input: CreateSessionBody): Promise<SessionView>;
  generate(tenantId: string, input: GenerateSessionsBody): Promise<GenerationResult>;
  update(tenantId: string, id: string, input: UpdateSessionBody): Promise<SessionView>;
  /** Cancel one occurrence; resolves `true` only for a real scheduled transition. */
  remove(tenantId: string, id: string, reason?: string): Promise<boolean>;
  /** Cancel every scheduled occurrence that matches a date range and filters. */
  suspend(tenantId: string, input: SuspendSessionsBody): Promise<SuspendSessionsResult>;
  /** Active recurrence rules of the tenant. */
  listRules(tenantId: string): Promise<SessionRuleView[]>;
  /** Stop future materialization of a rule without touching existing sessions. */
  deactivateRule(tenantId: string, id: string): Promise<void>;
  /** Cancel the rule's future occurrences and stop it. Idempotent. */
  deleteRule(tenantId: string, id: string): Promise<DeleteRuleResult>;
  /** Edit a recurrence template; applies to its occurrences that start after now. */
  updateRule(
    tenantId: string,
    id: string,
    input: { startTime?: string; coachId?: string | null; capacity?: number },
  ): Promise<SessionRuleView>;
}

function sessionNotFound(): AppError {
  return new AppError(404, 'SESSION_NOT_FOUND', 'Sesión no encontrada');
}

/** Moving a session that already holds seats would orphan them in its old pool. */
function sessionHasBookingsError(): AppError {
  return new AppError(
    409,
    'SESSION_HAS_BOOKINGS',
    'No se puede cambiar el horario de una sesión con reservas activas',
  );
}

/** The shared slot capacity may never fall below the seats already claimed. */
function poolCapacityFloorError(): AppError {
  return new AppError(
    409,
    'CAPACITY_BELOW_POOL_BOOKED',
    'La capacidad total de la franja horaria no puede ser menor que las reservas ya tomadas',
  );
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

/** Escape a literal string before embedding it in a Mongo `$regex`. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A session may only reference an active activity in the same tenant.
 * Missing, foreign, and inactive templates are distinct failures.
 */
async function loadActiveActivity(tenantId: Types.ObjectId, activityId: string) {
  const activity = await ActivityModel.findOne({
    _id: new Types.ObjectId(activityId),
    tenantId,
  }).lean();

  if (!activity) {
    throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Actividad no encontrada');
  }
  if (!activity.isActive) {
    throw new AppError(409, 'ACTIVITY_INACTIVE', 'La actividad está inactiva');
  }

  return activity;
}

/**
 * A coach must exist in the same tenant and hold the `coach` role.
 * Unknown and foreign-tenant ids are indistinguishable to avoid enumeration.
 */
async function assertCoach(
  tenantId: Types.ObjectId,
  coachId: string | null | undefined,
): Promise<void> {
  if (coachId === undefined || coachId === null) return;

  const coach = await UserModel.findOne({
    _id: new Types.ObjectId(coachId),
    tenantId,
    roles: 'coach',
  }).lean();

  if (!coach) {
    throw new AppError(404, 'COACH_NOT_FOUND', 'Coach no encontrado en este gimnasio');
  }
}

/** Spanish label for the credits returned on a session cancellation. */
function refundLabel(credits: number): string {
  return `${credits} ${credits === 1 ? 'crédito' : 'créditos'}`;
}

function formatSessionStart(startAt: Date, timezone: string): string {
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

/** Reject inverted ranges and windows wider than the agenda guard. */
function assertAgendaWindow(window: AgendaWindow): void {
  if (window.end.getTime() < window.start.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', '`to` debe ser igual o posterior a `from`');
  }
  if (window.days > MAX_AGENDA_DAYS) {
    throw new AppError(
      400,
      'RANGE_TOO_LARGE',
      `La ventana de la agenda no puede superar los ${MAX_AGENDA_DAYS} días`,
    );
  }
}

export interface SessionServiceDeps {
  /** Shared with the booking service so session cancellation can refund credits. */
  passService?: PassService;
  /** Optional in-app notifier used by the cancellation cascade. */
  notificationService?: NotificationService;
  /** Optional notifier for the members of regenerated (reactivated) occurrences. */
  notificationPort?: NotificationPort;
}

/**
 * Tenant-scoped session occurrences. Every query filters by the tenant derived
 * from the verified access token — never by a header or body field.
 */
export function createSessionService(deps: SessionServiceDeps = {}): SessionService {
  const passService = deps.passService ?? createPassService();
  const { notificationService, notificationPort } = deps;

  const service: SessionService = {
    async list(tenantId, query) {
      const tenant = new Types.ObjectId(tenantId);
      // Date-only bounds belong to the gym calendar, not to UTC: expand them
      // in the tenant zone so a 21:00 class stays on its own local day.
      const zone = query.timezone ?? (await resolveTenantTimeZone(tenant));
      const window = expandAgendaWindow(query.from, query.to, zone);
      assertAgendaWindow(window);

      // Lazy rolling materialization: any agenda read guarantees that the
      // current and next calendar month exist. It is best-effort — a broken
      // rule or a materialization failure must never fail the read itself.
      try {
        await ensureInfiniteRules(tenantId, maxDate(window.end, endOfNextUtcMonth(new Date())), {
          ...(notificationPort ? { notificationPort } : {}),
        });
      } catch (error) {
        logger.error(
          { err: error, tenantId },
          'Agenda materialization failed; serving the stored sessions',
        );
      }

      const filter: Record<string, unknown> = {
        tenantId: tenant,
        startAt: { $gte: window.start, $lte: window.end },
      };
      if (!query.includeCancelled) filter.status = 'scheduled';
      if (query.activityId) filter.activityId = new Types.ObjectId(query.activityId);
      if (query.coachId) filter.coachId = new Types.ObjectId(query.coachId);

      const sessions = await ScheduledSessionModel.find(filter).sort({ startAt: 1 }).lean();

      return enrichSessionViews(tenantId, sessions);
    },

    async get(tenantId, id) {
      const session = await ScheduledSessionModel.findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(tenantId),
      }).lean();

      if (!session) throw sessionNotFound();
      return enrichSessionView(tenantId, session);
    },

    async create(tenantId, input) {
      const tenant = new Types.ObjectId(tenantId);
      const activity = await loadActiveActivity(tenant, input.activityId);
      await assertCoach(tenant, input.coachId);

      const durationMinutes = input.durationMinutes ?? activity.durationMinutes;
      const endAt = new Date(input.startAt.getTime() + durationMinutes * 60_000);

      try {
        const session = await ScheduledSessionModel.create({
          tenantId: tenant,
          activityId: activity._id,
          coachId: input.coachId ? new Types.ObjectId(input.coachId) : null,
          startAt: input.startAt,
          endAt,
          timezone: input.timezone,
          capacity: input.capacity ?? activity.defaultCapacity,
          bookedCount: 0,
          status: 'scheduled',
          source: 'manual',
        });

        // The new occurrence joins its window's shared pool.
        await syncPools(tenant, [{ startsAt: session.startAt, endsAt: session.endAt }]);

        return enrichSessionView(tenantId, session);
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          throw new AppError(
            409,
            'SESSION_CONFLICT',
            'Ya existe una sesión para esta actividad, coach y horario de inicio',
          );
        }
        throw error;
      }
    },

    async generate(tenantId, input) {
      const tenant = new Types.ObjectId(tenantId);
      const activity = await loadActiveActivity(tenant, input.activityId);
      await assertCoach(tenant, input.coachId);

      const durationMinutes = input.durationMinutes ?? activity.durationMinutes;
      const capacity = input.capacity ?? activity.defaultCapacity;
      const coachId = input.coachId ? new Types.ObjectId(input.coachId) : null;
      const startsOn = dateOnlyToUtcDate(input.from);
      const infinite = input.to == null;

      // An infinite recurrence may not start in the past: it is materialized
      // from `from` forward and rolled over time.
      if (infinite && startsOn.getTime() < startOfUtcDay(new Date()).getTime()) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          '`from` no puede ser anterior a hoy para una recurrencia sin fin',
        );
      }

      // Infinite rules materialize the rest of the start month only; finite
      // rules keep the existing `[from, to]` behaviour.
      const endsOn = infinite ? null : dateOnlyToUtcDate(input.to as string);
      const materializeTo = infinite ? endOfUtcMonth(startsOn) : (endsOn as Date);

      // Validate the horizon before persisting anything, so a rejected grid
      // never leaves a rule behind.
      const occurrences = generateOccurrences({
        weekdays: input.weekdays,
        startTime: input.startTime,
        timezone: input.timezone,
        from: input.from,
        to: utcDateToDateOnly(materializeTo),
        ...(input.exceptions !== undefined ? { exceptions: input.exceptions } : {}),
        durationMinutes,
      });

      const rule = await upsertSessionRule(tenant, {
        activityId: activity._id,
        coachId,
        weekdays: input.weekdays,
        startTime: input.startTime,
        durationMinutes,
        capacity,
        timezone: input.timezone,
        startsOn,
        endsOn,
        exceptions: input.exceptions ?? [],
      });

      const created = await materializeRuleOccurrences(tenant, rule, occurrences, notificationPort);

      await SessionRuleModel.updateOne(
        { _id: rule._id, tenantId: tenant },
        { $set: { materializedThrough: materializeTo } },
      );

      const startAts = occurrences.map((occurrence) => occurrence.startAt);
      const sessions =
        startAts.length === 0
          ? []
          : await ScheduledSessionModel.find({
              tenantId: tenant,
              activityId: activity._id,
              coachId,
              startAt: { $in: startAts },
            })
              .sort({ startAt: 1 })
              .lean();

      return {
        created,
        skipped: occurrences.length - created,
        sessions: await enrichSessionViews(tenantId, sessions),
      };
    },

    async update(tenantId, id, input) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionId = new Types.ObjectId(id);

      const existing = await ScheduledSessionModel.findOne({
        _id: sessionId,
        tenantId: tenant,
      }).lean();

      if (!existing) throw sessionNotFound();

      const set: Record<string, unknown> = {};

      // Keep the stored duration and recompute the instant on time/zone edits.
      let nextStart = existing.startAt;
      let nextEnd = existing.endAt;
      if (input.startAt !== undefined || input.timezone !== undefined) {
        const durationMs = existing.endAt.getTime() - existing.startAt.getTime();
        nextStart = input.startAt ?? existing.startAt;
        nextEnd = new Date(nextStart.getTime() + durationMs);
        if (input.startAt !== undefined) set.startAt = input.startAt;
        if (input.timezone !== undefined) set.timezone = input.timezone;
        set.endAt = nextEnd;
      }

      const nextCapacity = input.capacity ?? existing.capacity;
      const windowChanged =
        nextStart.getTime() !== existing.startAt.getTime() ||
        nextEnd.getTime() !== existing.endAt.getTime();

      // A session with claimed seats cannot move: its seats belong to the old
      // shared pool, and moving the window would corrupt both counters instead
      // of transferring the claims. Editing capacity or coach stays allowed.
      if (windowChanged && existing.bookedCount > 0) {
        throw sessionHasBookingsError();
      }

      if (input.capacity !== undefined) set.capacity = input.capacity;
      if (input.coachId !== undefined) {
        await assertCoach(tenant, input.coachId);
        set.coachId = input.coachId ? new Types.ObjectId(input.coachId) : null;
      }

      // A session's own counter keeps its precise domain error before the
      // aggregate pool check runs.
      if (input.capacity !== undefined && input.capacity < existing.bookedCount) {
        throw new AppError(
          409,
          'CAPACITY_BELOW_BOOKED',
          'La capacidad no puede ser menor que la cantidad de reservas',
        );
      }

      // Refreshing a pool must never leave its capacity below the seats already
      // claimed, so the projected shared capacity is checked before writing.
      if (existing.status === 'scheduled' && (input.capacity !== undefined || windowChanged)) {
        const oldWindow = { startsAt: existing.startAt, endsAt: existing.endAt };
        const newWindow = { startsAt: nextStart, endsAt: nextEnd };
        const sameWindow =
          windowKey(oldWindow.startsAt, oldWindow.endsAt) ===
          windowKey(newWindow.startsAt, newWindow.endsAt);

        const [oldState, newState] = await Promise.all([
          readWindowState(tenant, oldWindow),
          sameWindow ? Promise.resolve(null) : readWindowState(tenant, newWindow),
        ]);

        if (sameWindow) {
          const projected = oldState.capacity - existing.capacity + nextCapacity;
          if (projected < oldState.bookedCount) throw poolCapacityFloorError();
        } else {
          const projectedOld = oldState.capacity - existing.capacity;
          const projectedNew = (newState?.capacity ?? 0) + nextCapacity;
          if (projectedOld < oldState.bookedCount || projectedNew < (newState?.bookedCount ?? 0)) {
            throw poolCapacityFloorError();
          }
        }
      }

      // The capacity predicate makes the per-session floor check atomic with the write.
      const filter: Record<string, unknown> = { _id: sessionId, tenantId: tenant };
      if (input.capacity !== undefined) filter.bookedCount = { $lte: input.capacity };

      let updated;
      try {
        updated = await ScheduledSessionModel.findOneAndUpdate(
          filter,
          { $set: set },
          { returnDocument: 'after' },
        ).lean();
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          throw new AppError(
            409,
            'SESSION_CONFLICT',
            'Ya existe una sesión para esta actividad, coach y horario de inicio',
          );
        }
        throw error;
      }

      if (!updated) {
        const exists = await ScheduledSessionModel.exists({ _id: sessionId, tenantId: tenant });
        if (!exists) throw sessionNotFound();
        throw new AppError(
          409,
          'CAPACITY_BELOW_BOOKED',
          'La capacidad no puede ser menor que la cantidad de reservas',
        );
      }

      // Capacity edits and time moves change one or two pools: refresh the old
      // slot (the session left it) and the new one (the session joined it).
      await syncPools(tenant, [
        { startsAt: existing.startAt, endsAt: existing.endAt },
        { startsAt: updated.startAt, endsAt: updated.endAt },
      ]);

      return enrichSessionView(tenantId, updated);
    },

    async remove(tenantId, id, reason) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionId = new Types.ObjectId(id);
      const now = new Date();

      // Snapshot the slot and its display counter before the transition; the
      // pool release needs the seats this session held, which the update zeroes.
      const existing = await ScheduledSessionModel.findOne({
        _id: sessionId,
        tenantId: tenant,
      }).lean();

      if (!existing) throw sessionNotFound();

      const updated = await ScheduledSessionModel.findOneAndUpdate(
        { _id: sessionId, tenantId: tenant, status: 'scheduled' },
        {
          $set: {
            status: 'cancelled',
            cancelledAt: now,
            // The cascade owns the counter from here on: reset it first so a
            // concurrent release/re-reserve can never resurrect capacity.
            bookedCount: 0,
            ...(reason !== undefined ? { cancellationReason: reason } : {}),
          },
        },
        { returnDocument: 'after' },
      ).lean();

      const exists =
        updated ?? (await ScheduledSessionModel.exists({ _id: sessionId, tenantId: tenant }));

      // Cancelling twice is idempotent; a missing or foreign session is not.
      if (!exists) throw sessionNotFound();

      // Snapshot the booked members before the cascade. The user ids feed the
      // cancellation notifications and the expected pass id keeps a concurrent
      // rebooking from being refunded against the wrong (new) pass.
      const bookedBookings = await BookingModel.find({
        tenantId: tenant,
        sessionId,
        status: 'booked',
      })
        .select('_id userId passId creditsUsed bookedAt')
        .lean();

      // Cascade: active bookings are cancelled and waiting entries expire.
      // The booking service's post-insert re-read covers any insert that races
      // this update; releasing its seat is a guarded no-op at zero.
      await Promise.all([
        BookingModel.updateMany(
          { tenantId: tenant, sessionId, status: 'booked' },
          {
            $set: {
              status: 'cancelled',
              cancelledAt: now,
              cancelledBy: 'session_cancelled',
            },
          },
        ),
        WaitlistEntryModel.updateMany(
          { tenantId: tenant, sessionId, status: 'waiting' },
          { $set: { status: 'expired', expiredAt: now } },
        ),
      ]);

      // No penalty for a cancelled session: every consumed credit goes back,
      // and every claimed seat is freed exactly once. Both compensations are
      // booking-scoped identities, so a concurrent member cancellation of the
      // same row can neither refund nor release it a second time. They run as
      // independent settled promises: a failed pool write never skips a refund.
      await Promise.all(
        bookedBookings.map((booking) =>
          Promise.allSettled([
            releaseBookingSeat({
              tenantId: tenant,
              sessionId,
              bookingId: booking._id,
            }),
            booking.passId
              ? refundBookingCredit({
                  tenantId: tenant,
                  bookingId: booking._id,
                  expectedPassId: booking.passId,
                  expectedBookedAt: booking.bookedAt,
                  passService,
                  now,
                })
              : Promise.resolve(false),
          ]),
        ),
      );

      // Recompute the slot capacity without the cancelled session. Only a real
      // transition touches the pool, so re-cancelling stays idempotent.
      if (updated) {
        await syncPools(tenant, [{ startsAt: existing.startAt, endsAt: existing.endAt }]);
      }

      // Best-effort inbox fan-out. Only a real transition notifies, so
      // re-cancelling an already cancelled session never duplicates messages.
      if (notificationService && updated && bookedBookings.length > 0) {
        try {
          const activity = await ActivityModel.findOne({
            _id: updated.activityId,
            tenantId: tenant,
          })
            .select('name')
            .lean();
          const activityName = activity?.name ?? 'tu clase';
          const startLabel = formatSessionStart(updated.startAt, updated.timezone);

          await notificationService.createMany(
            bookedBookings.map((booking) => ({
              tenantId,
              userId: String(booking.userId),
              type: 'session_cancelled' as const,
              title: 'Clase cancelada',
              body: `La clase de ${activityName} del ${startLabel} fue cancelada. ${
                booking.passId
                  ? `Te devolvimos ${refundLabel(booking.creditsUsed ?? 1)}.`
                  : 'No se descontó ningún crédito.'
              }`,
              data: {
                sessionId: id,
                activityId: String(updated.activityId),
                activityName,
                startAt: updated.startAt.toISOString(),
                bookingId: String(booking._id),
                refunded: booking.passId != null,
              },
            })),
          );
        } catch (error) {
          logger.error({ err: error, sessionId: id }, 'Session cancellation notifications failed');
        }
      }

      // Only a real transition counts: re-cancelling is an idempotent no-op.
      return updated !== null;
    },

    async suspend(tenantId, input) {
      const tenant = new Types.ObjectId(tenantId);

      // Suspend follows the same local-day contract as the agenda read, so a
      // one-day range cancels exactly the gym day the staff member picked.
      const zone = input.timezone ?? (await resolveTenantTimeZone(tenant));
      const window = expandAgendaWindow(input.from, input.to, zone);
      assertAgendaWindow(window);

      const filter: Record<string, unknown> = {
        tenantId: tenant,
        status: 'scheduled',
        startAt: { $gte: window.start, $lt: window.endExclusive },
      };
      if (input.activityId) filter.activityId = new Types.ObjectId(input.activityId);
      if (input.coachId) filter.coachId = new Types.ObjectId(input.coachId);

      const candidates = await ScheduledSessionModel.find(filter).select('_id').lean();

      // Reuse the single-session cancellation so bookings, refunds, waitlist,
      // pool release, and notifications follow the exact same cascade. The
      // sequential loop keeps each cascade isolated and observably sent.
      const sessionIds: string[] = [];
      for (const candidate of candidates) {
        const id = String(candidate._id);
        if (await service.remove(tenantId, id, input.reason)) {
          sessionIds.push(id);
        }
      }

      return { suspended: sessionIds.length, sessionIds };
    },

    async listRules(tenantId) {
      const rules = await SessionRuleModel.find({
        tenantId: new Types.ObjectId(tenantId),
        isActive: true,
      })
        .sort({ createdAt: 1 })
        .lean<SessionRuleRecord[]>();

      return rules.map(toSessionRuleView);
    },

    async deactivateRule(tenantId, id) {
      const updated = await SessionRuleModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(tenantId) },
        { $set: { isActive: false } },
        { returnDocument: 'after' },
      ).lean();

      // Deactivation is a soft stop: already materialized sessions stay.
      if (!updated) {
        throw new AppError(404, 'RULE_NOT_FOUND', 'Regla de recurrencia no encontrada');
      }
    },

    async updateRule(tenantId, id, input) {
      const tenant = new Types.ObjectId(tenantId);
      const ruleId = new Types.ObjectId(id);
      const now = new Date();

      const rule = await SessionRuleModel.findOne({
        _id: ruleId,
        tenantId: tenant,
        isActive: true,
      }).lean<SessionRuleRecord>();
      if (!rule) {
        throw new AppError(404, 'RULE_NOT_FOUND', 'Regla de recurrencia no encontrada');
      }

      // Same occurrence set as deleteRule: linked by ruleId, or by the
      // generationKey prefix for legacy rows that predate the backfill.
      const prefix = escapeRegExp(`${rule.activityId}:${rule.startTime}:${rule.timezone}:`);
      const occurrences = await ScheduledSessionModel.find({
        tenantId: tenant,
        status: 'scheduled',
        startAt: { $gt: now },
        $or: [{ ruleId }, { ruleId: null, generationKey: { $regex: `^${prefix}` } }],
      })
        .select('_id startAt endAt timezone bookedCount')
        .lean();

      // Validate the capacity floor for every occurrence before writing anything.
      const capacity = input.capacity;
      if (capacity !== undefined && occurrences.some((s) => s.bookedCount > capacity)) {
        throw new AppError(
          409,
          'CAPACITY_BELOW_BOOKED',
          'La capacidad no puede ser menor que la cantidad de reservas',
        );
      }

      const timeChanged = input.startTime !== undefined && input.startTime !== rule.startTime;
      const coachChanged =
        input.coachId !== undefined && String(input.coachId ?? '') !== String(rule.coachId ?? '');

      // Update the template first: a concurrent agenda read then regenerates the
      // new slot from today, and the old occurrences are cancelled below.
      const set: Record<string, unknown> = {};
      if (input.startTime !== undefined) set.startTime = input.startTime;
      if (input.coachId !== undefined) {
        set.coachId = input.coachId ? new Types.ObjectId(input.coachId) : null;
      }
      if (capacity !== undefined) set.capacity = capacity;
      if (timeChanged) set.materializedThrough = addUtcDays(startOfUtcDay(now), -1);

      const updated = await SessionRuleModel.findOneAndUpdate(
        { _id: ruleId, tenantId: tenant },
        { $set: set },
        { returnDocument: 'after' },
      ).lean<SessionRuleRecord>();
      if (!updated) {
        throw new AppError(404, 'RULE_NOT_FOUND', 'Regla de recurrencia no encontrada');
      }

      if (timeChanged) {
        // Same cascade as DELETE /sessions/:id: refunds, seat release, waitlist
        // expiry and the cancellation notice to every booked member.
        for (const occurrence of occurrences) {
          await service.remove(tenantId, String(occurrence._id));
        }
        return toSessionRuleView(updated);
      }

      const patch: { coachId?: string | null; capacity?: number } = {};
      if (input.coachId !== undefined) patch.coachId = input.coachId;
      if (capacity !== undefined) patch.capacity = capacity;

      if (occurrences.length > 0 && Object.keys(patch).length > 0) {
        // The single-session update keeps the pool and capacity checks in one path.
        for (const occurrence of occurrences) {
          await service.update(tenantId, String(occurrence._id), patch);
        }
      }

      if (coachChanged && occurrences.length > 0 && notificationService) {
        const bookings = await BookingModel.find({
          tenantId: tenant,
          sessionId: { $in: occurrences.map((s) => s._id) },
          status: 'booked',
        })
          .select('_id userId sessionId')
          .lean();

        if (bookings.length > 0) {
          const activity = await ActivityModel.findOne({
            _id: rule.activityId,
            tenantId: tenant,
          })
            .select('name')
            .lean();
          const activityName = activity?.name ?? 'tu clase';
          const startById = new Map(
            occurrences.map((s) => [String(s._id), formatSessionStart(s.startAt, s.timezone)]),
          );

          try {
            await notificationService.createMany(
              bookings.map((booking) => ({
                tenantId,
                userId: String(booking.userId),
                type: 'session_updated' as const,
                title: 'Cambio de coach',
                body: `La clase de ${activityName} del ${startById.get(String(booking.sessionId))} cambió de coach.`,
                data: {
                  sessionId: String(booking.sessionId),
                  activityId: String(rule.activityId),
                  activityName,
                  bookingId: String(booking._id),
                },
              })),
            );
          } catch (error) {
            logger.error({ err: error, ruleId: id }, 'Rule coach-change notifications failed');
          }
        }
      }

      return toSessionRuleView(updated);
    },

    async deleteRule(tenantId, id) {
      const tenant = new Types.ObjectId(tenantId);
      const ruleId = new Types.ObjectId(id);
      const now = new Date();

      const rule = await SessionRuleModel.findOne({ _id: ruleId, tenantId: tenant }).lean();
      if (!rule) {
        throw new AppError(404, 'RULE_NOT_FOUND', 'Regla de recurrencia no encontrada');
      }

      // Stop materialization before cancelling, so a retry can never race a
      // newly generated occurrence.
      await SessionRuleModel.updateOne(
        { _id: ruleId, tenantId: tenant },
        { $set: { isActive: false } },
      );

      // Legacy occurrences may predate the `ruleId` backfill. Their
      // generationKey encodes `activity:startTime:timezone:localDate`, so the
      // same prefix links them to this rule; the fallback only matches rows
      // that still have no `ruleId`.
      const prefix = escapeRegExp(`${rule.activityId}:${rule.startTime}:${rule.timezone}:`);
      const candidates = await ScheduledSessionModel.find({
        tenantId: tenant,
        status: 'scheduled',
        startAt: { $gte: now },
        $or: [{ ruleId }, { ruleId: null, generationKey: { $regex: `^${prefix}` } }],
      })
        .select('_id')
        .lean();

      // Reuse the single-session cascade so bookings, refunds, waitlist, pool
      // release and notifications behave exactly like any other cancellation.
      let deleted = 0;
      for (const candidate of candidates) {
        if (await service.remove(tenantId, String(candidate._id))) {
          deleted += 1;
        }
      }

      return { deleted };
    },
  };

  return service;
}
