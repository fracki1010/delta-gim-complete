import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { MembershipController } from './membership.controller.js';
import { grantMembershipBody, userMembershipsParams } from './membership.schemas.js';

/**
 * Membership routes mounted once on the API router.
 *
 * The router owns both `/memberships/...` and `/users/:id/memberships` paths,
 * so it is mounted at the API-router root like the booking and waitlist routers.
 * Grants are staff-only; members read their own plan; staff read a member's
 * history. The tenant always comes from the verified token.
 */
export function createMembershipRouter(
  controller: MembershipController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const guard = [authenticate, requireTenant];

  router.post(
    '/memberships',
    ...guard,
    requireRole('reception', 'admin'),
    validate({ body: grantMembershipBody }),
    controller.grant,
  );
  router.get('/memberships/me', ...guard, controller.listMine);
  router.get(
    '/users/:id/memberships',
    ...guard,
    requireRole('reception', 'coach', 'admin'),
    validate({ params: userMembershipsParams }),
    controller.listForUser,
  );

  return router;
}
