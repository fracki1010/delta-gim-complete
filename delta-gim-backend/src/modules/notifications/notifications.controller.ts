import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { NotificationListQuery } from './notifications.schemas.js';
import type { NotificationService } from './notifications.service.js';

export interface NotificationController {
  listMine: RequestHandler;
  markRead: RequestHandler;
  markAllRead: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

function actorOf(req: Parameters<RequestHandler>[0]): string {
  const actorId = req.context?.actorId;
  if (!actorId) {
    throw new AppError(401, 'AUTH_REQUIRED', 'Se requiere autenticación');
  }
  return actorId;
}

/** HTTP mapping for the signed-in member's notification inbox. */
export function createNotificationController(service: NotificationService): NotificationController {
  return {
    listMine: async (req, res) => {
      const { limit, unreadOnly } = (req.validated.query ?? {}) as NotificationListQuery;
      const result = await service.listMine(tenantOf(req), actorOf(req), { limit, unreadOnly });
      res.status(200).json(result);
    },

    markRead: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      await service.markRead(tenantOf(req), actorOf(req), id);
      res.status(204).end();
    },

    markAllRead: async (req, res) => {
      await service.markAllRead(tenantOf(req), actorOf(req));
      res.status(204).end();
    },
  };
}
