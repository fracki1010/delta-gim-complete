import { Schema, model, type Types } from 'mongoose';

/**
 * A stored weekly recurrence for an activity.
 *
 * `startsOn` is inclusive and `endsOn` is inclusive; a `null` `endsOn` means
 * the rule has no end and is materialized lazily, month by month. Calendar
 * dates are stored at UTC midnight so they compare as date-only values, while
 * the actual occurrences are resolved in `timezone`.
 */
export interface SessionRule {
  tenantId: Types.ObjectId;
  activityId: Types.ObjectId;
  coachId: Types.ObjectId | null;
  /** ISO weekdays, Monday `1` through Sunday `7`. */
  weekdays: number[];
  /** Local start time as `HH:mm`. */
  startTime: string;
  durationMinutes: number;
  capacity: number;
  location?: string | null;
  zone?: string | null;
  timezone: string;
  /** Inclusive first calendar date, stored at UTC midnight. */
  startsOn: Date;
  /** Inclusive last calendar date, stored at UTC midnight; `null` never ends. */
  endsOn: Date | null;
  /** Local dates (`YYYY-MM-DD`) that must not produce an occurrence. */
  exceptions: string[];
  /** Last calendar date already materialized, stored at UTC midnight. */
  materializedThrough: Date | null;
  isActive: boolean;
  /** Deterministic identity of the weekly grid, unique per tenant. */
  ruleKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const sessionRuleSchema = new Schema<SessionRule>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    activityId: { type: Schema.Types.ObjectId, ref: 'Activity', required: true },
    coachId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    weekdays: { type: [Number], required: true },
    startTime: { type: String, required: true, trim: true },
    durationMinutes: { type: Number, required: true, min: 1 },
    capacity: { type: Number, required: true, min: 1 },
    location: { type: String, trim: true },
    zone: { type: String, trim: true },
    timezone: { type: String, required: true, trim: true },
    startsOn: { type: Date, required: true },
    endsOn: { type: Date, default: null },
    exceptions: { type: [String], default: [] },
    materializedThrough: { type: Date, default: null },
    isActive: { type: Boolean, required: true, default: true },
    ruleKey: { type: String, required: true, trim: true },
  },
  { timestamps: true, collection: 'session_rules' },
);

// One stored rule per tenant and weekly-grid identity; generating the same
// grid again upserts it instead of duplicating recurrences.
sessionRuleSchema.index({ tenantId: 1, ruleKey: 1 }, { unique: true });

// Rolling materialization scans active infinite rules that are behind.
sessionRuleSchema.index({ tenantId: 1, isActive: 1, endsOn: 1, materializedThrough: 1 });

export const SessionRuleModel = model<SessionRule>('SessionRule', sessionRuleSchema);
