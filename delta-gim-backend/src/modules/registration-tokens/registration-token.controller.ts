import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { CreateRegistrationTokenBody } from './registration-token.schemas.js';
import type { RegistrationTokenService } from './registration-token.service.js';

export interface RegistrationTokenController {
  create: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

/** HTTP mapping for signed role-registration tokens. */
export function createRegistrationTokenController(
  service: RegistrationTokenService,
): RegistrationTokenController {
  return {
    create: async (req, res) => {
      const token = await service.create(tenantOf(req), req.body as CreateRegistrationTokenBody);

      res.status(201).json(token);
    },
  };
}
