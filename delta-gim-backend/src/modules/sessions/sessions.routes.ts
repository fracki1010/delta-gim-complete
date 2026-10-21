import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { SessionController } from './sessions.controller.js';
import {
  cancelSessionBody,
  createSessionBody,
  listSessionsQuery,
  sessionIdParams,
  updateSessionBody,
} from './sessions.schemas.js';

/**
 * `/sessions` routes: any authenticated actor with a tenant may read the
 * agenda and a single session; writes require staff (`admin` or `reception`).
 */
export function createSessionRouter(
  controller: SessionController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate, requireTenant);

  router.get('/', validate({ query: listSessionsQuery }), controller.list);
  router.get('/:id', validate({ params: sessionIdParams }), controller.get);

  router.post(
    '/',
    requireRole('admin', 'reception'),
    validate({ body: createSessionBody }),
    controller.create,
  );
  router.patch(
    '/:id',
    requireRole('admin', 'reception'),
    validate({ params: sessionIdParams, body: updateSessionBody }),
    controller.update,
  );
  router.delete(
    '/:id',
    requireRole('admin', 'reception'),
    validate({ params: sessionIdParams, body: cancelSessionBody }),
    controller.remove,
  );

  return router;
}
