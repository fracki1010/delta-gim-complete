import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { ListUsersQuery } from './users.schemas.js';
import type { UserService } from './users.service.js';

export interface UserController {
  list: RequestHandler;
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
  };
}
