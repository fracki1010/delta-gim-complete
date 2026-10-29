import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { CashController } from './cash.controller.js';
import { cashQuery } from './cash.schemas.js';

/**
 * `/cash` routes. The register is admin-only and always tenant-scoped from the
 * verified token; `super_admin` passes the role gate via RBAC.
 */
export function createCashRouter(controller: CashController, authenticate: RequestHandler): Router {
  const router = Router();

  router.use(authenticate, requireTenant);
  router.get('/', requireRole('admin'), validate({ query: cashQuery }), controller.register);

  return router;
}
