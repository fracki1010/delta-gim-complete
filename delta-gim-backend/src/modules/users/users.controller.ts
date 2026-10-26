import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { ListUsersQuery, UpdateUserBody } from './users.schemas.js';
import type { UserService } from './users.service.js';

export interface UserController {
  list: RequestHandler;
  update: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

/** HTTP mapping for the staff-only tenant user directory. */
export function createUserController(service: UserService): UserController {
  return {
    list: async (req, res) => {
      const users = await service.list(tenantOf(req), req.validated.query as ListUsersQuery);
      res.status(200).json({ users });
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
  };
}
