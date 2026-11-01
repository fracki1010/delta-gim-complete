import { Types } from 'mongoose';

import type { SessionService } from '../sessions/sessions.service.js';
import { resolveCoaches } from '../users/coach-lookup.js';
import type { ActivityScheduleCoach, ActivityScheduleView } from './activity.schemas.js';
import type { ActivityService } from './activity.service.js';

const DAY_MS = 86_400_000;

export interface ActivityScheduleService {
  /** Activity detail plus its upcoming sessions inside a `days` horizon. */
  get(tenantId: string, id: string, days: number): Promise<ActivityScheduleView>;
}

export interface ActivityScheduleServiceDeps {
  activityService: ActivityService;
  /** Reused so `availableSpots` stays shared-pool aware. */
  sessionService: SessionService;
}

/** Resolve the activity's default coach inside the same tenant, or `null`. */
async function resolveDefaultCoach(
  tenantId: string,
  coachId: string | null,
): Promise<ActivityScheduleCoach | null> {
  if (!coachId) return null;

  const coaches = await resolveCoaches(new Types.ObjectId(tenantId), [new Types.ObjectId(coachId)]);
  const coach = coaches.get(coachId);

  return coach ? { id: coach.id, name: coach.name } : null;
}

/**
 * Composition service for `GET /activities/:id/schedule`.
 *
 * It deliberately delegates the agenda read to the sessions service instead of
 * querying occurrences itself: that keeps coach enrichment, waitlist depth, and
 * shared-pool availability identical to `GET /sessions`.
 */
export function createActivityScheduleService(
  deps: ActivityScheduleServiceDeps,
): ActivityScheduleService {
  return {
    async get(tenantId, id, days) {
      // Reuses the catalog read so an unknown or foreign-tenant activity stays
      // a 404 with the same error code as `GET /activities/:id`.
      const activity = await deps.activityService.get(tenantId, id);

      const from = new Date();
      const to = new Date(from.getTime() + days * DAY_MS);

      const [sessions, coach] = await Promise.all([
        deps.sessionService.list(tenantId, {
          from: { instant: from },
          to: { instant: to },
          activityId: id,
          includeCancelled: false,
        }),
        resolveDefaultCoach(tenantId, activity.defaultCoachId),
      ]);

      return {
        activity,
        coach,
        sessions,
        nextSessionAt: sessions[0]?.startAt ?? null,
      };
    },
  };
}
