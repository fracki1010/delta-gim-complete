import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { AnalyticsController } from './analytics.controller.js';
import { analyticsOverviewQuery } from './analytics.schemas.js';

/**
 * `/analytics` routes. Metrics are admin-only and always tenant-scoped from the
 * verified token; `super_admin` passes the role gate via RBAC.
 */
export function createAnalyticsRouter(
  controller: AnalyticsController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate, requireTenant);
  router.get(
    '/overview',
    requireRole('admin'),
    validate({ query: analyticsOverviewQuery }),
    controller.overview,
  );

  return router;
}
