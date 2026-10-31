import { DateTime, IANAZone } from 'luxon';
import type { Types } from 'mongoose';
import { z } from 'zod';

import type { SessionSource, SessionStatus } from '../../models/scheduled-session.js';
import type { CoachSummary } from '../users/coach-lookup.js';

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

/** `from` includes the whole day when only a date is supplied. */
const agendaFrom = z
  .string()
  .refine(isBoundary, 'debe ser una fecha AAAA-MM-DD o un instante ISO-8601 válido')
  .transform((value) =>
    DATE_ONLY_PATTERN.test(value)
      ? DateTime.fromISO(value, { zone: 'utc' }).startOf('day').toJSDate()
      : new Date(value),
  );

/** `to` includes the whole day when only a date is supplied. */
const agendaTo = z
  .string()
  .refine(isBoundary, 'debe ser una fecha AAAA-MM-DD o un instante ISO-8601 válido')
  .transform((value) =>
    DATE_ONLY_PATTERN.test(value)
      ? DateTime.fromISO(value, { zone: 'utc' }).endOf('day').toJSDate()
      : new Date(value),
  );

export const createSessionBody = z.object({
  activityId: objectId,
  coachId: objectId.nullable().optional(),
  startAt: isoInstant,
  timezone,
  durationMinutes: z.coerce.number().int().min(1).optional(),
  capacity: z.coerce.number().int().min(1).optional(),
  location: z.string().trim().max(200).optional(),
  zone: z.string().trim().max(100).optional(),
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
    location: z.string().trim().max(200).optional(),
    zone: z.string().trim().max(100).optional(),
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

/** Partial update: absent keys are never written; `null` clears coach/location/zone. */
export const updateSessionBody = z
  .object({
    startAt: isoInstant.optional(),
    coachId: objectId.nullable().optional(),
    capacity: z.coerce.number().int().min(1).optional(),
    timezone: timezone.optional(),
    location: z.string().trim().max(200).nullable().optional(),
    zone: z.string().trim().max(100).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'se requiere al menos un campo',
  });

export type UpdateSessionBody = z.infer<typeof updateSessionBody>;

export const cancelSessionBody = z
  .object({
    cancellationReason: z.string().trim().max(500).optional(),
  })
  .default({});

export type CancelSessionBody = z.infer<typeof cancelSessionBody>;

/**
 * Admin bulk cancellation over a date range.
 *
 * `from`/`to` are agenda date-only values: `from` expands to the start of its
 * UTC day and `to` to the start of the next UTC day, so the selectable window
 * is `[from, to)` and every session of the `to` day is still included.
 */
export const suspendSessionsBody = z
  .object({
    activityId: objectId.optional(),
    coachId: objectId.optional(),
    from: dateOnly,
    to: dateOnly,
    reason: z.string().trim().max(500, 'no puede superar los 500 caracteres').optional(),
  })
  .refine((value) => value.to >= value.from, {
    message: '`to` debe ser igual o posterior a `from`',
    path: ['to'],
  })
  .transform((value) => ({
    ...value,
    from: DateTime.fromISO(value.from, { zone: 'utc' }).startOf('day').toJSDate(),
    to: DateTime.fromISO(value.to, { zone: 'utc' }).startOf('day').plus({ days: 1 }).toJSDate(),
  }));

export type SuspendSessionsBody = z.infer<typeof suspendSessionsBody>;

/** Result of one idempotent bulk cancellation call. */
export interface SuspendSessionsResult {
  suspended: number;
  sessionIds: string[];
}

export const sessionIdParams = z.object({ id: objectId });

export const listSessionsQuery = z.object({
  from: agendaFrom,
  to: agendaTo,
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
  location?: string;
  zone?: string;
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
  location?: string | null;
  zone?: string | null;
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
    waitingCount?: number;
    /** Shared-pool availability; defaults to this session's own remaining seats. */
    availableSpots?: number;
  } = {},
): SessionView {
  return {
    id: String(session._id),
    tenantId: String(session.tenantId),
    activityId: String(session.activityId),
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
    ...(session.location !== undefined && session.location !== null
      ? { location: session.location }
      : {}),
    ...(session.zone !== undefined && session.zone !== null ? { zone: session.zone } : {}),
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
