import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { AnalyticsOverviewQuery } from './analytics.schemas.js';
import type { AnalyticsService } from './analytics.service.js';

export interface AnalyticsController {
  overview: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

/** HTTP mapping for the admin metrics overview. */
export function createAnalyticsController(service: AnalyticsService): AnalyticsController {
  return {
    overview: async (req, res) => {
      const query = (req.validated.query ?? {}) as AnalyticsOverviewQuery;
      const overview = await service.getOverview(tenantOf(req), query);
      res.status(200).json(overview);
    },
  };
}
