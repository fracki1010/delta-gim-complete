import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { EventBus } from '../../live/event-bus.js';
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

/** HTTP mapping for FIFO waitlist entries and staff rosters. */
export function createWaitlistController(
  service: WaitlistService,
  bus: EventBus,
): WaitlistController {
  return {
    join: async (req, res) => {
      const { sessionId } = req.validated.params as { sessionId: string };
      const tenantId = tenantOf(req);
      const result = await service.join(tenantId, actorOf(req), sessionId);
      // Queue depth is rendered next to the seat counters on the agenda.
      bus.publish(tenantId, ['agenda', 'bookings', 'waitlist']);
      res.status(201).json(result);
    },

    leave: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const tenantId = tenantOf(req);
      await service.leave(tenantId, actorOf(req), req.context.roles, id);
      bus.publish(tenantId, ['agenda', 'bookings', 'waitlist']);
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
