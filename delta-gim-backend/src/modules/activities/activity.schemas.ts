import type { Types } from 'mongoose';
import { z } from 'zod';

import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_COLOR_PATTERN,
  type ActivityCategory,
} from '../../models/activity.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

const objectId = z.string().regex(OBJECT_ID_PATTERN, 'must be a Mongo ObjectId');

const baseActivityFields = {
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(ACTIVITY_CATEGORIES),
  durationMinutes: z.coerce.number().int().min(1),
  defaultCapacity: z.coerce.number().int().min(1),
  defaultCoachId: objectId.nullable().optional(),
  location: z.string().trim().max(200).optional(),
  zone: z.string().trim().max(100).optional(),
  color: z
    .string()
    .regex(ACTIVITY_COLOR_PATTERN, 'must be a #RRGGBB color')
    .optional(),
  icon: z.string().trim().max(100).optional(),
  isActive: z.boolean().optional(),
};

export const createActivityBody = z.object(baseActivityFields);

export type CreateActivityBody = z.infer<typeof createActivityBody>;

/** Partial update: absent keys are never written. */
export const updateActivityBody = z
  .object(baseActivityFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'at least one field is required',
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
    isActive: activity.isActive,
    createdAt: activity.createdAt.toISOString(),
    updatedAt: activity.updatedAt.toISOString(),
  };
}
