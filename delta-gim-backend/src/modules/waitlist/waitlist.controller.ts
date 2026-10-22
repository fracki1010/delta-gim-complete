import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { WaitlistService } from './waitlist.service.js';

export interface WaitlistController {
  join: RequestHandler;
  leave: RequestHandler;
  listMine: RequestHandler;
  roster: RequestHandler;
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

/** HTTP mapping for FIFO waitlist membership and staff rosters. */
export function createWaitlistController(service: WaitlistService): WaitlistController {
  return {
    join: async (req, res) => {
      const { sessionId } = req.validated.params as { sessionId: string };
      const result = await service.join(tenantOf(req), actorOf(req), sessionId);
      res.status(201).json(result);
    },

    leave: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      await service.leave(tenantOf(req), actorOf(req), req.context.roles, id);
      res.status(204).end();
    },

    listMine: async (req, res) => {
      const waitlist = await service.listMine(tenantOf(req), actorOf(req));
      res.status(200).json({ waitlist });
    },

    roster: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const waitlist = await service.listForSession(tenantOf(req), id);
      res.status(200).json({ waitlist });
    },
  };
}
