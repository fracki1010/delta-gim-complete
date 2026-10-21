import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { InvitationController } from './invitation.controller.js';
import { createInvitationBody, invitationIdParams } from './invitation.schemas.js';

/**
 * `/invitations` routes: authenticated admins scoped to their token-derived
 * tenant. `super_admin` satisfies the admin gate but still needs a tenant.
 */
export function createInvitationRouter(
  controller: InvitationController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate, requireRole('admin'), requireTenant);

  router.post('/', validate({ body: createInvitationBody }), controller.create);
  router.get('/', controller.list);
  router.delete('/:id', validate({ params: invitationIdParams }), controller.revoke);

  return router;
}
