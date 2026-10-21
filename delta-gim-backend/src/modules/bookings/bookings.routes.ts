import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { BookingController } from './bookings.controller.js';
import {
  attendanceBody,
  attendanceParams,
  bookingIdParams,
  bookingSessionParams,
  listMyBookingsQuery,
  sessionRosterParams,
} from './bookings.schemas.js';

/**
 * Booking routes mounted once on the API router.
 *
 * The guard is attached per route (not via `router.use`) because this router
 * owns both `/sessions/...` and `/bookings/...` paths at the API-router root;
 * unmatched paths must fall through to the structured 404 instead of being
 * intercepted by authentication. Member actions are self-scoped; session
 * rosters and attendance are staff-only. Ownership for cancellation is
 * enforced in the service, where the token actor is available.
 */
export function createBookingRouter(
  controller: BookingController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const guard = [authenticate, requireTenant];

  router.post(
    '/sessions/:sessionId/bookings',
    ...guard,
    validate({ params: bookingSessionParams }),
    controller.book,
  );
  router.get(
    '/sessions/:id/bookings',
    ...guard,
    requireRole('reception', 'coach', 'admin'),
    validate({ params: sessionRosterParams }),
    controller.roster,
  );
  router.patch(
    '/sessions/:sessionId/bookings/:bookingId/attendance',
    ...guard,
    requireRole('reception', 'coach', 'admin'),
    validate({ params: attendanceParams, body: attendanceBody }),
    controller.attendance,
  );

  router.get(
    '/bookings/me',
    ...guard,
    validate({ query: listMyBookingsQuery }),
    controller.listMine,
  );
  router.delete(
    '/bookings/:id',
    ...guard,
    validate({ params: bookingIdParams }),
    controller.cancel,
  );

  return router;
}
