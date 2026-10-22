import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { ActivityModel } from '../../models/activity.js';
import { UserModel } from '../../models/user.js';
import {
  toActivityView,
  type ActivityView,
  type CreateActivityBody,
  type UpdateActivityBody,
} from './activity.schemas.js';

export interface ListActivitiesOptions {
  /** Honoured only for staff actors; the controller resolves the role gate. */
  includeInactive: boolean;
}

export interface ActivityService {
  list(tenantId: string, options: ListActivitiesOptions): Promise<ActivityView[]>;
  get(tenantId: string, id: string): Promise<ActivityView>;
  create(tenantId: string, input: CreateActivityBody): Promise<ActivityView>;
  update(tenantId: string, id: string, input: UpdateActivityBody): Promise<ActivityView>;
  remove(tenantId: string, id: string): Promise<void>;
}

function activityNotFound(): AppError {
  return new AppError(404, 'ACTIVITY_NOT_FOUND', 'Actividad no encontrada');
}

/**
 * A default coach must exist in the same tenant and hold the `coach` role.
 * Unknown and foreign-tenant ids are indistinguishable to avoid enumeration.
 */
async function assertDefaultCoach(
  tenantId: Types.ObjectId,
  coachId: string | null | undefined,
): Promise<void> {
  if (!coachId) return;

  const coach = await UserModel.findOne({
    _id: new Types.ObjectId(coachId),
    tenantId,
    roles: 'coach',
  }).lean();

  if (!coach) {
    throw new AppError(404, 'COACH_NOT_FOUND', 'Coach no encontrado en este gimnasio');
  }
}

/**
 * Tenant-scoped activity catalog. Every query filters by the tenant derived
 * from the verified access token — never by a header or body field.
 */
export function createActivityService(): ActivityService {
  return {
    async list(tenantId, options) {
      const filter: { tenantId: Types.ObjectId; isActive?: boolean } = {
        tenantId: new Types.ObjectId(tenantId),
      };
      if (!options.includeInactive) filter.isActive = true;

      const activities = await ActivityModel.find(filter).sort({ name: 1 }).lean();

      return activities.map((activity) => toActivityView(activity));
    },

    async get(tenantId, id) {
      const activity = await ActivityModel.findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(tenantId),
      }).lean();

      if (!activity) throw activityNotFound();
      return toActivityView(activity);
    },

    async create(tenantId, input) {
      const tenant = new Types.ObjectId(tenantId);
      await assertDefaultCoach(tenant, input.defaultCoachId);

      const activity = await ActivityModel.create({
        ...input,
        tenantId: tenant,
        isActive: input.isActive ?? true,
      });

      return toActivityView(activity);
    },

    async update(tenantId, id, input) {
      const tenant = new Types.ObjectId(tenantId);

      if (input.defaultCoachId !== undefined) {
        await assertDefaultCoach(tenant, input.defaultCoachId);
      }

      const activity = await ActivityModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: tenant },
        { $set: input },
        { returnDocument: 'after' },
      ).lean();

      if (!activity) throw activityNotFound();
      return toActivityView(activity);
    },

    async remove(tenantId, id) {
      const activity = await ActivityModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(tenantId) },
        { $set: { isActive: false } },
        { returnDocument: 'after' },
      );

      if (!activity) throw activityNotFound();
    },
  };
}
