import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { EventBus } from '../../live/event-bus.js';
import type {
  CancelSessionBody,
  CreateSessionBody,
  GenerateSessionsBody,
  ListSessionsQuery,
  SuspendSessionsBody,
  UpdateSessionBody,
} from './sessions.schemas.js';
import type { SessionService } from './sessions.service.js';

export interface SessionController {
  list: RequestHandler;
  get: RequestHandler;
  create: RequestHandler;
  generate: RequestHandler;
  update: RequestHandler;
  remove: RequestHandler;
  suspend: RequestHandler;
  listRules: RequestHandler;
  deactivateRule: RequestHandler;
  deleteRule: RequestHandler;
  updateRule: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

/** HTTP mapping for the tenant-scoped session agenda and staff writes. */
export function createSessionController(service: SessionService, bus: EventBus): SessionController {
  return {
    list: async (req, res) => {
      const sessions = await service.list(tenantOf(req), req.validated.query as ListSessionsQuery);
      res.status(200).json({ sessions });
    },

    get: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const session = await service.get(tenantOf(req), id);
      res.status(200).json({ session });
    },

    create: async (req, res) => {
      const tenantId = tenantOf(req);
      const session = await service.create(tenantId, req.validated.body as CreateSessionBody);
      bus.publish(tenantId, ['agenda', 'sessions']);
      res.status(201).json({ session });
    },

    generate: async (req, res) => {
      const tenantId = tenantOf(req);
      const result = await service.generate(tenantId, req.validated.body as GenerateSessionsBody);
      // Read-time materialization is deliberately silent; only an explicit
      // generation request invalidates the agenda for connected clients.
      bus.publish(tenantId, ['agenda', 'sessions']);
      res.status(200).json(result);
    },

    update: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const tenantId = tenantOf(req);
      const session = await service.update(tenantId, id, req.validated.body as UpdateSessionBody);
      bus.publish(tenantId, ['agenda', 'sessions']);
      res.status(200).json({ session });
    },

    remove: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const { cancellationReason } = req.validated.body as CancelSessionBody;
      const tenantId = tenantOf(req);
      await service.remove(tenantId, id, cancellationReason);
      // The cancellation cascade notifies every booked member.
      bus.publish(tenantId, ['agenda', 'sessions', 'notifications']);
      res.status(204).end();
    },

    suspend: async (req, res) => {
      const tenantId = tenantOf(req);
      const result = await service.suspend(tenantId, req.validated.body as SuspendSessionsBody);
      bus.publish(tenantId, ['agenda', 'sessions', 'notifications']);
      res.status(200).json(result);
    },

    listRules: async (req, res) => {
      const rules = await service.listRules(tenantOf(req));
      res.status(200).json({ rules });
    },

    deactivateRule: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      await service.deactivateRule(tenantOf(req), id);
      res.status(204).end();
    },

    updateRule: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const tenantId = tenantOf(req);
      const rule = await service.updateRule(
        tenantId,
        id,
        req.validated.body as Parameters<SessionService['updateRule']>[2],
      );
      // A time or coach change touches agenda, bookings and notifications.
      bus.publish(tenantId, ['agenda', 'sessions', 'notifications']);
      res.status(200).json(rule);
    },

    deleteRule: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const tenantId = tenantOf(req);
      const result = await service.deleteRule(tenantId, id);
      // The delete cascade cancels sessions and notifies every booked member.
      bus.publish(tenantId, ['agenda', 'sessions', 'notifications']);
      res.status(200).json(result);
    },
  };
}
