import { DateTime, IANAZone } from 'luxon';
import type { Types } from 'mongoose';
import { z } from 'zod';

import type { ActivityCategory } from '../../models/activity.js';
import type { SessionSource, SessionStatus } from '../../models/scheduled-session.js';
import type { CoachSummary } from '../users/coach-lookup.js';
import type { AgendaBoundary } from './agenda-window.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const objectId = z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo');

const timezone = z
  .string()
  .trim()
  .refine((value) => IANAZone.isValidZone(value), 'debe ser una zona horaria IANA válida');

const startTime = z.string().regex(TIME_PATTERN, 'debe tener el formato HH:mm');

const dateOnly = z
  .string()
  .regex(DATE_ONLY_PATTERN, 'debe tener el formato AAAA-MM-DD')
  .refine((value) => DateTime.fromISO(value, { zone: 'utc' }).isValid, 'debe ser una fecha válida');

function isInstant(value: string): boolean {
  return INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

/** A boundary is either a real calendar date or an ISO instant. */
function isBoundary(value: string): boolean {
  if (DATE_ONLY_PATTERN.test(value)) {
    return DateTime.fromISO(value, { zone: 'utc' }).isValid;
  }
  return isInstant(value);
}

const isoInstant = z
  .string()
  .refine(isInstant, 'debe ser un instante ISO-8601 con zona horaria explícita')
  .transform((value) => new Date(value));

/**
 * A boundary stays unresolved until the service knows the tenant zone: a
 * date-only key expands to a whole local day, an instant is used as-is.
 */
const agendaBoundary = z
  .string()
  .refine(isBoundary, 'debe ser una fecha AAAA-MM-DD o un instante ISO-8601 válido')
  .transform((value): AgendaBoundary =>
    DATE_ONLY_PATTERN.test(value) ? { dateKey: value } : { instant: new Date(value) },
  );

export const createSessionBody = z.object({
  activityId: objectId,
  coachId: objectId.nullable().optional(),
  startAt: isoInstant,
  timezone,
  durationMinutes: z.coerce.number().int().min(1).optional(),
  capacity: z.coerce.number().int().min(1).optional(),
});

export type CreateSessionBody = z.infer<typeof createSessionBody>;

/**
 * Weekly grid to materialize. An absent or `null` `to` means the recurrence is
 * infinite and is materialized lazily, month by month. The 112-day horizon is
 * enforced by the service for finite grids.
 */
export const generateSessionsBody = z
  .object({
    activityId: objectId,
    coachId: objectId.nullable().optional(),
    weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
    startTime,
    durationMinutes: z.coerce.number().int().min(1).optional(),
    capacity: z.coerce.number().int().min(1).optional(),
    timezone,
    from: dateOnly,
    to: dateOnly.nullable().optional(),
    exceptions: z.array(dateOnly).max(366).optional(),
  })
  .refine((value) => value.to == null || value.to >= value.from, {
    message: '`to` debe ser igual o posterior a `from`',
    path: ['to'],
  });

export type GenerateSessionsBody = z.infer<typeof generateSessionsBody>;

/** Partial update: absent keys are never written; `null` clears the coach. */
export const updateSessionBody = z
  .object({
    startAt: isoInstant.optional(),
    coachId: objectId.nullable().optional(),
    capacity: z.coerce.number().int().min(1).optional(),
    timezone: timezone.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'se requiere al menos un campo',
  });

export type UpdateSessionBody = z.infer<typeof updateSessionBody>;

/** Edits a recurrence template; applies to its occurrences that start after the edit. */
export const updateRuleBody = z
  .object({
    startTime: startTime.optional(),
    coachId: objectId.nullable().optional(),
    capacity: z.coerce.number().int().min(1).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'se requiere al menos un campo',
  });

export type UpdateRuleBody = z.infer<typeof updateRuleBody>;

export const cancelSessionBody = z
  .object({
    cancellationReason: z.string().trim().max(500).optional(),
  })
  .default({});

export type CancelSessionBody = z.infer<typeof cancelSessionBody>;

/**
 * Admin bulk cancellation over a date range.
 *
 * `from`/`to` are agenda date-only values. The service expands them in the
 * tenant zone, so the window is `[from 00:00 local, to 23:59:59.999 local]`
 * and every session of the `to` day is still included.
 */
export const suspendSessionsBody = z.object({
  activityId: objectId.optional(),
  coachId: objectId.optional(),
  from: agendaBoundary,
  to: agendaBoundary,
  /** Optional IANA override; the tenant zone wins when omitted. */
  timezone: timezone.optional(),
  reason: z.string().trim().max(500, 'no puede superar los 500 caracteres').optional(),
});

export type SuspendSessionsBody = z.infer<typeof suspendSessionsBody>;

/** Result of one idempotent bulk cancellation call. */
export interface SuspendSessionsResult {
  suspended: number;
  sessionIds: string[];
}

/** Result of deleting a recurrence rule together with its future occurrences. */
export interface DeleteRuleResult {
  deleted: number;
}

export const sessionIdParams = z.object({ id: objectId });

export const listSessionsQuery = z.object({
  from: agendaBoundary,
  to: agendaBoundary,
  /** Optional IANA override; the tenant zone wins when omitted. */
  timezone: timezone.optional(),
  activityId: objectId.optional(),
  coachId: objectId.optional(),
  includeCancelled: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type ListSessionsQuery = z.infer<typeof listSessionsQuery>;

/** Public session shape: ids are strings, instants are ISO-8601 UTC. */
export interface SessionView {
  id: string;
  tenantId: string;
  activityId: string;
  /**
   * Display identity of the activity, resolved in the same tenant. It stays
   * available for inactive activities so historical sessions keep their name.
   */
  activity: SessionActivitySummary | null;
  coachId: string | null;
  /** Display identity resolved in the same tenant, or `null` when unassigned. */
  coach: CoachSummary | null;
  startAt: string;
  endAt: string;
  timezone: string;
  capacity: number;
  bookedCount: number;
  availableSpots: number;
  /** Number of `waiting` entries in this session's FIFO queue. */
  waitingCount: number;
  status: SessionStatus;
  cancelledAt?: string;
  cancellationReason?: string;
  source: SessionSource;
  generationKey?: string;
  /** Rule that produced this occurrence, when it was generated. */
  ruleId?: string;
  createdAt: string;
  updatedAt: string;
}

/** Tenant-scoped summary of the activity a session belongs to. */
export interface SessionActivitySummary {
  id: string;
  name: string;
  category: ActivityCategory;
  color?: string;
  icon?: string;
}

/** Result of one idempotent materialization call. */
export interface GenerationResult {
  created: number;
  skipped: number;
  sessions: SessionView[];
}

export interface SessionLike {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  activityId: Types.ObjectId;
  coachId?: Types.ObjectId | null;
  startAt: Date;
  endAt: Date;
  timezone: string;
  capacity: number;
  bookedCount: number;
  status: SessionStatus;
  cancelledAt?: Date;
  cancellationReason?: string;
  source: SessionSource;
  generationKey?: string;
  ruleId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toSessionView(
  session: SessionLike,
  enrichment: {
    coach?: CoachSummary | null;
    activity?: SessionActivitySummary | null;
    waitingCount?: number;
    /** Shared-pool availability; defaults to this session's own remaining seats. */
    availableSpots?: number;
  } = {},
): SessionView {
  return {
    id: String(session._id),
    tenantId: String(session.tenantId),
    activityId: String(session.activityId),
    activity: enrichment.activity ?? null,
    coachId: session.coachId ? String(session.coachId) : null,
    coach: enrichment.coach ?? null,
    startAt: session.startAt.toISOString(),
    endAt: session.endAt.toISOString(),
    timezone: session.timezone,
    capacity: session.capacity,
    bookedCount: session.bookedCount,
    availableSpots:
      enrichment.availableSpots ?? Math.max(session.capacity - session.bookedCount, 0),
    waitingCount: enrichment.waitingCount ?? 0,
    status: session.status,
    ...(session.cancelledAt ? { cancelledAt: session.cancelledAt.toISOString() } : {}),
    ...(session.cancellationReason !== undefined
      ? { cancellationReason: session.cancellationReason }
      : {}),
    source: session.source,
    ...(session.generationKey !== undefined ? { generationKey: session.generationKey } : {}),
    ...(session.ruleId ? { ruleId: String(session.ruleId) } : {}),
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  };
}
