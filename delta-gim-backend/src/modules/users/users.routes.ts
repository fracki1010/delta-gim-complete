import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { UserController } from './users.controller.js';
import { listUsersQuery, updateUserBody, userIdParams } from './users.schemas.js';

/**
 * `/users` directory routes. Staff-only and always tenant-scoped: the tenant
 * comes from the verified token, never from the request.
 */
export function createUserRouter(controller: UserController, authenticate: RequestHandler): Router {
  const router = Router();

  router.use(authenticate, requireTenant);
  router.get(
    '/',
    requireRole('reception', 'coach', 'admin'),
    validate({ query: listUsersQuery }),
    controller.list,
  );
  // Only admins (and `super_admin` via RBAC) may change roles or account state.
  router.patch(
    '/:id',
    requireRole('admin'),
    validate({ params: userIdParams, body: updateUserBody }),
    controller.update,
  );

  return router;
}
