import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { WaitlistController } from './waitlist.controller.js';
import {
  sessionWaitlistParams,
  waitlistEntryParams,
  waitlistSessionParams,
} from './waitlist.schemas.js';

/**
 * Waitlist routes mounted once on the API router.
 *
 * The guard is attached per route (not via `router.use`) because this router
 * owns both `/sessions/...` and `/waitlist/...` paths at the API-router root;
 * unmatched paths must fall through to the structured 404. Joining is
 * self-scoped, rosters are staff-only, and leaving is owner-or-staff (enforced
 * in the service where the token actor is available).
 */
export function createWaitlistRouter(
  controller: WaitlistController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const guard = [authenticate, requireTenant];

  router.post(
    '/sessions/:sessionId/waitlist',
    ...guard,
    validate({ params: waitlistSessionParams }),
    controller.join,
  );
  router.get(
    '/sessions/:id/waitlist',
    ...guard,
    requireRole('reception', 'coach', 'admin'),
    validate({ params: sessionWaitlistParams }),
    controller.roster,
  );

  router.get('/waitlist/me', ...guard, controller.listMine);
  router.delete(
    '/waitlist/:id',
    ...guard,
    validate({ params: waitlistEntryParams }),
    controller.leave,
  );

  return router;
}
