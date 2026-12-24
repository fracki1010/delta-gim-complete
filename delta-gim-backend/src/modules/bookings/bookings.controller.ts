import type { RequestHandler } from 'express';

import { AppError } from '../../errors/app-error.js';
import type { EventBus } from '../../live/event-bus.js';
import type {
  AttendanceBody,
  BookingOnBehalfBody,
  ListMyBookingsQuery,
} from './bookings.schemas.js';
import type { BookingService } from './bookings.service.js';

export interface BookingController {
  book: RequestHandler;
  bookOnBehalf: RequestHandler;
  cancel: RequestHandler;
  removeFromSession: RequestHandler;
  listCancelledSessions: RequestHandler;
  restoreSession: RequestHandler;
  listMine: RequestHandler;
  roster: RequestHandler;
  attendance: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

function actorOf(req: Parameters<RequestHandler>[0]): string {
  const actorId = req.context?.actorId;
  if (!actorId) {
    throw new AppError(401, 'AUTH_REQUIRED', 'Se requiere autenticación');
  }
  return actorId;
}

/** HTTP mapping for member bookings, staff rosters, and attendance. */
export function createBookingController(service: BookingService, bus: EventBus): BookingController {
  return {
    book: async (req, res) => {
      const { sessionId } = req.validated.params as { sessionId: string };
      const tenantId = tenantOf(req);
      const booking = await service.book(tenantId, actorOf(req), sessionId);
      bus.publish(tenantId, ['agenda', 'bookings']);
      res.status(201).json({ booking });
    },

    bookOnBehalf: async (req, res) => {
      const { sessionId } = req.validated.params as { sessionId: string };
      const { userId } = req.validated.body as BookingOnBehalfBody;
      const tenantId = tenantOf(req);
      const booking = await service.bookOnBehalf(tenantId, userId, sessionId);
      bus.publish(tenantId, ['agenda', 'bookings']);
      res.status(201).json({ booking });
    },

    cancel: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const tenantId = tenantOf(req);
      await service.cancel(tenantId, actorOf(req), req.context.roles, id);
      // Cancelling can promote a waiter, which writes an in-app notification.
      bus.publish(tenantId, ['agenda', 'bookings', 'notifications']);
      res.status(204).end();
    },

    listCancelledSessions: async (req, res) => {
      const sessions = await service.listCancelledSessions(tenantOf(req));
      res.status(200).json({ sessions });
    },

    restoreSession: async (req, res) => {
      const { sessionId } = req.validated.params as { sessionId: string };
      const tenantId = tenantOf(req);
      const result = await service.restoreSession(tenantId, sessionId);
      bus.publish(tenantId, ['agenda', 'sessions', 'bookings']);
      res.status(200).json(result);
    },

    removeFromSession: async (req, res) => {
      const { sessionId, bookingId } = req.validated.params as {
        sessionId: string;
        bookingId: string;
      };
      const tenantId = tenantOf(req);
      await service.removeFromSession(
        tenantId,
        actorOf(req),
        req.context.roles,
        sessionId,
        bookingId,
      );
      // Removal refunds a credit and can promote a waiter, so the inbox and the
      // agenda move with the roster.
      bus.publish(tenantId, ['agenda', 'bookings', 'notifications']);
      res.status(204).end();
    },

    listMine: async (req, res) => {
      const page = await service.listMine(
        tenantOf(req),
        actorOf(req),
        req.validated.query as ListMyBookingsQuery,
      );
      res.status(200).json(page);
    },

    roster: async (req, res) => {
      const { id } = req.validated.params as { id: string };
      const bookings = await service.listForSession(
        tenantOf(req),
        actorOf(req),
        req.context.roles,
        id,
      );
      res.status(200).json({ bookings });
    },

    attendance: async (req, res) => {
      const { sessionId, bookingId } = req.validated.params as {
        sessionId: string;
        bookingId: string;
      };
      const { status } = req.validated.body as AttendanceBody;
      const booking = await service.markAttendance(
        tenantOf(req),
        actorOf(req),
        req.context.roles,
        sessionId,
        bookingId,
        status,
      );
      res.status(200).json({ booking });
    },
  };
}
