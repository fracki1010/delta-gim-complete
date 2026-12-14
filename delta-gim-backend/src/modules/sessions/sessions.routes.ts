import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { SessionController } from './sessions.controller.js';
import {
  cancelSessionBody,
  createSessionBody,
  generateSessionsBody,
  listSessionsQuery,
  sessionIdParams,
  suspendSessionsBody,
  updateRuleBody,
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

  // `/generate` is declared before `/:id` so the literal path always wins.
  router.post(
    '/generate',
    requireRole('admin', 'reception'),
    validate({ body: generateSessionsBody }),
    controller.generate,
  );

  // Bulk cancellation is an admin-only operation over a date range; declared
  // before `/:id` so the literal path always wins.
  router.post(
    '/suspend',
    requireRole('admin'),
    validate({ body: suspendSessionsBody }),
    controller.suspend,
  );

  // Recurrence rules are an admin console surface. Deactivation only stops
  // future materialization; already materialized sessions are kept.
  router.get('/rules', requireRole('admin'), controller.listRules);
  router.delete(
    '/rules/:id',
    requireRole('admin'),
    validate({ params: sessionIdParams }),
    controller.deactivateRule,
  );
  // Template edit: admin only; applies to occurrences that start after the edit.
  router.patch(
    '/rules/:id',
    requireRole('admin'),
    validate({ params: sessionIdParams, body: updateRuleBody }),
    controller.updateRule,
  );
  // Destructive delete: cancels the rule's future occurrences and stops it.
  router.post(
    '/rules/:id/delete',
    requireRole('admin'),
    validate({ params: sessionIdParams }),
    controller.deleteRule,
  );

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
