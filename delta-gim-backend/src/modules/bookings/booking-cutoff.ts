import { AppError } from '../../errors/app-error.js';

const MINUTE_MS = 60_000;

/** Instant after which members can no longer book a class starting at `startAt`. */
export function bookingCutoffAt(startAt: Date, cutoffMinutes: number): Date {
  return new Date(startAt.getTime() - cutoffMinutes * MINUTE_MS);
}

/**
 * Member-facing horizon: a class starting after `windowDays` from now cannot be
 * booked yet. `null` means no limit.
 */
export function assertWithinBookingWindow(
  session: { startAt: Date },
  windowDays: number | null,
  now: Date,
): void {
  if (windowDays === null) return;
  if (session.startAt.getTime() > now.getTime() + windowDays * 24 * 60 * MINUTE_MS) {
    throw new AppError(
      409,
      'BOOKING_TOO_FAR',
      `Las inscripciones abren ${windowDays} días antes de la clase`,
    );
  }
}

/**
 * Member-facing cancel gate: after the tenant's cancel cutoff a member can no
 * longer cancel. `null` means no limit. Staff cancellation does not use this rule.
 */
export function assertCancelOpen(
  session: { startAt: Date },
  cancelCutoffMinutes: number | null,
  now: Date,
): void {
  if (cancelCutoffMinutes === null) return;
  if (now.getTime() >= bookingCutoffAt(session.startAt, cancelCutoffMinutes).getTime()) {
    throw new AppError(
      409,
      'CANCEL_CLOSED',
      `Las cancelaciones cierran ${cancelCutoffMinutes} minutos antes de la clase`,
    );
  }
}

/**
 * Member-facing booking gate: the class must not have started, and must still
 * be before the tenant's cutoff. Staff on-behalf booking does not use this rule.
 */
export function assertBookingOpen(
  session: { startAt: Date },
  cutoffMinutes: number,
  now: Date,
): void {
  if (session.startAt.getTime() <= now.getTime()) {
    throw new AppError(409, 'SESSION_STARTED', 'La sesión ya comenzó');
  }
  if (now.getTime() >= bookingCutoffAt(session.startAt, cutoffMinutes).getTime()) {
    throw new AppError(
      409,
      'BOOKING_CLOSED',
      `Las inscripciones cierran ${cutoffMinutes} minutos antes de la clase`,
    );
  }
}
