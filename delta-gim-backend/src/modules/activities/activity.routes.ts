import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { ActivityController } from './activity.controller.js';
import {
  activityIdParams,
  activityScheduleQuery,
  createActivityBody,
  listActivitiesQuery,
  updateActivityBody,
} from './activity.schemas.js';

/**
 * `/activities` routes: any authenticated actor with a tenant may read;
 * writes are restricted to `admin` (and `super_admin` via the RBAC middleware).
 */
export function createActivityRouter(
  controller: ActivityController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate, requireTenant);

  router.get('/', validate({ query: listActivitiesQuery }), controller.list);
  // The schedule read is declared before `/:id` so the nested path always wins.
  router.get(
    '/:id/schedule',
    validate({ params: activityIdParams, query: activityScheduleQuery }),
    controller.schedule,
  );
  router.get('/:id', validate({ params: activityIdParams }), controller.get);

  router.post('/', requireRole('admin'), validate({ body: createActivityBody }), controller.create);
  router.patch(
    '/:id',
    requireRole('admin'),
    validate({ params: activityIdParams, body: updateActivityBody }),
    controller.update,
  );
  router.delete(
    '/:id',
    requireRole('admin'),
    validate({ params: activityIdParams }),
    controller.remove,
  );

  return router;
}
