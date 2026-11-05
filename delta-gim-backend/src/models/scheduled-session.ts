import { Schema, model, type Types } from 'mongoose';

/** A session is either a live occurrence or a cancelled one that still holds its slot. */
export const SESSION_STATUSES = ['scheduled', 'cancelled'] as const;

export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** `manual` sessions are created one by one; `generated` ones come from a recurrence rule. */
export const SESSION_SOURCES = ['manual', 'generated'] as const;

export type SessionSource = (typeof SESSION_SOURCES)[number];

/**
 * A concrete, bookable occurrence of an activity.
 *
 * `startAt`/`endAt` are UTC instants derived at write time; `timezone` keeps the
 * IANA zone the occurrence was planned in. `coachId` defaults to `null`, which
 * still participates in the uniqueness tuple: one coach-less occurrence per
 * activity and start instant.
 */
export interface ScheduledSession {
  tenantId: Types.ObjectId;
  activityId: Types.ObjectId;
  coachId: Types.ObjectId | null;
  startAt: Date;
  endAt: Date;
  timezone: string;
  capacity: number;
  bookedCount: number;
  location?: string;
  zone?: string;
  status: SessionStatus;
  cancelledAt?: Date;
  cancellationReason?: string;
  source: SessionSource;
  generationKey?: string;
  /** Rule that produced this occurrence, when it was generated. */
  ruleId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Collection is named `sessions` rather than the default `scheduledsessions`
 * so agenda queries and operators see the domain vocabulary directly.
 */
const scheduledSessionSchema = new Schema<ScheduledSession>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    activityId: { type: Schema.Types.ObjectId, ref: 'Activity', required: true },
    coachId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    timezone: { type: String, required: true, trim: true },
    capacity: { type: Number, required: true, min: 1 },
    bookedCount: { type: Number, required: true, default: 0, min: 0 },
    location: { type: String, trim: true },
    zone: { type: String, trim: true },
    status: { type: String, enum: [...SESSION_STATUSES], required: true, default: 'scheduled' },
    cancelledAt: { type: Date },
    cancellationReason: { type: String, trim: true },
    source: { type: String, enum: [...SESSION_SOURCES], required: true, default: 'manual' },
    generationKey: { type: String, trim: true },
    ruleId: { type: Schema.Types.ObjectId, ref: 'SessionRule', default: null },
  },
  { timestamps: true, collection: 'sessions' },
);

// Agenda reads, status-filtered agenda reads, and per-activity/coach lookups.
scheduledSessionSchema.index({ tenantId: 1, startAt: 1 });
scheduledSessionSchema.index({ tenantId: 1, status: 1, startAt: 1 });
scheduledSessionSchema.index({ tenantId: 1, activityId: 1, startAt: 1 });
scheduledSessionSchema.index({ tenantId: 1, coachId: 1, startAt: 1 });
scheduledSessionSchema.index({ tenantId: 1, ruleId: 1 });

// Authoritative dedupe key for materialized occurrences. A cancelled row keeps
// occupying its slot; regenerating the same tuple reactivates it in place.
scheduledSessionSchema.index(
  { tenantId: 1, activityId: 1, coachId: 1, startAt: 1 },
  { unique: true },
);

export const ScheduledSessionModel = model<ScheduledSession>(
  'ScheduledSession',
  scheduledSessionSchema,
);
