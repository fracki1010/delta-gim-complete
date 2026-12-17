import { Router, type RequestHandler } from 'express';

import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { PushController } from './push.controller.js';
import { pushSubscriptionBody, pushUnsubscribeBody } from './push.schemas.js';

/** `/push` routes. Every write is self-scoped; the config read is public to members. */
export function createPushRouter(controller: PushController, authenticate: RequestHandler): Router {
  const router = Router();

  router.use(authenticate, requireTenant);

  router.get('/config', controller.config);
  router.post('/subscriptions', validate({ body: pushSubscriptionBody }), controller.subscribe);
  router.delete('/subscriptions', validate({ body: pushUnsubscribeBody }), controller.unsubscribe);

  return router;
}
