import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type {
  CreateRegistrationTokenBody,
  RegistrationTokenParams,
} from './registration-token.schemas.js';
import type { RegistrationTokenService } from './registration-token.service.js';

export interface RegistrationTokenController {
  create: RequestHandler;
  list: RequestHandler;
  revoke: RequestHandler;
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

/** HTTP mapping for persisted role-registration invites. */
export function createRegistrationTokenController(
  service: RegistrationTokenService,
): RegistrationTokenController {
  return {
    create: async (req, res) => {
      const token = await service.create(
        tenantOf(req),
        actorOf(req),
        req.body as CreateRegistrationTokenBody,
      );

      res.status(201).json(token);
    },

    list: async (req, res) => {
      const invites = await service.list(tenantOf(req));
      res.status(200).json({ invites });
    },

    revoke: async (req, res) => {
      const { id } = req.validated.params as RegistrationTokenParams;
      await service.revoke(tenantOf(req), id);
      res.status(204).end();
    },
  };
}
