import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type {
  HealthRecordBody,
  ListUsersQuery,
  QrTokenParams,
  UpdateMedicalBody,
  UpdateUserBody,
} from './users.schemas.js';
import type { UserService } from './users.service.js';

export interface UserController {
  list: RequestHandler;
  detail: RequestHandler;
  update: RequestHandler;
  updateMedical: RequestHandler;
  updateHealth: RequestHandler;
  myHealth: RequestHandler;
  myQr: RequestHandler;
  rotateMyQr: RequestHandler;
  resolveByQr: RequestHandler;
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

/** HTTP mapping for the staff-only tenant user directory. */
export function createUserController(service: UserService): UserController {
  return {
    list: async (req, res) => {
      const page = await service.list(tenantOf(req), req.validated.query as ListUsersQuery);
      // Additive envelope: existing consumers that only read `users` keep working.
      res.status(200).json(page);
    },

    detail: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      // Roles come from the verified token; they decide whether the full
      // medical record body is included in the response.
      const user = await service.detail(tenantOf(req), id, req.context.roles);
      res.status(200).json({ user });
    },

    update: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const user = await service.update(
        tenantOf(req),
        req.context.actorId,
        id,
        req.validated.body as UpdateUserBody,
      );
      res.status(200).json({ user });
    },

    updateMedical: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const { expiresAt } = req.validated.body as UpdateMedicalBody;
      const user = await service.updateMedical(
        tenantOf(req),
        id,
        expiresAt === null ? null : new Date(expiresAt),
      );
      res.status(200).json({ user });
    },

    updateHealth: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const user = await service.updateHealth(
        tenantOf(req),
        actorOf(req),
        id,
        req.validated.body as HealthRecordBody,
      );
      res.status(200).json({ user });
    },

    myHealth: async (req, res) => {
      const health = await service.getMyHealth(actorOf(req));
      res.status(200).json(health);
    },

    myQr: async (req, res) => {
      const token = await service.getMyQr(actorOf(req));
      res.status(200).json({ qr: { token } });
    },

    rotateMyQr: async (req, res) => {
      const token = await service.rotateMyQr(actorOf(req));
      res.status(200).json({ qr: { token } });
    },

    resolveByQr: async (req, res) => {
      const { token } = req.validated.params as QrTokenParams;
      const user = await service.resolveByQr(tenantOf(req), token);
      res.status(200).json({ user });
    },
  };
}
