import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { ActivityModel } from '../../models/activity.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { UserModel } from '../../models/user.js';
import {
  toSessionView,
  type CreateSessionBody,
  type ListSessionsQuery,
  type SessionView,
  type UpdateSessionBody,
} from './sessions.schemas.js';

/** Longest agenda window accepted in one read. */
export const MAX_AGENDA_DAYS = 92;
const DAY_MS = 86_400_000;

export interface SessionService {
  list(tenantId: string, query: ListSessionsQuery): Promise<SessionView[]>;
  get(tenantId: string, id: string): Promise<SessionView>;
  create(tenantId: string, input: CreateSessionBody): Promise<SessionView>;
  update(tenantId: string, id: string, input: UpdateSessionBody): Promise<SessionView>;
  remove(tenantId: string, id: string, reason?: string): Promise<void>;
}

function sessionNotFound(): AppError {
  return new AppError(404, 'SESSION_NOT_FOUND', 'Session not found');
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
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
    throw new AppError(404, 'ACTIVITY_NOT_FOUND', 'Activity not found');
  }
  if (!activity.isActive) {
    throw new AppError(409, 'ACTIVITY_INACTIVE', 'Activity is inactive');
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
    throw new AppError(404, 'COACH_NOT_FOUND', 'Coach not found in this tenant');
  }
}

/**
 * Tenant-scoped session occurrences. Every query filters by the tenant derived
 * from the verified access token — never by a header or body field.
 */
export function createSessionService(): SessionService {
  return {
    async list(tenantId, query) {
      if (query.to.getTime() - query.from.getTime() > MAX_AGENDA_DAYS * DAY_MS) {
        throw new AppError(
          400,
          'RANGE_TOO_LARGE',
          `Agenda window cannot exceed ${MAX_AGENDA_DAYS} days`,
        );
      }

      const filter: Record<string, unknown> = {
        tenantId: new Types.ObjectId(tenantId),
        startAt: { $gte: query.from, $lte: query.to },
      };
      if (!query.includeCancelled) filter.status = 'scheduled';
      if (query.activityId) filter.activityId = new Types.ObjectId(query.activityId);
      if (query.coachId) filter.coachId = new Types.ObjectId(query.coachId);

      const sessions = await ScheduledSessionModel.find(filter).sort({ startAt: 1 }).lean();

      return sessions.map((session) => toSessionView(session));
    },

    async get(tenantId, id) {
      const session = await ScheduledSessionModel.findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(tenantId),
      }).lean();

      if (!session) throw sessionNotFound();
      return toSessionView(session);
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
          ...(input.location !== undefined ? { location: input.location } : {}),
          ...(input.zone !== undefined ? { zone: input.zone } : {}),
        });

        return toSessionView(session);
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          throw new AppError(
            409,
            'SESSION_CONFLICT',
            'A session already exists for this activity, coach, and start time',
          );
        }
        throw error;
      }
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

      if (input.startAt !== undefined) {
        // Keep the original wall-clock duration when the start instant moves.
        const durationMs = existing.endAt.getTime() - existing.startAt.getTime();
        set.startAt = input.startAt;
        set.endAt = new Date(input.startAt.getTime() + durationMs);
      }
      if (input.timezone !== undefined) set.timezone = input.timezone;
      if (input.location !== undefined) set.location = input.location;
      if (input.zone !== undefined) set.zone = input.zone;
      if (input.capacity !== undefined) set.capacity = input.capacity;
      if (input.coachId !== undefined) {
        await assertCoach(tenant, input.coachId);
        set.coachId = input.coachId ? new Types.ObjectId(input.coachId) : null;
      }

      // The capacity predicate makes the floor check atomic with the write.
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
            'A session already exists for this activity, coach, and start time',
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
          'Capacity cannot be lower than the booked count',
        );
      }

      return toSessionView(updated);
    },

    async remove(tenantId, id, reason) {
      const tenant = new Types.ObjectId(tenantId);
      const sessionId = new Types.ObjectId(id);

      const updated = await ScheduledSessionModel.findOneAndUpdate(
        { _id: sessionId, tenantId: tenant, status: 'scheduled' },
        {
          $set: {
            status: 'cancelled',
            cancelledAt: new Date(),
            ...(reason !== undefined ? { cancellationReason: reason } : {}),
          },
        },
        { returnDocument: 'after' },
      ).lean();

      if (updated) return;

      // Cancelling twice is idempotent; a missing or foreign session is not.
      const exists = await ScheduledSessionModel.exists({ _id: sessionId, tenantId: tenant });
      if (!exists) throw sessionNotFound();
    },
  };
}
