import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { RegistrationTokenController } from './registration-token.controller.js';
import {
  createRegistrationTokenBody,
  registrationTokenParams,
} from './registration-token.schemas.js';

/**
 * `/registration-tokens` routes: authenticated admins scoped to their
 * token-derived tenant. `super_admin` satisfies the admin gate but still needs a
 * tenant. The tenant is never read from the request body.
 */
export function createRegistrationTokenRouter(
  controller: RegistrationTokenController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate, requireRole('admin'), requireTenant);

  router.get('/', controller.list);
  router.post('/', validate({ body: createRegistrationTokenBody }), controller.create);
  router.delete('/:id', validate({ params: registrationTokenParams }), controller.revoke);

  return router;
}
