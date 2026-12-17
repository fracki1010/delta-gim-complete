import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { EventBus } from '../../live/event-bus.js';
import type { GrantPassBody, PassHistoryQuery } from './passes.schemas.js';
import type { PassService } from './passes.service.js';

export interface PassController {
  grant: RequestHandler;
  listMine: RequestHandler;
  listForUser: RequestHandler;
  historyMine: RequestHandler;
  historyForUser: RequestHandler;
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

/** HTTP mapping for staff grants and member/staff pass reads. */
export function createPassController(service: PassService, bus: EventBus): PassController {
  return {
    grant: async (req, res) => {
      const input = req.validated.body as GrantPassBody;
      const tenantId = tenantOf(req);
      const pass = await service.grantPass(tenantId, actorOf(req), input, req.context.roles);
      // A grant also writes the member's `pass_granted` notification.
      bus.publish(tenantId, ['passes', 'notifications']);
      res.status(201).json({ pass });
    },

    listMine: async (req, res) => {
      const tenantId = tenantOf(req);
      const actorId = actorOf(req);
      const [passes, summary] = await Promise.all([
        service.listMyPasses(tenantId, actorId),
        service.summaryMine(tenantId, actorId),
      ]);
      res.status(200).json({ passes, summary });
    },

    listForUser: async (req, res) => {
      const { userId } = req.validated.params as { userId: string };
      const tenantId = tenantOf(req);
      const [passes, summary] = await Promise.all([
        service.listPassesForUser(tenantId, userId),
        service.summaryForUser(tenantId, userId),
      ]);
      res.status(200).json({ passes, summary });
    },

    historyMine: async (req, res) => {
      const { limit } = (req.validated.query ?? {}) as PassHistoryQuery;
      const movements = await service.listMyHistory(tenantOf(req), actorOf(req), limit);
      res.status(200).json({ movements });
    },

    historyForUser: async (req, res) => {
      const { userId } = req.validated.params as { userId: string };
      const { limit } = (req.validated.query ?? {}) as PassHistoryQuery;
      const movements = await service.listHistoryForUser(tenantOf(req), userId, limit);
      res.status(200).json({ movements });
    },
  };
}
