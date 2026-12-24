import { Router, type RequestHandler } from 'express';

import { requireRole } from '../../middleware/require-role.js';
import { requireTenant } from '../../middleware/require-tenant.js';
import { validate } from '../../middleware/validate.js';
import type { BookingController } from './bookings.controller.js';
import {
  attendanceBody,
  attendanceParams,
  bookingIdParams,
  bookingOnBehalfBody,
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
  // Staff book a member on their behalf; the actor books themselves via the
  // self-scoped route above. Both share the same booking pipeline.
  router.post(
    '/sessions/:sessionId/bookings/on-behalf',
    ...guard,
    requireRole('reception', 'admin'),
    validate({ params: bookingSessionParams, body: bookingOnBehalfBody }),
    controller.bookOnBehalf,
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
  // Admin recovery: list upcoming cancelled classes and reopen one of them.
  router.get(
    '/bookings/cancelled-sessions',
    ...guard,
    requireRole('admin'),
    controller.listCancelledSessions,
  );
  router.post(
    '/sessions/:sessionId/restore',
    ...guard,
    requireRole('admin'),
    validate({ params: bookingSessionParams }),
    controller.restoreSession,
  );
  // Staff remove one member from a session. Coaches are narrowed to their own
  // sessions in the service; the route gate keeps members out.
  router.delete(
    '/sessions/:sessionId/bookings/:bookingId',
    ...guard,
    requireRole('reception', 'coach', 'admin'),
    validate({ params: attendanceParams }),
    controller.removeFromSession,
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
