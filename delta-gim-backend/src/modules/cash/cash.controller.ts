import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { CashQuery, CreateMovementBody, MovementParams } from './cash.schemas.js';
import type { CashService } from './cash.service.js';

export interface CashController {
  register: RequestHandler;
  createMovement: RequestHandler;
  deleteMovement: RequestHandler;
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

/** HTTP mapping for the admin cash register. */
export function createCashController(service: CashService): CashController {
  return {
    register: async (req, res) => {
      const query = (req.validated.query ?? {}) as CashQuery;
      const register = await service.getRegister(tenantOf(req), query);
      res.status(200).json(register);
    },

    createMovement: async (req, res) => {
      const input = req.validated.body as CreateMovementBody;
      const movement = await service.createMovement(tenantOf(req), actorOf(req), input);
      res.status(201).json({ movement });
    },

    deleteMovement: async (req, res) => {
      const { id } = req.validated.params as MovementParams;
      await service.deleteMovement(tenantOf(req), id);
      res.status(204).end();
    },
  };
}
