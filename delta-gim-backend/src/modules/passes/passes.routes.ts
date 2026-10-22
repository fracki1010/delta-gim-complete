import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { PassController } from './passes.controller.js';
import { grantPassBody, userPassesParams } from './passes.schemas.js';

/**
 * `/passes` routes: staff grant and inspect member bundles, members read their
 * own. The tenant and actor always come from the verified token.
 */
export function createPassRouter(controller: PassController, authenticate: RequestHandler): Router {
  const router = Router();

  router.use(authenticate, requireTenant);

  router.get('/me', controller.listMine);
  router.get(
    '/user/:userId',
    requireRole('reception', 'admin'),
    validate({ params: userPassesParams }),
    controller.listForUser,
  );
  router.post(
    '/',
    requireRole('reception', 'admin'),
    validate({ body: grantPassBody }),
    controller.grant,
  );

  return router;
}
