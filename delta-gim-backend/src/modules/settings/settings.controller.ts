import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { UpdateSettingsBody } from './settings.schemas.js';
import type { SettingsService } from './settings.service.js';

export interface SettingsController {
  get: RequestHandler;
  update: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

/** HTTP mapping for tenant settings reads and admin updates. */
export function createSettingsController(service: SettingsService): SettingsController {
  return {
    get: async (req, res) => {
      const settings = await service.getSettings(tenantOf(req));
      res.status(200).json({ settings });
    },

    update: async (req, res) => {
      const input = req.validated.body as UpdateSettingsBody;
      const settings = await service.updateSettings(tenantOf(req), input);
      res.status(200).json({ settings });
    },
  };
}
