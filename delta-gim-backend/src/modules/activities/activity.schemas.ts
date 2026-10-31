import type { Types } from 'mongoose';
import { z } from 'zod';

import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_COLOR_PATTERN,
  type ActivityCategory,
} from '../../models/activity.js';
import { CREDIT_KINDS, type CreditKind } from '../../models/pass.js';
import type { SessionView } from '../sessions/sessions.schemas.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

const objectId = z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo');

const baseActivityFields = {
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(ACTIVITY_CATEGORIES),
  durationMinutes: z.coerce.number().int().min(1),
  defaultCapacity: z.coerce.number().int().min(1),
  defaultCoachId: objectId.nullable().optional(),
  location: z.string().trim().max(200).optional(),
  zone: z.string().trim().max(100).optional(),
  color: z.string().regex(ACTIVITY_COLOR_PATTERN, 'debe ser un color #RRGGBB').optional(),
  icon: z.string().trim().max(100).optional(),
  // `null` explicitly inherits the tenant default, so a union keeps `null`
  // from being coerced to `0` by `z.coerce.number()`.
  creditCost: z
    .union([
      z.null(),
      z.coerce
        .number()
        .int('El costo en créditos debe ser un número entero')
        .min(1, 'El costo en créditos debe ser al menos 1')
        .max(50, 'El costo en créditos no puede superar 50'),
    ])
    .optional(),
  /** Credit family this activity spends; defaults to `general`. */
  creditKind: z.enum(CREDIT_KINDS).optional(),
  isActive: z.boolean().optional(),
};

export const createActivityBody = z.object(baseActivityFields);

export type CreateActivityBody = z.infer<typeof createActivityBody>;

/** Partial update: absent keys are never written. */
export const updateActivityBody = z
  .object(baseActivityFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'se requiere al menos un campo',
  });

export type UpdateActivityBody = z.infer<typeof updateActivityBody>;

export const activityIdParams = z.object({ id: objectId });

export const listActivitiesQuery = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type ListActivitiesQuery = z.infer<typeof listActivitiesQuery>;

/**
 * Upcoming schedule window for one activity. `days` is bounded so a member can
 * never ask the agenda for an unbounded horizon.
 */
export const activityScheduleQuery = z.object({
  days: z.coerce
    .number()
    .int('Los días deben ser un número entero')
    .min(1, 'La ventana debe ser de al menos 1 día')
    .max(56, 'La ventana no puede superar los 56 días')
    .default(28),
});

export type ActivityScheduleQuery = z.infer<typeof activityScheduleQuery>;

/** Resolved default coach identity; `null` when the activity has no coach. */
export interface ActivityScheduleCoach {
  id: string;
  name: string;
}

/** Activity detail plus its upcoming, pool-aware sessions. */
export interface ActivityScheduleView {
  activity: ActivityView;
  coach: ActivityScheduleCoach | null;
  sessions: SessionView[];
  nextSessionAt: string | null;
}

/** Public activity shape: ids and timestamps are serialized for the API. */
export interface ActivityView {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  category: ActivityCategory;
  durationMinutes: number;
  defaultCapacity: number;
  defaultCoachId: string | null;
  location?: string;
  zone?: string;
  color?: string;
  icon?: string;
  /** Credits per seat; `null` inherits the tenant default. */
  creditCost: number | null;
  /** Credit family this activity spends. */
  creditKind: CreditKind;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLike {
  _id: Types.ObjectId;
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
  creditCost?: number | null;
  /** Absent on legacy documents, which are treated as `general`. */
  creditKind?: CreditKind;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function toActivityView(activity: ActivityLike): ActivityView {
  return {
    id: String(activity._id),
    tenantId: String(activity.tenantId),
    name: activity.name,
    ...(activity.description !== undefined ? { description: activity.description } : {}),
    category: activity.category,
    durationMinutes: activity.durationMinutes,
    defaultCapacity: activity.defaultCapacity,
    defaultCoachId: activity.defaultCoachId ? String(activity.defaultCoachId) : null,
    ...(activity.location !== undefined ? { location: activity.location } : {}),
    ...(activity.zone !== undefined ? { zone: activity.zone } : {}),
    ...(activity.color !== undefined ? { color: activity.color } : {}),
    ...(activity.icon !== undefined ? { icon: activity.icon } : {}),
    creditCost: activity.creditCost ?? null,
    creditKind: activity.creditKind ?? 'general',
    isActive: activity.isActive,
    createdAt: activity.createdAt.toISOString(),
    updatedAt: activity.updatedAt.toISOString(),
  };
}
