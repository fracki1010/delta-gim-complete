import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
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
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

/** HTTP mapping for the tenant-scoped session agenda and staff writes. */
export function createSessionController(service: SessionService): SessionController {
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
      const session = await service.create(tenantOf(req), req.validated.body as CreateSessionBody);
      res.status(201).json({ session });
    },

    generate: async (req, res) => {
      const result = await service.generate(
        tenantOf(req),
        req.validated.body as GenerateSessionsBody,
      );
      res.status(200).json(result);
    },

    update: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const session = await service.update(
        tenantOf(req),
        id,
        req.validated.body as UpdateSessionBody,
      );
      res.status(200).json({ session });
    },

    remove: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const { cancellationReason } = req.validated.body as CancelSessionBody;
      await service.remove(tenantOf(req), id, cancellationReason);
      res.status(204).end();
    },

    suspend: async (req, res) => {
      const result = await service.suspend(
        tenantOf(req),
        req.validated.body as SuspendSessionsBody,
      );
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
  };
}
