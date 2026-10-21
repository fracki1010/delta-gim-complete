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

/** Read the member's own booking history (all statuses). */
export async function listMyBookings(): Promise<Booking[]> {
  const { bookings } = await apiFetch<BookingsEnvelope>('/bookings/me');
  return bookings;
}

/** Cancel a booking; the backend answers `204` with no body. */
export async function cancelBooking(bookingId: string): Promise<void> {
  await apiFetch<void>(`/bookings/${bookingId}`, { method: 'DELETE' });
}
