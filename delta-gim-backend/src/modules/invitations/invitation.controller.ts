import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { CreateInvitationBody } from './invitation.schemas.js';
import type { InvitationService } from './invitation.service.js';

export interface InvitationController {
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

/** HTTP mapping for tenant-scoped invitations. */
export function createInvitationController(service: InvitationService): InvitationController {
  return {
    create: async (req, res) => {
      const invitation = await service.create(
        tenantOf(req),
        req.context.actorId,
        req.body as CreateInvitationBody,
      );

      res.status(201).json({ invitation });
    },

    list: async (req, res) => {
      const invitations = await service.list(tenantOf(req));
      res.status(200).json({ invitations });
    },

    revoke: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      await service.revoke(tenantOf(req), id);
      res.status(204).end();
    },
  };
}
