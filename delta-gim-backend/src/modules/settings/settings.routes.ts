import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { SettingsController } from './settings.controller.js';
import { updateSettingsBody } from './settings.schemas.js';

/**
 * `/settings` routes. Any authenticated actor of the tenant can read the
 * support contact details; only admins can change them. `super_admin` passes
 * the role gate via RBAC, and the tenant always comes from the verified token.
 */
export function createSettingsRouter(
  controller: SettingsController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate, requireTenant);
  router.get('/', controller.get);
  router.patch(
    '/',
    requireRole('admin'),
    validate({ body: updateSettingsBody }),
    controller.update,
  );

  return router;
}
