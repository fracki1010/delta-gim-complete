import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { UserController } from './users.controller.js';
import {
  healthRecordBody,
  listUsersQuery,
  qrTokenParams,
  updateMedicalBody,
  updateUserBody,
  userIdParams,
} from './users.schemas.js';

/** No-op limiter for callers that do not wire one (e.g. isolated route tests). */
const allowAll: RequestHandler = (_req, _res, next) => next();

/**
 * `/users` directory routes. Staff-only and always tenant-scoped: the tenant
 * comes from the verified token, never from the request.
 *
 * `qrRateLimit` throttles scanned-token lookups per client IP; the rest of the
 * directory is already behind authentication and role gates.
 */
export function createUserRouter(
  controller: UserController,
  authenticate: RequestHandler,
  qrRateLimit: RequestHandler = allowAll,
): Router {
  const router = Router();

  router.use(authenticate);

  // Self-service QR identity: any authenticated actor may read or rotate the
  // token that belongs to their own account.
  router.get('/me/qr', controller.myQr);
  router.post('/me/qr/rotate', controller.rotateMyQr);

  // Members read their own medical record (read-only). The actor id comes from
  // the verified token, so this route never needs a tenant or a target id.
  router.get('/me/health', requireRole('member'), controller.myHealth);

  // Everything below is tenant-scoped directory work.
  router.use(requireTenant);

  // A scanned token resolves to the member summary inside the actor's tenant.
  // Registered before the `/:id` routes so a literal `by-qr` segment can never
  // be mistaken for an id.
  router.get(
    '/by-qr/:token',
    qrRateLimit,
    requireRole('reception', 'admin'),
    validate({ params: qrTokenParams }),
    controller.resolveByQr,
  );
  router.get(
    '/',
    requireRole('reception', 'coach', 'admin'),
    validate({ query: listUsersQuery }),
    controller.list,
  );
  // Staff open a member profile from the directory; the id is tenant-scoped.
  router.get(
    '/:id',
    requireRole('reception', 'coach', 'admin'),
    validate({ params: userIdParams }),
    controller.detail,
  );
  // Only admins (and `super_admin` via RBAC) may change roles or account state.
  router.patch(
    '/:id',
    requireRole('admin'),
    validate({ params: userIdParams, body: updateUserBody }),
    controller.update,
  );
  // Reception records the medical certificate at the desk.
  router.patch(
    '/:id/medical',
    requireRole('reception', 'admin'),
    validate({ params: userIdParams, body: updateMedicalBody }),
    controller.updateMedical,
  );
  // Reception completes the structured medical record at the desk. Coaches can
  // read the derived alert through the roster, but cannot alter the record.
  router.put(
    '/:id/health',
    requireRole('reception', 'admin'),
    validate({ params: userIdParams, body: healthRecordBody }),
    controller.updateHealth,
  );

  return router;
}
