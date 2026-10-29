import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { CashQuery } from './cash.schemas.js';
import type { CashService } from './cash.service.js';

export interface CashController {
  register: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

/** HTTP mapping for the admin cash register. */
export function createCashController(service: CashService): CashController {
  return {
    register: async (req, res) => {
      const query = (req.validated.query ?? {}) as CashQuery;
      const register = await service.getRegister(tenantOf(req), query);
      res.status(200).json(register);
    },
  };
}
