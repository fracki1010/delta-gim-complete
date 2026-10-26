import { Router, type RequestHandler } from 'express';

import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { NotificationController } from './notifications.controller.js';
import { notificationIdParams, notificationListQuery } from './notifications.schemas.js';

/**
 * `/notifications` routes: every endpoint is self-scoped.
 *
 * The tenant and actor always come from the verified token, so no route accepts
 * a member id. `/read-all` is declared before `/:id/read` to keep the literal
 * path unambiguous as the router grows.
 */
export function createNotificationRouter(
  controller: NotificationController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticate, requireTenant);

  router.get('/me', validate({ query: notificationListQuery }), controller.listMine);
  router.patch('/read-all', controller.markAllRead);
  router.patch('/:id/read', validate({ params: notificationIdParams }), controller.markRead);

  return router;
}
