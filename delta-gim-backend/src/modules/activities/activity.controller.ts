import type { RequestHandler } from 'express';

import type { Role } from '../../auth/roles.js';
import { AppError } from '../../errors/app-error.js';
import type { ActivityScheduleService } from './activity-schedule.service.js';
import type {
  ActivityScheduleQuery,
  CreateActivityBody,
  ListActivitiesQuery,
  UpdateActivityBody,
} from './activity.schemas.js';
import type { ActivityService } from './activity.service.js';

/** Roles that may see inactive templates. `member` is deliberately absent. */
const STAFF_ROLES: ReadonlySet<Role> = new Set(['reception', 'coach', 'admin', 'super_admin']);

export interface ActivityController {
  list: RequestHandler;
  get: RequestHandler;
  schedule: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
  remove: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

function isStaff(req: Parameters<RequestHandler>[0]): boolean {
  return req.context.roles.some((role) => STAFF_ROLES.has(role));
}

/** HTTP mapping for the tenant-scoped activity catalog. */
export function createActivityController(
  service: ActivityService,
  scheduleService: ActivityScheduleService,
): ActivityController {
  return {
    list: async (req, res) => {
      const { includeInactive } = req.validated.query as ListActivitiesQuery;
      const activities = await service.list(tenantOf(req), {
        includeInactive: includeInactive && isStaff(req),
      });

      res.status(200).json({ activities });
    },

    get: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const activity = await service.get(tenantOf(req), id);
      res.status(200).json({ activity });
    },

    schedule: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const { days } = req.validated.query as ActivityScheduleQuery;
      const schedule = await scheduleService.get(tenantOf(req), id, days);
      res.status(200).json(schedule);
    },

    create: async (req, res) => {
      const activity = await service.create(
        tenantOf(req),
        req.validated.body as CreateActivityBody,
      );
      res.status(201).json({ activity });
    },

    update: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const activity = await service.update(
        tenantOf(req),
        id,
        req.validated.body as UpdateActivityBody,
      );
      res.status(200).json({ activity });
    },

    remove: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      await service.remove(tenantOf(req), id);
      res.status(204).end();
    },
  };
}
