import { apiFetch } from '../../lib/api-client';
import type { Booking } from './types';

/** The backend wraps member bookings in `{ bookings }`. */
interface BookingsEnvelope {
  bookings: Booking[];
}

/** A successful booking is wrapped in `{ booking }`. */
interface BookingEnvelope {
  booking: Booking;
}

/** Reserve one seat in a single call; identity comes from the session cookie. */
export async function bookSession(sessionId: string): Promise<Booking> {
  const { booking } = await apiFetch<BookingEnvelope>(`/sessions/${sessionId}/bookings`, {
    method: 'POST',
  });
  return booking;
}

/**
 * Staff book a member into a session on their behalf. Identity comes from the
 * acting staff token; `userId` is the target member resolved by the desk.
 */
export async function bookOnBehalf(sessionId: string, userId: string): Promise<Booking> {
  const { booking } = await apiFetch<BookingEnvelope>(`/sessions/${sessionId}/bookings/on-behalf`, {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
  return booking;
}

/** Read the member's own booking history (all statuses). */
export async function listMyBookings(): Promise<Booking[]> {
  const { bookings } = await apiFetch<BookingsEnvelope>('/bookings/me');
  return bookings;
}

/** Cancel a booking; the backend answers `204` with no body. */
export async function cancelBooking(bookingId: string): Promise<void> {
  await apiFetch<void>(`/bookings/${bookingId}`, { method: 'DELETE' });
}

/** Staff roster for one session, enriched with member identity. */
export async function getSessionRoster(sessionId: string): Promise<Booking[]> {
  const { bookings } = await apiFetch<BookingsEnvelope>(`/sessions/${sessionId}/bookings`);
  return bookings;
}

/**
 * Staff remove one member from a session. The backend refunds the consumed
 * credits, releases the seat, notifies the member, and answers `204`.
 */
export async function removeFromSession(sessionId: string, bookingId: string): Promise<void> {
  await apiFetch<void>(`/sessions/${sessionId}/bookings/${bookingId}`, { method: 'DELETE' });
}

/** Attendance outcome accepted by the staff desk and coach console. */
export type AttendanceStatus = 'attended' | 'no_show';

export interface AttendanceInput {
  readonly sessionId: string;
  readonly bookingId: string;
  readonly status: AttendanceStatus;
}

/**
 * Mark one booked member. The response carries `member: null`, so callers must
 * treat the roster cache, not the returned row, as the source of identity.
 */
export async function markAttendance({
  sessionId,
  bookingId,
  status,
}: AttendanceInput): Promise<Booking> {
  const { booking } = await apiFetch<BookingEnvelope>(
    `/sessions/${sessionId}/bookings/${bookingId}/attendance`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
  );
  return booking;
}
