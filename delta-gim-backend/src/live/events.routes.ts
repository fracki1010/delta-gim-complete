import { Router, type RequestHandler } from 'express';

import { requireTenant } from '../middleware/require-tenant.js';
import type { EventController } from './events.controller.js';

/**
 * `/events` is a single tolerant GET: authentication plus a tenant are the
 * entire contract, and every subscriber only ever sees its own tenant.
 */
export function createEventRouter(
  controller: EventController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.get('/', authenticate, requireTenant, controller.stream);

  return router;
}
