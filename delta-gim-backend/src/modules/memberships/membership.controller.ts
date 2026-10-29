import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { GrantMembershipBody } from './membership.schemas.js';
import type { MembershipService } from './membership.service.js';

export interface MembershipController {
  grant: RequestHandler;
  listMine: RequestHandler;
  listForUser: RequestHandler;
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

/** HTTP mapping for staff grants and member/staff membership reads. */
export function createMembershipController(service: MembershipService): MembershipController {
  return {
    grant: async (req, res) => {
      const input = req.validated.body as GrantMembershipBody;
      const membership = await service.grant(tenantOf(req), actorOf(req), input);
      res.status(201).json({ membership });
    },

    listMine: async (req, res) => {
      const tenantId = tenantOf(req);
      const actorId = actorOf(req);
      const [memberships, active] = await Promise.all([
        service.listForUser(tenantId, actorId),
        service.findActive(tenantId, actorId),
      ]);
      res.status(200).json({ memberships, active });
    },

    listForUser: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const memberships = await service.listForUser(tenantOf(req), id);
      res.status(200).json({ memberships });
    },
  };
}
