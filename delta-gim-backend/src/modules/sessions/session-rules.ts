import { DateTime } from 'luxon';
import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { logger } from '../../lib/logger.js';
import { BookingModel } from '../../models/booking.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { SessionRuleModel, type SessionRule } from '../../models/session-rule.js';
import { noopNotificationPort, type NotificationPort } from '../bookings/ports.js';
import {
  MAX_RECURRENCE_DAYS,
  generateOccurrences,
  type RecurrenceOccurrence,
} from './recurrence.js';
import { syncPools } from './session-pool.js';

/**
 * Upper bound on the number of 112-day windows one rule may materialize in a
 * single run. It bounds catch-up work when the cursor is stale or `through` is
 * far in the future, keeping the run predictable even for corrupt data.
 */
export const MAX_MATERIALIZATION_RUNS = 6;

/**
 * How far back a stale cursor may resume. Materializing months of sessions that
 * are already in the past delays the current window, so a behind cursor starts
 * at most one day before today.
 */
export const STALE_CURSOR_LOOKBACK_DAYS = 1;

/** A lean rule with its Mongo id. */
export type SessionRuleRecord = SessionRule & { _id: Types.ObjectId };

/** Public rule shape: ids are strings, calendar dates are date-only strings. */
export interface SessionRuleView {
  id: string;
  tenantId: string;
  activityId: string;
  coachId: string | null;
  weekdays: number[];
  startTime: string;
  durationMinutes: number;
  capacity: number;
  timezone: string;
  startsOn: string;
  endsOn: string | null;
  exceptions: string[];
  materializedThrough: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Input used to create or refresh a rule from the generation endpoint. */
export interface UpsertSessionRuleInput {
  activityId: Types.ObjectId;
  coachId: Types.ObjectId | null;
  weekdays: number[];
  startTime: string;
  durationMinutes: number;
  capacity: number;
  timezone: string;
  startsOn: Date;
  endsOn: Date | null;
  exceptions?: string[];
}

/** The subset of a rule the materializer needs to write occurrences. */
export interface MaterializationRule {
  _id: Types.ObjectId;
  activityId: Types.ObjectId;
  coachId: Types.ObjectId | null;
  startTime: string;
  timezone: string;
  capacity: number;
  location?: string | null;
  zone?: string | null;
}

function utc(date: Date): DateTime {
  return DateTime.fromJSDate(date, { zone: 'utc' });
}

/** Midnight UTC of the given instant's calendar date. */
export function startOfUtcDay(date: Date): Date {
  return utc(date).startOf('day').toJSDate();
}

/** Add whole calendar days to a UTC-midnight date. */
export function addUtcDays(date: Date, days: number): Date {
  return utc(date).plus({ days }).toJSDate();
}

/** Midnight UTC of the last day of the date's calendar month. */
export function endOfUtcMonth(date: Date): Date {
  return utc(date).endOf('month').startOf('day').toJSDate();
}

/** Midnight UTC of the last day of the calendar month after the date's. */
export function endOfNextUtcMonth(date: Date): Date {
  return utc(date).plus({ months: 1 }).endOf('month').startOf('day').toJSDate();
}

/** Convert a `YYYY-MM-DD` value into a UTC-midnight date. */
export function dateOnlyToUtcDate(value: string): Date {
  return DateTime.fromISO(value, { zone: 'utc' }).startOf('day').toJSDate();
}

/** Render a UTC-midnight date as `YYYY-MM-DD`. */
export function utcDateToDateOnly(date: Date): string {
  return utc(date).toISODate() ?? '';
}

export function maxDate(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

function normalizeWeekdays(weekdays: readonly number[]): number[] {
  return [...new Set(weekdays)].sort((a, b) => a - b);
}

/** Stable identity of a weekly grid within one tenant. */
function buildRuleKey(input: {
  activityId: Types.ObjectId;
  coachId: Types.ObjectId | null;
  weekdays: number[];
  startTime: string;
  timezone: string;
}): string {
  return [
    input.activityId.toString(),
    input.coachId ? input.coachId.toString() : 'none',
    normalizeWeekdays(input.weekdays).join(','),
    input.startTime,
    input.timezone,
  ].join('|');
}

/**
 * Create or refresh the rule identified by its weekly grid.
 *
 * Re-generating the same grid updates the existing document (and reactivates
 * it) instead of creating a second recurrence; `materializedThrough` is only
 * initialized on insert so a refresh never rewinds the rolling cursor.
 */
export async function upsertSessionRule(
  tenantId: Types.ObjectId,
  input: UpsertSessionRuleInput,
): Promise<SessionRuleRecord> {
  const ruleKey = buildRuleKey({ ...input });
  const update = {
    $set: {
      activityId: input.activityId,
      coachId: input.coachId,
      weekdays: normalizeWeekdays(input.weekdays),
      startTime: input.startTime,
      durationMinutes: input.durationMinutes,
      capacity: input.capacity,
      timezone: input.timezone,
      startsOn: startOfUtcDay(input.startsOn),
      endsOn: input.endsOn ? startOfUtcDay(input.endsOn) : null,
      exceptions: [...new Set(input.exceptions ?? [])],
      isActive: true,
    },
    $setOnInsert: { tenantId, ruleKey, materializedThrough: null },
  };

  let rule: SessionRuleRecord | null;
  try {
    rule = await SessionRuleModel.findOneAndUpdate({ tenantId, ruleKey }, update, {
      upsert: true,
      returnDocument: 'after',
    }).lean<SessionRuleRecord | null>();
  } catch (error) {
    // A concurrent generation may have inserted the same grid first; its
    // document is already correct, so refresh it without upserting again.
    if (!isDuplicateKeyError(error)) throw error;
    const { $set } = update;
    rule = await SessionRuleModel.findOneAndUpdate(
      { tenantId, ruleKey },
      { $set },
      { returnDocument: 'after' },
    ).lean<SessionRuleRecord | null>();
  }

  if (!rule) {
    throw new AppError(500, 'RULE_UPSERT_FAILED', 'No se pudo guardar la regla de recurrencia');
  }
  return rule;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

/** An unordered bulk write reports only the losing upserts as duplicates. */
function isBulkDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;

  const writeErrors = (error as { writeErrors?: { code?: number }[] }).writeErrors;
  return (
    Array.isArray(writeErrors) &&
    writeErrors.length > 0 &&
    writeErrors.every((writeError) => writeError.code === 11000)
  );
}

interface ReactivableOccurrence {
  _id: Types.ObjectId;
  activityId: Types.ObjectId;
  startAt: Date;
  timezone: string;
}

/**
 * Notify the members the cancellation cascade refunded for a reactivated
 * occurrence. Best-effort: a lookup or insert failure is logged and never
 * fails the generation.
 */
async function notifyFormerBookers(
  tenantId: Types.ObjectId,
  session: ReactivableOccurrence,
  notificationPort: NotificationPort,
): Promise<void> {
  try {
    const bookings = await BookingModel.find({
      tenantId,
      sessionId: session._id,
      status: 'cancelled',
      // Only the rows the cancellation cascade refunded. A member who
      // cancelled on their own already knew the slot and is not pinged again.
      cancelledBy: 'session_cancelled',
    })
      .select('userId')
      .lean();

    for (const booking of bookings) {
      await notificationPort.sessionAvailableAgain({
        tenantId: String(tenantId),
        sessionId: String(session._id),
        userId: String(booking.userId),
      });
    }
  } catch (error) {
    logger.error(
      { err: error, tenantId: String(tenantId), sessionId: String(session._id) },
      'Session reactivation notification failed',
    );
  }
}

/**
 * Flip the cancelled occurrences a regeneration matched back to `scheduled`,
 * clear their cancellation metadata, and notify their former bookers.
 *
 * The `status: 'cancelled'` guard makes the transition race-safe: a concurrent
 * materialization that reactivates first wins, and only the winner notifies.
 * The cancel cascade already zeroed the display counter and released every
 * pooled seat, so this only resets the counter and never releases again.
 */
async function reactivateOccurrences(
  tenantId: Types.ObjectId,
  ids: readonly Types.ObjectId[],
  notificationPort: NotificationPort,
): Promise<number> {
  let reactivated = 0;

  for (const id of ids) {
    const session = await ScheduledSessionModel.findOneAndUpdate(
      { _id: id, tenantId, status: 'cancelled' },
      {
        $set: { status: 'scheduled', bookedCount: 0 },
        $unset: { cancelledAt: '', cancellationReason: '', cancelledBy: '' },
      },
      { returnDocument: 'after' },
    )
      .select('_id activityId startAt timezone')
      .lean();

    if (!session) continue;
    reactivated += 1;
    await notifyFormerBookers(tenantId, session, notificationPort);
  }

  return reactivated;
}

/**
 * Idempotently materialize a rule's occurrences and refresh their slot pools.
 *
 * The upsert key is the same occurrence tuple the unique index enforces, so a
 * re-run (or a concurrent one) can never duplicate a slot. A matching
 * `scheduled` occurrence is left untouched; a matching `cancelled` one is
 * reactivated (its bookings stay cancelled and its credits stay refunded).
 */
export async function materializeRuleOccurrences(
  tenantId: Types.ObjectId,
  rule: MaterializationRule,
  occurrences: readonly RecurrenceOccurrence[],
  notificationPort: NotificationPort = noopNotificationPort,
): Promise<number> {
  if (occurrences.length === 0) return 0;

  const now = new Date();
  const coachId = rule.coachId ?? null;
  const generationKeyBase = `${rule.activityId}:${rule.startTime}:${rule.timezone}`;
  const startAts = occurrences.map((occurrence) => occurrence.startAt);

  // Snapshot the cancelled occurrences this run matches. The upsert below
  // leaves them untouched (an existing row is never inserted), so they are
  // reactivated explicitly once the new occurrences exist.
  const cancelled = await ScheduledSessionModel.find({
    tenantId,
    activityId: rule.activityId,
    coachId,
    startAt: { $in: startAts },
    status: 'cancelled',
  })
    .select('_id')
    .lean();

  const operations = occurrences.map((occurrence) => ({
    updateOne: {
      filter: {
        tenantId,
        activityId: rule.activityId,
        coachId,
        startAt: occurrence.startAt,
      },
      update: {
        $setOnInsert: {
          tenantId,
          activityId: rule.activityId,
          coachId,
          startAt: occurrence.startAt,
          endAt: occurrence.endAt,
          timezone: rule.timezone,
          capacity: rule.capacity,
          bookedCount: 0,
          status: 'scheduled',
          source: 'generated',
          generationKey: `${generationKeyBase}:${occurrence.localDate}`,
          ruleId: rule._id,
          createdAt: now,
          updatedAt: now,
          ...(rule.location != null ? { location: rule.location } : {}),
          ...(rule.zone != null ? { zone: rule.zone } : {}),
        },
      },
      upsert: true,
    },
  }));

  let created = 0;
  try {
    const result = await ScheduledSessionModel.bulkWrite(operations, {
      ordered: false,
      timestamps: false,
    });
    created = result.upsertedCount ?? 0;
  } catch (error) {
    if (!isBulkDuplicateKeyError(error)) throw error;
    created = (error as { result?: { upsertedCount?: number } }).result?.upsertedCount ?? 0;
  }

  // Reactivate before syncing so the pool capacity counts the restored
  // occurrence again. The pool's claim counter is authoritative and untouched.
  await reactivateOccurrences(
    tenantId,
    cancelled.map((occurrence) => occurrence._id),
    notificationPort,
  );

  await syncPools(
    tenantId,
    occurrences.map((occurrence) => ({
      startsAt: occurrence.startAt,
      endsAt: occurrence.endAt,
    })),
  );

  return created;
}

/**
 * Materialize one rule in 112-day windows until `through` or the run cap.
 *
 * The first window starts at the stale floor (never deep in the past), so an
 * agenda read repairs the current week before any remaining history. Every
 * window is idempotent because the occurrence upsert is keyed by its unique
 * tuple, and the cursor write is guarded so a concurrent run cannot rewind it.
 */
async function materializeRuleUntil(
  tenant: Types.ObjectId,
  rule: SessionRuleRecord,
  throughDay: Date,
  staleFloor: Date,
  notificationPort: NotificationPort,
): Promise<number> {
  const startsOn = startOfUtcDay(rule.startsOn);
  const lastDone = rule.materializedThrough ? startOfUtcDay(rule.materializedThrough) : null;
  const resumeFrom = lastDone ? addUtcDays(lastDone, 1) : startsOn;
  let windowStart = maxDate(resumeFrom, staleFloor);
  if (windowStart.getTime() < startsOn.getTime()) windowStart = startsOn;
  if (windowStart.getTime() > throughDay.getTime()) return 0;

  let created = 0;

  for (let run = 0; run < MAX_MATERIALIZATION_RUNS; run += 1) {
    if (windowStart.getTime() > throughDay.getTime()) break;

    const cappedEnd = addUtcDays(windowStart, MAX_RECURRENCE_DAYS - 1);
    const to = cappedEnd.getTime() < throughDay.getTime() ? cappedEnd : throughDay;

    const occurrences = generateOccurrences({
      weekdays: rule.weekdays,
      startTime: rule.startTime,
      timezone: rule.timezone,
      from: utcDateToDateOnly(windowStart),
      to: utcDateToDateOnly(to),
      exceptions: rule.exceptions,
      durationMinutes: rule.durationMinutes,
    });

    created += await materializeRuleOccurrences(tenant, rule, occurrences, notificationPort);

    await SessionRuleModel.updateOne(
      {
        _id: rule._id,
        tenantId: tenant,
        $or: [{ materializedThrough: null }, { materializedThrough: { $lt: to } }],
      },
      { $set: { materializedThrough: to } },
    );

    windowStart = addUtcDays(to, 1);
  }

  return created;
}

/**
 * Advance every active infinite rule of a tenant up to `through`.
 *
 * Only rules whose cursor is behind are read, so the common case (everything
 * already materialized) costs a single index query. A stale cursor resumes at
 * `max(cursor + 1, today - 1 day)` so the current window exists first, and each
 * rule is isolated: a corrupt rule or a per-rule DB error is logged and skipped
 * instead of failing the whole run.
 */
export interface InfiniteMaterializationOptions {
  /** Best-effort notifier for members of reactivated occurrences. */
  notificationPort?: NotificationPort;
  /** Clock override used by tests. */
  now?: Date;
}

export async function ensureInfiniteRules(
  tenantId: string,
  through: Date,
  options: InfiniteMaterializationOptions = {},
): Promise<number> {
  const tenant = new Types.ObjectId(tenantId);
  const throughDay = startOfUtcDay(through);
  const now = options.now ?? new Date();
  const notificationPort = options.notificationPort ?? noopNotificationPort;
  const staleFloor = addUtcDays(startOfUtcDay(now), -STALE_CURSOR_LOOKBACK_DAYS);

  const rules = await SessionRuleModel.find({
    tenantId: tenant,
    isActive: true,
    endsOn: null,
    $or: [{ materializedThrough: null }, { materializedThrough: { $lt: throughDay } }],
  }).lean<SessionRuleRecord[]>();

  let created = 0;

  for (const rule of rules) {
    try {
      created += await materializeRuleUntil(tenant, rule, throughDay, staleFloor, notificationPort);
    } catch (error) {
      logger.error(
        { err: error, tenantId, ruleId: String(rule._id) },
        'Infinite session materialization failed for rule',
      );
    }
  }

  return created;
}

/** Public projection of a stored rule. */
export function toSessionRuleView(rule: SessionRuleRecord): SessionRuleView {
  return {
    id: String(rule._id),
    tenantId: String(rule.tenantId),
    activityId: String(rule.activityId),
    coachId: rule.coachId ? String(rule.coachId) : null,
    weekdays: [...rule.weekdays],
    startTime: rule.startTime,
    durationMinutes: rule.durationMinutes,
    capacity: rule.capacity,
    timezone: rule.timezone,
    startsOn: utcDateToDateOnly(rule.startsOn),
    endsOn: rule.endsOn ? utcDateToDateOnly(rule.endsOn) : null,
    exceptions: [...rule.exceptions],
    materializedThrough: rule.materializedThrough
      ? utcDateToDateOnly(rule.materializedThrough)
      : null,
    isActive: rule.isActive,
    createdAt: rule.createdAt.toISOString(),
    updatedAt: rule.updatedAt.toISOString(),
  };
}
