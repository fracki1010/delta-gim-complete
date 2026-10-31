import { Schema, model, type Types } from 'mongoose';

import { CREDIT_KINDS, type CreditKind } from './pass.js';

/** Activity families used by scheduling filters and catalog grouping. */
export const ACTIVITY_CATEGORIES = [
  'cross',
  'cycle',
  'strength',
  'cardio',
  'functional',
  'flexibility',
  'other',
] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

/** `#RRGGBB` only; the UI relies on a fixed-width hex value. */
export const ACTIVITY_COLOR_PATTERN = /^#[0-9A-F]{6}$/i;

/**
 * A tenant-scoped activity template: the "what" of the timetable.
 *
 * Sessions reference these documents, so deletion is always a soft delete
 * (`isActive: false`) and existing occurrences keep resolving.
 */
export interface Activity {
  tenantId: Types.ObjectId;
  name: string;
  description?: string;
  category: ActivityCategory;
  durationMinutes: number;
  defaultCapacity: number;
  defaultCoachId?: Types.ObjectId | null;
  location?: string;
  zone?: string;
  color?: string;
  icon?: string;
  /**
   * Credits this activity costs per seat. `null` inherits the tenant default
   * (`TenantSettings.creditsPerClass`) instead of freezing a value here.
   */
  creditCost?: number | null;
  /**
   * Credit family this activity spends. `general` consumes group credits;
   * `personal` prefers a personal pass and falls back to general credits.
   */
  creditKind: CreditKind;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const activitySchema = new Schema<Activity>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    category: { type: String, enum: [...ACTIVITY_CATEGORIES], required: true },
    durationMinutes: { type: Number, required: true, min: 1 },
    defaultCapacity: { type: Number, required: true, min: 1 },
    defaultCoachId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    location: { type: String, trim: true },
    zone: { type: String, trim: true },
    color: { type: String, match: ACTIVITY_COLOR_PATTERN },
    icon: { type: String, trim: true },
    creditCost: {
      type: Number,
      default: null,
      min: 1,
      max: 50,
      validate: {
        validator: (value: number | null) => value === null || Number.isInteger(value),
        message: 'creditCost must be an integer',
      },
    },
    creditKind: { type: String, enum: [...CREDIT_KINDS], required: true, default: 'general' },
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);

// Catalog listing (active/inactive by category) and alphabetical name lookups.
activitySchema.index({ tenantId: 1, isActive: 1, category: 1 });
activitySchema.index({ tenantId: 1, name: 1 });

export const ActivityModel = model<Activity>('Activity', activitySchema);
